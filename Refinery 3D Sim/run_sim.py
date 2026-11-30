#!/usr/bin/env python3
"""Local / LAN HTTP + Cooperative Multiplayer server for CDU-101 3D Refinery Sim."""

from __future__ import annotations

import argparse
import gzip
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import os
from pathlib import Path
import secrets
import socket
import sys
import threading
import time
import webbrowser

PLAYER_COLORS = ["#facc15", "#fb923c", "#38bdf8", "#e879f9", "#34d399", "#f87171"]
PLAYER_TIMEOUT_SEC = 10.0
ROOM_TTL_SEC = 1800.0
MAX_POST_BYTES = 262144
MAX_VOICE_B64 = 240000  # ~15 s of Opus audio
VOICE_KEEP_SEC = 60.0
RTC_SIGNAL_KEEP_SEC = 30.0
MAX_RTC_SDP = 16000
# Treatment position in CL-101 (matches the 3D treatment station).
CLINIC_TREAT_X, CLINIC_TREAT_Z = -11.5, 30.8
RESCUE_REACH = 1.8
VOICE_MIME_PREFIXES = ("audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/aac")

ROLE_LIMITS = {"board": 2, "field": 2, "engineer": 2, "hse": 1}
ROLE_LABELS = {"board": "Board Operator", "field": "Field Operator", "engineer": "Process Engineer", "hse": "HSE / Safety Officer"}
MAX_PLAYERS = sum(ROLE_LIMITS.values())  # 7

COOP_LOCK = threading.Lock()
# Long-poll: a sync request may wait (up to MAX_WAIT_MS) until something it needs changes
COOP_COND = threading.Condition(COOP_LOCK)
MAX_WAIT_MS = 300

# Static files: gzip text assets (cached in memory by mtime) and let browsers revalidate with ETags
GZIP_TYPES = {".js", ".mjs", ".css", ".html", ".json", ".svg", ".webmanifest", ".txt", ".md"}
GZIP_CACHE: dict[tuple[str, int], bytes] = {}
GZIP_LOCK = threading.Lock()
COOP_ROOMS: dict[str, dict] = {}


def _detect_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def _make_room_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(32):
        code = "".join(secrets.choice(alphabet) for _ in range(4))
        if code not in COOP_ROOMS:
            return code
    return secrets.token_hex(2).upper()


def _prune_rooms_locked(now: float) -> None:
    empty_codes = []
    for code, room in COOP_ROOMS.items():
        stale_ids = [
            pid for pid, p in room["players"].items()
            if now - p["lastSeen"] > PLAYER_TIMEOUT_SEC
        ]
        for pid in stale_ids:
            _release_rescue(room, pid, at_landing=True)
            left = room["players"].pop(pid)
            _add_chat_locked(room, now, "SYSTEM", "SYS", f"{left['callsign']} ({left['name']}) disconnected.")
        if room["hostId"] not in room["players"]:
            room["hostId"] = next(iter(room["players"]), None)
        if not room["players"] and now - room["lastActivity"] > ROOM_TTL_SEC:
            empty_codes.append(code)
    for code in empty_codes:
        COOP_ROOMS.pop(code, None)


def _add_chat_locked(room: dict, now: float, sender: str, callsign: str, text: str, player_id: str | None = None) -> None:
    room["nextMsgId"] = room.get("nextMsgId", 0) + 1
    room["chat"].append({
        "id": room["nextMsgId"],
        "time": now,
        "from": sender,
        "callsign": callsign,
        "playerId": player_id,
        "text": text,
    })
    room["chat"] = room["chat"][-40:]


def _clean_look(look) -> dict:
    """Character look chosen by the player (validated, small ints / short keys only)."""
    out = {"skin": 1, "hair": "short", "hairColor": 0, "build": "m"}
    if isinstance(look, dict):
        if isinstance(look.get("skin"), int) and 0 <= look["skin"] < 5:
            out["skin"] = look["skin"]
        if look.get("hair") in ("short", "long", "bun", "bald"):
            out["hair"] = look["hair"]
        if isinstance(look.get("hairColor"), int) and 0 <= look["hairColor"] < 5:
            out["hairColor"] = look["hairColor"]
        if look.get("build") in ("m", "f"):
            out["build"] = look["build"]
    return out


def _role_count(room: dict, role_key: str, exclude: str | None = None) -> int:
    return sum(1 for pid, p in room["players"].items() if p.get("roleKey") == role_key and pid != exclude)


def _role_slots(room: dict) -> dict:
    return {k: {"max": v, "used": _role_count(room, k)} for k, v in ROLE_LIMITS.items()}


def _public_players(room: dict) -> list[dict]:
    return [
        {
            "playerId": p["playerId"],
            "callsign": p["callsign"],
            "name": p["name"],
            "role": p["role"],
            "roleKey": p.get("roleKey", "field"),
            "look": p.get("look"),
            "color": p["color"],
            "isHost": p["playerId"] == room["hostId"],
            "pose": p["pose"],
            "carry": p.get("carry"),
            "carrier": p.get("carrier"),
            "downed": p.get("downed", False),
            "recovery": p.get("recovery", 0),
            "siteSlot": p["siteSlot"],
        }
        for p in room["players"].values()
    ]


GATE_Z = 42


def _site_spawn(slot: int) -> dict:
    return {"x": 15 + slot * 5, "z": 56.4, "y": 0, "rotY": 3.14, "moving": False,
            "talking": False, "activeRoom": f"HS-{slot + 1:02}", "health": 100,
            "vehicle": {"x": 15 + slot * 5, "z": 48, "yaw": 0, "driving": False}}


def _pose_number(value: object, fallback: float, lower: float, upper: float) -> float:
    if type(value) in (int, float) and lower <= value <= upper:
        return float(value)
    return fallback


def _gate_crossing(before: dict, after: dict) -> bool:
    if (before["z"] < GATE_Z) == (after["z"] < GATE_Z):
        return True
    if before.get("y", 0) > 0.45 or after["y"] > 0.45 or abs(before["z"] - after["z"]) > 7:
        return False
    fraction = (GATE_Z - before["z"]) / (after["z"] - before["z"])
    cross_x = before["x"] + (after["x"] - before["x"]) * fraction
    return (
        abs(before["x"] - after["x"]) <= 7
        and 2.35 <= cross_x <= 9.65
        and (before.get("gatePermit") or after.get("gatePermit"))
        and (after["z"] >= GATE_Z or after["siteId"])
    )


def _allows_cdu_action(player: dict, command: object) -> bool:
    if not isinstance(command, dict) or player.get("downed"):
        return False
    kind, source = command.get("type"), command.get("src")
    if not isinstance(kind, str):
        return False
    pose = player["pose"]
    if kind == "spot" and source == "LAB-101":
        return pose["y"] <= 0.55 and 36.3 <= pose["x"] <= 45.7 and 25.3 <= pose["z"] <= 32.7
    if kind in ("fieldValve", "motor") and isinstance(source, str) and source.startswith("FIELD"):
        return pose["z"] < GATE_Z and player["roleKey"] in ("field", "engineer", "hse")
    if kind == "shiftWork":
        return _allows_shift_work(player, command)
    # Crew procedure commands (task panel): who may do what, from anywhere on the radio
    if kind == "game":
        op, role = command.get("op"), player["roleKey"]
        if op == "inspect":
            return pose["z"] < GATE_Z and role in ("field", "engineer", "hse")
        if op in ("report", "confirm"):
            return role in ("field", "engineer", "hse")
        if op in ("assign", "removeTask"):
            return role in ("board", "engineer")
        if op == "rec":
            return role == "engineer"
        return False
    # The shared plant never stays frozen in co-op: any crew member may put it back to RUN
    if kind == "freeze" and command.get("on") is False:
        return True
    if (pose["y"] > 0.55 or not 18.3 <= pose["x"] <= 31.7 or not 25.3 <= pose["z"] <= 34.7
            or player.get("carry") or pose.get("seat") == "clinic-rest" or pose.get("vehicle", {}).get("driving")):
        return False
    if kind in ("session", "exercise", "freeze", "speed"):
        return False
    return (player["roleKey"] in ("board", "engineer") or kind in ("ack", "alertClose", "spot")
            or (kind == "esd" and player["roleKey"] == "hse"))



def _allows_shift_work(player: dict, command: dict) -> bool:
    pose, role = player["pose"], player["roleKey"]
    x, y, z = pose["x"], pose["y"], pose["z"]
    if z >= GATE_Z or player.get("carry") or pose.get("seat") == "clinic-rest" or pose.get("vehicle", {}).get("driving"):
        return False
    in_control = y <= 0.55 and 18.3 <= x <= 31.7 and 25.3 <= z <= 34.7
    field = role in ("field", "engineer", "hse")
    at_heater = field and pose.get("harness") and abs(y - 4.3) < 0.5 and (x + 1.6) ** 2 + (z + 0.1) ** 2 <= 0.85 ** 2
    op = command.get("op")
    if op in ("pumpStart", "pumpDispatch", "pumpAuthorize", "pumpVerify", "pumpCancel", "pumpChangeover", "watchStart"):
        return in_control and role in ("board", "engineer")
    if op in ("pumpReport", "pumpRepair", "pumpMotor", "pumpReset", "pumpCheckStandby"):
        unit = command.get("unit")
        if not field or y >= 0.6 or unit not in ("A", "B"):
            return False
        station_z = 1.0 if unit == "A" else 5.5
        return (x + 29.4) ** 2 + (z - station_z) ** 2 <= 1.65 ** 2
    if op in ("permitRequest", "permitJoin"):
        return field
    if op in ("permitIssue", "permitResume"):
        return in_control and role == "hse"
    if op == "permitStop":
        return role == "hse"
    if op == "permitInspect":
        return bool(at_heater)
    if op == "permitClose":
        return (in_control and role == "hse") or bool(at_heater)
    return False

def coop_join(payload: dict) -> tuple[int, dict]:
    now = time.time()
    raw_code = str(payload.get("room") or "").strip().upper()
    code = "".join(ch for ch in raw_code if ch.isalnum())[:8]
    name = str(payload.get("name") or "Operator").strip()[:24] or "Operator"
    role_key = str(payload.get("roleKey") or "field")
    if role_key not in ROLE_LIMITS:
        role_key = "field"
    role = ROLE_LABELS[role_key]
    look = _clean_look(payload.get("look"))

    with COOP_LOCK:
        _prune_rooms_locked(now)
        if not code:
            code = _make_room_code()
        room = COOP_ROOMS.get(code)
        if room is None:
            room = {
                "code": code,
                "hostId": None,
                "nextSeat": 1,
                "rev": 0,
                "simSnapshot": None,
                "pendingActions": [],
                "players": {},
                "chat": [],
                "nextMsgId": 0,
                "voice": [],
                "nextVoiceId": 0,
                "nextRtcId": 0,
                "lastActivity": now,
            }
            COOP_ROOMS[code] = room
            _add_chat_locked(room, now, "SYSTEM", "SYS", f"Co-op Shift Room {code} opened.")

        if len(room["players"]) >= MAX_PLAYERS:
            return 409, {"error": f"Room {code} is full ({MAX_PLAYERS} crew).", "slots": _role_slots(room)}
        if _role_count(room, role_key) >= ROLE_LIMITS[role_key]:
            return 409, {"error": f"All {ROLE_LABELS[role_key]} seats are taken in room {code}.", "slots": _role_slots(room)}

        seat = room["nextSeat"]
        room["nextSeat"] += 1
        player_id = secrets.token_hex(8)
        rtc_key = secrets.token_urlsafe(24)
        callsign = f"OP-{seat:02d}"
        color = PLAYER_COLORS[(seat - 1) % len(PLAYER_COLORS)]
        if room["hostId"] is None:
            room["hostId"] = player_id
        occupied_slots = {p["siteSlot"] for p in room["players"].values()}
        slot = next(slot for slot in range(MAX_PLAYERS) if slot not in occupied_slots)

        room["players"][player_id] = {
            "playerId": player_id,
            "callsign": callsign,
            "name": name,
            "role": role,
            "roleKey": role_key,
            "look": look,
            "color": color,
            "lastSeen": now,
            "rtcKey": rtc_key,
            "rtcSignals": [],
            "siteSlot": slot,
            "pose": _site_spawn(slot),
        }
        room["lastActivity"] = now
        _add_chat_locked(room, now, "SYSTEM", "SYS", f"{callsign} ({name} · {role}) joined the shift.")

        return 200, {
            "room": code,
            "playerId": player_id,
            "rtcKey": rtc_key,
            "callsign": callsign,
            "color": color,
            "hostId": room["hostId"],
            "isHost": player_id == room["hostId"],
            "rev": room["rev"],
            "simSnapshot": room["simSnapshot"],
            "players": _public_players(room),
            "slots": _role_slots(room),
            "chat": room["chat"],
            "voiceLatestId": room.get("nextVoiceId", 0),
        }


def _pose_health(value: object) -> int:
    if isinstance(value, (int, float)) and 0 <= value <= 100:
        return round(value)
    return 100


def _pose_interaction(value: object) -> dict | None:
    names = ("button", "breaker", "valve", "sample", "coffee", "harness", "clip",
             "firstAid", "inspect", "terminal", "recoil", "safety", "punch", "earmuffs")
    if not isinstance(value, dict) or value.get("name") not in names:
        return None
    progress = value.get("progress")
    if type(progress) not in (int, float) or not 0 <= progress < 1:
        return None
    return {"name": value["name"], "progress": progress}


def _rtc_authorized(player: dict, key: object) -> bool:
    return isinstance(key, str) and key.isascii() and secrets.compare_digest(player["rtcKey"], key)


def coop_rtc(payload: dict) -> tuple[int, dict]:
    """Forward an offer or answer only to its intended teammate."""
    code = str(payload.get("room") or "").strip().upper()
    sender = payload.get("playerId")
    recipient = payload.get("to")
    kind, sdp = payload.get("type"), payload.get("sdp")
    if not isinstance(sender, str) or not isinstance(recipient, str) or sender == recipient:
        return 400, {"error": "Expected a teammate as recipient"}
    if kind not in ("offer", "answer") or not isinstance(sdp, str) or not sdp or len(sdp) > MAX_RTC_SDP:
        return 400, {"error": "Invalid radio signal"}

    with COOP_LOCK:
        now = time.time()
        _prune_rooms_locked(now)
        room = COOP_ROOMS.get(code)
        if room is None or sender not in room["players"] or recipient not in room["players"]:
            return 404, {"error": "Room or player session not found"}
        if not _rtc_authorized(room["players"][sender], payload.get("rtcKey")):
            return 403, {"error": "Invalid radio session key"}
        room["nextRtcId"] += 1
        signals = room["players"][recipient]["rtcSignals"]
        signals.append({"id": room["nextRtcId"], "from": sender, "type": kind, "sdp": sdp, "time": now})
        del signals[:-32]
        COOP_COND.notify_all()
        return 200, {"ok": True}


def _release_rescue(room: dict, player_id: str, *, at_landing: bool = False) -> None:
    people = room["players"]
    person = people[player_id]
    if person.get("carry") in people:
        patient = people[person["carry"]]
        if at_landing and person["pose"].get("climbing") and person.get("lastStablePose"):
            _move_patient(person["lastStablePose"], patient)
        patient["carrier"] = None
    if person.get("carrier") in people:
        people[person["carrier"]]["carry"] = None
    person["carry"] = None
    person["carrier"] = None


def _move_patient(position: dict, patient: dict) -> None:
    patient["pose"].update({k: position.get(k) for k in ("x", "y", "z", "rotY", "activeRoom")})
    patient["pose"].update(moving=False, climbing=False, crouched=False, health=0, seat=None, interaction=None)


def coop_rescue(payload: dict) -> tuple[int, dict]:
    code = str(payload.get("room") or "").strip().upper()
    player_id, target, action = payload.get("playerId"), payload.get("target"), payload.get("action")
    if not isinstance(player_id, str) or not isinstance(target, str):
        return 400, {"error": "Invalid rescue request"}
    with COOP_LOCK:
        now = time.time()
        _prune_rooms_locked(now)
        room = COOP_ROOMS.get(code)
        if room is None or player_id not in room["players"]:
            return 404, {"error": "Room or player session not found"}
        carrier = room["players"][player_id]
        if not _rtc_authorized(carrier, payload.get("rtcKey")):
            return 403, {"error": "Invalid co-op session key"}
        if carrier.get("downed") or carrier["pose"].get("climbing") or carrier["pose"].get("seat"):
            return 409, {"error": "Stand on a stable surface to help"}
        patient = room["players"].get(target)
        if not patient or not patient.get("downed") or player_id == target:
            return 409, {"error": "Teammate is unavailable for rescue"}
        before = carrier["pose"]
        if action == "pickup":
            after = patient["pose"]
            if carrier.get("carry") or patient.get("carrier"):
                return 409, {"error": "A rescue is already in progress"}
            distance = math.hypot(before["x"] - after["x"], before["z"] - after["z"])
            if (not distance <= RESCUE_REACH or not abs(before.get("y", 0) - after.get("y", 0)) <= 0.65
                    or before.get("activeRoom") != after.get("activeRoom")):
                return 409, {"error": "Move closer on the same level and side of the door as the patient"}
            carrier["carry"] = target
            patient["carrier"] = player_id
            _move_patient(carrier["pose"], patient)
        elif action in ("drop", "treat") and carrier.get("carry") == target:
            if action == "treat" and (
                not before.get("y", 0) < 0.6 or
                not math.hypot(before["x"] - CLINIC_TREAT_X, before["z"] - CLINIC_TREAT_Z) <= 1.6
            ):
                return 409, {"error": "Bring the patient to the treatment bed in CL-101"}
            _move_patient(carrier["pose"], patient)
            _release_rescue(room, player_id)
            if action == "treat":
                patient["downed"] = False
                patient["pose"].update(x=CLINIC_TREAT_X, y=0, z=CLINIC_TREAT_Z - 0.7, health=100)
                patient["recovery"] = patient.get("recovery", 0) + 1
        else:
            return 409, {"error": "You are not carrying that patient"}
        _add_chat_locked(room, now, "SYSTEM", "SYS", f"{carrier['callsign']} · {action} · {patient['callsign']}")
        COOP_COND.notify_all()
        return 200, {"ok": True}


def coop_sync(payload: dict) -> tuple[int, dict]:
    now = time.time()
    code = str(payload.get("room") or "").strip().upper()
    player_id = str(payload.get("playerId") or "").strip()

    with COOP_LOCK:
        _prune_rooms_locked(now)
        room = COOP_ROOMS.get(code)
        if room is None or player_id not in room["players"]:
            return 404, {"error": "Room or player session not found"}

        player = room["players"][player_id]
        mutates_room = any(key in payload for key in ("pose", "actions", "profile", "simSnapshot", "chatOut"))
        if mutates_room and not _rtc_authorized(player, payload.get("rtcKey")):
            return 403, {"error": "Invalid co-op session key"}
        player["lastSeen"] = now
        room["lastActivity"] = now

        pose = payload.get("pose")
        site_correction = None
        pose_seq = payload.get("poseSeq")
        if (isinstance(pose, dict) and not player.get("downed") and
                pose.get("recovery", 0) == player.get("recovery", 0) and
                (type(pose_seq) is not int or pose_seq > player.get("poseSeq", -1))):
            if type(pose_seq) is int:
                player["poseSeq"] = pose_seq
            previous = player["pose"]
            x = _pose_number(pose.get("x"), previous["x"], -61, 65)
            z = _pose_number(pose.get("z"), previous["z"], -45, 64)
            y = _pose_number(pose.get("y", 0), previous.get("y", 0), 0, 40)
            slot = player["siteSlot"]
            near_locker = y < 0.55 and math.hypot(x - (15.8 + slot * 5), z - 58.56) <= 1.4
            seat = pose.get("seat")
            if seat == "clinic-rest":
                occupied = any(pid != player_id and other["pose"].get("seat") == seat for pid, other in room["players"].items())
                if occupied or player.get("carry") or abs(x + 15.15) > 0.1 or abs(z - 30.85) > 0.1 or abs(y - 0.75) > 0.1:
                    site_correction = {"x": previous["x"], "y": previous.get("y", 0), "z": previous["z"], "message": "The rest bed is unavailable"}
                    x, y, z, seat = previous["x"], previous.get("y", 0), previous["z"], None
            elif not isinstance(seat, str) or not seat.startswith("chair-"):
                seat = None
            candidate = {
                "x": x,
                "z": z,
                "rotY": _pose_number(pose.get("rotY"), previous.get("rotY", 0), -10000, 10000),
                "moving": bool(pose.get("moving", False)),
                "talking": bool(pose.get("talking", False)),
                "y": y,
                "climbing": bool(pose.get("climbing", False)),
                "crouched": pose.get("crouched") is True,
                "tabletStowed": pose.get("tabletStowed") is True,
                "activeRoom": pose.get("activeRoom"),
                "health": _pose_health(pose.get("health")),
                "interaction": _pose_interaction(pose.get("interaction")),
                "harness": pose.get("harness") is True,
                "earmuffs": pose.get("earmuffs") is True,
                "attached": pose.get("harness") is True and pose.get("attached") is True,
                "seat": seat,
                "siteId": pose.get("siteId") is True if near_locker else previous.get("siteId", False),
            }
            candidate["gatePermit"] = (pose.get("gatePermit") is True and abs(z - GATE_Z) <= 4.7
                                       and 2 <= x <= 10 and (candidate["siteId"] or z < GATE_Z))
            vehicle = pose.get("vehicle")
            old_car = previous.get("vehicle") or _site_spawn(slot)["vehicle"]
            candidate["vehicle"] = old_car
            if isinstance(vehicle, dict):
                driving = vehicle.get("driving") is True and y < 0.25 and not seat and not player.get("carry")
                vx = _pose_number(vehicle.get("x"), old_car["x"], -61, 65)
                vz = _pose_number(vehicle.get("z"), old_car["z"], -45, 64)
                yaw = _pose_number(vehicle.get("yaw"), old_car["yaw"], -10000, 10000)
                if driving and math.hypot(vx - x, vz - z) <= 0.2:
                    candidate["vehicle"] = {"x": vx, "z": vz, "yaw": yaw, "driving": True}
                else:
                    candidate["vehicle"] = {**old_car, "driving": False}
            decor = pose.get("decor")
            candidate["decor"] = previous.get("decor")
            if isinstance(decor, dict) and (near_locker or candidate["decor"] is None):
                candidate["decor"] = {
                    "wall": int(_pose_number(decor.get("wall"), 0, 0, 3)),
                    "floor": int(_pose_number(decor.get("floor"), 0, 0, 2)),
                    "desk": decor.get("desk") is True,
                }
            if not _gate_crossing(previous, candidate):
                site_correction = {"x": previous["x"], "y": previous.get("y", 0), "z": previous["z"], "message": "Use the security gate with your staff ID"}
                candidate.update(x=previous["x"], y=previous.get("y", 0), z=previous["z"],
                                 activeRoom=previous.get("activeRoom"), moving=False, seat=None, vehicle=old_car, gatePermit=False)
            player["pose"] = candidate
            if site_correction:
                site_correction["vehicle"] = candidate["vehicle"]
                site_correction["siteId"] = candidate["siteId"]
            if not player["pose"]["climbing"] and player["pose"]["health"] > 0:
                player["lastStablePose"] = player["pose"].copy()
            carried = room["players"].get(player.get("carry"))
            if carried:
                _move_patient(player["pose"], carried)
            if player["pose"]["health"] == 0:
                player["downed"] = True
                player["pose"].update(moving=False, climbing=False, crouched=False, seat=None, interaction=None, gatePermit=False)
                player["pose"]["vehicle"] = {**player["pose"]["vehicle"], "driving": False}
                _release_rescue(room, player_id)

        # Role / look change while in the room (role seats still limited)
        profile = payload.get("profile")
        profile_error = None
        if isinstance(profile, dict):
            if "look" in profile:
                player["look"] = _clean_look(profile.get("look"))
            new_role = profile.get("roleKey")
            if new_role in ROLE_LIMITS and new_role != player.get("roleKey"):
                if _role_count(room, new_role, exclude=player_id) >= ROLE_LIMITS[new_role]:
                    profile_error = f"All {ROLE_LABELS[new_role]} seats are taken."
                else:
                    player["roleKey"] = new_role
                    player["role"] = ROLE_LABELS[new_role]
                    _add_chat_locked(room, now, "SYSTEM", "SYS", f"{player['callsign']} ({player['name']}) is now {ROLE_LABELS[new_role]}.")

        changed = False
        chat_out = payload.get("chatOut")
        if isinstance(chat_out, list):
            for msg in chat_out[:5]:
                txt = str(msg or "").strip()[:180]
                if txt:
                    _add_chat_locked(room, now, player["name"], player["callsign"], txt, player_id)
                    changed = True

        is_host = player_id == room["hostId"]
        if is_host:
            snap = payload.get("simSnapshot")
            if isinstance(snap, dict):
                previous = room["simSnapshot"] or {}
                if snap.get("shiftId") and previous.get("shiftId") != snap["shiftId"]:
                    for crew in room["players"].values():
                        crew.update(carry=None, carrier=None, downed=False)
                        crew["pose"].update(_site_spawn(crew["siteSlot"]))
                        crew["pose"].update(climbing=False, crouched=False, earmuffs=False, seat=None, interaction=None, gatePermit=False)
                        crew["recovery"] = crew.get("recovery", 0) + 1
                room["simSnapshot"] = snap
                room["rev"] += 1
                changed = True
        else:
            actions = payload.get("actions")
            if isinstance(actions, list):
                for act in actions[:20]:
                    if isinstance(act, dict) and "type" in act:
                        if act["type"] == "heater_work" and (
                            player.get("roleKey") != "hse" or not isinstance(act.get("payload"), bool)
                        ):
                            continue
                        if act["type"] == "cdu" and not _allows_cdu_action(player, act.get("payload")):
                            continue
                        command = act.get("payload")
                        if act["type"] == "cdu" and command["type"] == "shiftWork":
                            command = {**command, "solo": False, "crewId": player["callsign"],
                                       "fromControl": command["op"] == "permitClose" and player["roleKey"] == "hse"
                                       and player["pose"]["y"] <= 0.55,
                                       "by": f"{player['callsign']} {player['name']}"}
                        room["pendingActions"].append({
                            "from": player["callsign"],
                            "type": act["type"],
                            "payload": command,
                        })
                        changed = True
        if changed:
            COOP_COND.notify_all()

        try:
            voice_since = int(payload.get("voiceSince") or 0)
        except (TypeError, ValueError):
            voice_since = 0
        try:
            known_rev = int(payload.get("knownRev", -1))
        except (TypeError, ValueError):
            known_rev = -1
        try:
            chat_latest = int(payload.get("chatLatest", -1))
        except (TypeError, ValueError):
            chat_latest = -1
        try:
            wait_ms = max(0, min(MAX_WAIT_MS, int(payload.get("waitMs") or 0)))
        except (TypeError, ValueError):
            wait_ms = 0

        rtc_since = payload.get("rtcSince", 0)
        if type(rtc_since) is not int or rtc_since < 0:
            rtc_since = 0
        rtc_enabled = _rtc_authorized(player, payload.get("rtcKey"))

        # Long-poll: hold the request until there is news for this player (or the timeout)
        if wait_ms:
            def has_news() -> bool:
                r = COOP_ROOMS.get(code)
                if r is None or player_id not in r["players"]:
                    return True
                if r.get("nextMsgId", 0) != chat_latest or r.get("nextVoiceId", 0) > voice_since:
                    return True
                if rtc_enabled and any(sig["id"] > rtc_since for sig in player["rtcSignals"]):
                    return True
                if r["hostId"] == player_id:
                    return bool(r["pendingActions"])
                return r["rev"] != known_rev
            COOP_COND.wait_for(has_news, timeout=wait_ms / 1000.0)
            now = time.time()
            room = COOP_ROOMS.get(code)
            if room is None or player_id not in room["players"]:
                return 404, {"error": "Room or player session not found"}
            is_host = player_id == room["hostId"]

        pending_for_host = []
        if is_host and room["pendingActions"]:
            pending_for_host = room["pendingActions"]
            room["pendingActions"] = []

        # Walkie-talkie clips newer than what this client already heard (never echo own clips)
        room["voice"] = [v for v in room.get("voice", []) if now - v["time"] <= VOICE_KEEP_SEC]
        voice_out = [
            {k: v[k] for k in ("id", "playerId", "callsign", "name", "mime", "audio", "durationMs")}
            for v in room["voice"]
            if v["id"] > voice_since and v["playerId"] != player_id
        ]

        rtc_out = []
        if rtc_enabled:
            signals = player["rtcSignals"]
            signals[:] = [sig for sig in signals if now - sig["time"] <= RTC_SIGNAL_KEEP_SEC]
            rtc_out = [
                {k: sig[k] for k in ("id", "from", "type", "sdp")}
                for sig in signals if sig["id"] > rtc_since and sig["from"] in room["players"]
            ]

        # Only send what changed since the client's last sync (keeps polling light)
        latest_msg = room.get("nextMsgId", 0)
        send_snapshot = (not is_host) and room["rev"] != known_rev

        return 200, {
            "room": code,
            "hostId": room["hostId"],
            "isHost": is_host,
            "voice": voice_out,
            "rtcSignals": rtc_out,
            "voiceLatestId": room.get("nextVoiceId", 0),
            "rev": room["rev"],
            "simSnapshot": room["simSnapshot"] if send_snapshot else None,
            "pendingActions": pending_for_host,
            "players": _public_players(room),
            "slots": _role_slots(room),
            "profileError": profile_error,
            "siteCorrection": site_correction,
            "chatLatest": latest_msg,
            "chat": room["chat"] if latest_msg != chat_latest else None,
        }


def coop_leave(payload: dict) -> tuple[int, dict]:
    now = time.time()
    code = str(payload.get("room") or "").strip().upper()
    player_id = str(payload.get("playerId") or "").strip()

    with COOP_LOCK:
        room = COOP_ROOMS.get(code)
        if room and player_id in room["players"]:
            _release_rescue(room, player_id, at_landing=True)
            left = room["players"].pop(player_id)
            _add_chat_locked(room, now, "SYSTEM", "SYS", f"{left['callsign']} ({left['name']}) left the shift.")
            if room["hostId"] == player_id:
                room["hostId"] = next(iter(room["players"]), None)
            room["lastActivity"] = now
            COOP_COND.notify_all()
        return 200, {"ok": True}


def coop_voice(payload: dict) -> tuple[int, dict]:
    """Store a push-to-talk walkie-talkie clip (base64 audio) for the room."""
    now = time.time()
    code = str(payload.get("room") or "").strip().upper()
    player_id = str(payload.get("playerId") or "").strip()
    audio = payload.get("audio")
    mime = str(payload.get("mime") or "audio/webm").split(";", 1)[0].strip().lower()
    if not isinstance(audio, str) or not audio or len(audio) > MAX_VOICE_B64:
        return 400, {"error": "Missing or oversized audio clip"}
    if not mime.startswith(VOICE_MIME_PREFIXES):
        return 400, {"error": "Unsupported audio type"}
    try:
        duration_ms = max(0, min(20000, int(payload.get("durationMs") or 0)))
    except (TypeError, ValueError):
        duration_ms = 0

    with COOP_LOCK:
        room = COOP_ROOMS.get(code)
        if room is None or player_id not in room["players"]:
            return 404, {"error": "Room or player session not found"}
        player = room["players"][player_id]
        player["lastSeen"] = now
        room["lastActivity"] = now
        room["nextVoiceId"] = room.get("nextVoiceId", 0) + 1
        clip = {
            "id": room["nextVoiceId"],
            "time": now,
            "playerId": player_id,
            "callsign": player["callsign"],
            "name": player["name"],
            "mime": mime,
            "audio": audio,
            "durationMs": duration_ms,
        }
        room.setdefault("voice", []).append(clip)
        room["voice"] = room["voice"][-8:]
        secs = max(1, round(duration_ms / 1000))
        _add_chat_locked(room, now, player["name"], player["callsign"], f"📻 voice message ({secs}s)", player_id)
        COOP_COND.notify_all()
        return 200, {"ok": True, "id": clip["id"]}


class ReusableThreadingHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class SimHandler(SimpleHTTPRequestHandler):
    """Static + Co-op API handler with explicit ES module MIME types."""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
    }

    def end_headers(self) -> None:
        path = self.path.split("?", 1)[0]
        if path.startswith("/api/") or path == "/healthz":
            self.send_header("Cache-Control", "no-store")
        else:
            # Revalidate every load (fast 304s) so updates show up immediately after a deploy
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _serve_gzip(self) -> bool:
        """Serve a text asset gzip-compressed with an ETag. Returns False to fall back to the default."""
        if "gzip" not in (self.headers.get("Accept-Encoding") or ""):
            return False
        fs_path = self.translate_path(self.path)
        if os.path.isdir(fs_path):
            if not self.path.split("?", 1)[0].endswith("/"):
                return False  # let the default handler redirect to the trailing slash
            fs_path = os.path.join(fs_path, "index.html")
        ext = os.path.splitext(fs_path)[1].lower()
        if ext not in GZIP_TYPES or not os.path.isfile(fs_path):
            return False
        st = os.stat(fs_path)
        etag = f'"{st.st_mtime_ns:x}-{st.st_size:x}-gz"'
        if self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Vary", "Accept-Encoding")
            self.end_headers()
            return True
        key = (fs_path, st.st_mtime_ns)
        with GZIP_LOCK:
            body = GZIP_CACHE.get(key)
        if body is None:
            with open(fs_path, "rb") as f:
                body = gzip.compress(f.read(), compresslevel=6)
            with GZIP_LOCK:
                if len(GZIP_CACHE) > 400:
                    GZIP_CACHE.clear()
                GZIP_CACHE[key] = body
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(fs_path))
        self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("ETag", etag)
        self.send_header("Vary", "Accept-Encoding")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)
        return True

    def log_message(self, format: str, *args) -> None:
        # Quiet periodic /api/coop/sync and /healthz polling logs
        if args and isinstance(args[0], str) and ("/api/coop/sync" in args[0] or "/healthz" in args[0]):
            return
        super().log_message(format, *args)

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/healthz":
            with COOP_LOCK:
                room_count = len(COOP_ROOMS)
            self._send_json(200, {"ok": True, "rooms": room_count})
            return
        if self._serve_gzip():
            return
        super().do_GET()

    def _send_json(self, status: int, data: dict) -> None:
        body = json.dumps(data, separators=(",", ":")).encode("utf-8")
        gz = len(body) > 1400 and "gzip" in (self.headers.get("Accept-Encoding") or "")
        if gz:
            body = gzip.compress(body, compresslevel=5)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        if gz:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:
        path = self.path.split("?", 1)[0]
        if not path.startswith("/api/coop/"):
            self._send_json(404, {"error": "Unknown API endpoint"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length"})
            return
        if length < 0 or length > MAX_POST_BYTES:
            self._send_json(413, {"error": "Payload too large"})
            return
        raw = self.rfile.read(length) if length else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8")) if raw else {}
        except json.JSONDecodeError:
            self._send_json(400, {"error": "Invalid JSON"})
            return
        if not isinstance(payload, dict):
            self._send_json(400, {"error": "Expected JSON object"})
            return

        if path == "/api/coop/join":
            status, res = coop_join(payload)
        elif path == "/api/coop/sync":
            status, res = coop_sync(payload)
        elif path == "/api/coop/leave":
            status, res = coop_leave(payload)
        elif path == "/api/coop/rescue":
            status, res = coop_rescue(payload)
        elif path == "/api/coop/rtc":
            status, res = coop_rtc(payload)
        elif path == "/api/coop/voice":
            status, res = coop_voice(payload)
        else:
            status, res = 404, {"error": "Unknown Co-op route"}
        self._send_json(status, res)


def main() -> int:
    default_port = int(os.environ.get("PORT", "8780"))
    default_host = os.environ.get("HOST", "127.0.0.1")
    parser = argparse.ArgumentParser(description="Serve CDU-101 3D Refinery Simulator locally, on LAN, or in cloud.")
    parser.add_argument("--port", type=int, default=default_port, help="Port to listen on (default: $PORT or 8780)")
    parser.add_argument("--host", default=default_host, help="Bind address (default: $HOST or 127.0.0.1)")
    parser.add_argument("--lan", action="store_true", help="Bind 0.0.0.0 so friends on LAN or cloud can join Co-op")
    parser.add_argument("--no-browser", action="store_true", help="Do not open a browser window automatically")
    args = parser.parse_args()

    bind_host = "0.0.0.0" if args.lan else args.host
    web_dir = Path(__file__).resolve().parent / "web"
    if not web_dir.is_dir():
        print(f"ERROR: Missing web directory at {web_dir}", file=sys.stderr)
        return 1

    handler = partial(SimHandler, directory=str(web_dir))
    server = ReusableThreadingHTTPServer((bind_host, args.port), handler)
    local_url = f"http://127.0.0.1:{server.server_port}/"
    print(f"CDU-101 3D Refinery Simulator running at {local_url} (Ctrl+C to stop)")
    if bind_host == "0.0.0.0":
        lan_ip = _detect_lan_ip()
        print(f"LAN Co-op URL for teammates: http://{lan_ip}:{server.server_port}/")

    if not args.no_browser:
        webbrowser.open(local_url)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down simulator server.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
