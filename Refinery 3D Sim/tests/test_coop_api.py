#!/usr/bin/env python3
"""Integration test for the Co-op multiplayer HTTP API on run_sim.py."""

from __future__ import annotations

import json
import sys
import urllib.request
import urllib.error

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8780"


def post(path: str, payload: dict) -> dict:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        f"{BASE}{path}",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=5) as resp:
        assert resp.status == 200
        return json.loads(resp.read().decode("utf-8"))


def test_rescue():
    rescuer = post("/api/coop/join", {"name": "Rescuer", "roleKey": "field"})
    code = rescuer["room"]
    injured = post("/api/coop/join", {"name": "Injured", "room": code, "roleKey": "engineer"})
    helper = post("/api/coop/join", {"name": "Helper", "room": code, "roleKey": "hse"})

    def sync(who, **pose):
        result = post("/api/coop/sync", {"room": code, "playerId": who["playerId"], "pose": pose})
        return {p["playerId"]: p for p in result["players"]}

    def rescue(who, action, expected=200):
        try:
            result = post("/api/coop/rescue", {
                "room": code, "playerId": who["playerId"], "rtcKey": who["rtcKey"],
                "target": injured["playerId"], "action": action,
            })
            assert expected == 200 and result["ok"]
        except urllib.error.HTTPError as exc:
            assert exc.code == expected

    iid = injured["playerId"]
    sync(injured, x=1, y=4.3, z=2, health=0)
    denied = sync(injured, x=38, y=0, z=28, health=100)[iid]
    assert denied["downed"] and denied["pose"]["x"] == 1 and denied["pose"]["health"] == 0
    sync(rescuer, x=1.5, z=2, health=100)
    rescue(rescuer, "pickup", 409)
    sync(rescuer, x=1.5, y=4.3, z=2, health=100)
    rescue(rescuer, "pickup")
    sync(helper, x=1.5, y=4.3, z=2, health=100)
    rescue(helper, "pickup", 409)
    rescue(rescuer, "treat", 409)
    carry = sync(rescuer, x=1, y=0, z=5, health=100)[iid]
    assert carry["carrier"] == rescuer["playerId"] and carry["pose"]["z"] == 5
    sync(rescuer, x=1, y=2.5, z=5, health=100, climbing=True)
    post("/api/coop/leave", {"room": code, "playerId": rescuer["playerId"]})
    released = sync(helper, x=1, y=0, z=5, activeRoom="CL-101")[iid]
    assert released["carrier"] is None and released["pose"]["y"] == 0
    rescue(helper, "pickup", 409)
    sync(helper, x=1, y=0, z=5)
    rescue(helper, "pickup")
    sync(helper, x=-11.5, y=0, z=30.8, health=100, activeRoom="CL-101")
    rescue(helper, "treat")
    recovered = sync(injured, x=1, y=0, z=5, health=0, recovery=0)[iid]
    assert recovered["recovery"] == 1 and recovered["pose"]["health"] == 100 and not recovered["downed"]
    assert recovered["pose"]["activeRoom"] == "CL-101" and recovered["pose"]["x"] == -11.5
    sync(injured, x=-11.5, y=0, z=30.8, health=100, recovery=1)
    for who in [helper, injured]:
        post("/api/coop/leave", {"room": code, "playerId": who["playerId"]})


def main() -> int:
    # 1. Host creates room
    h = post("/api/coop/join", {"name": "HostEng", "role": "Board Operator"})
    code = h["room"]
    assert h["isHost"] is True
    assert h["callsign"] == "OP-01"
    assert len(code) >= 4

    # 2. Client joins same room
    c = post("/api/coop/join", {"room": code, "name": "FieldEng", "role": "Field Operator"})
    assert c["isHost"] is False
    assert c["callsign"] == "OP-02"
    assert len(c["players"]) == 2

    # Only the addressed, authenticated peer receives WebRTC signaling.
    other = post("/api/coop/join", {"name": "OtherRoom"})
    offer = {
        "room": code, "playerId": h["playerId"], "rtcKey": h["rtcKey"],
        "to": c["playerId"], "type": "offer", "sdp": "v=0",
    }
    assert post("/api/coop/rtc", offer)["ok"]
    for bad, status in [({"rtcKey": c["rtcKey"]}, 403), ({"to": other["playerId"]}, 404)]:
        try:
            post("/api/coop/rtc", {**offer, **bad})
        except urllib.error.HTTPError as exc:
            assert exc.code == status
        else:
            raise AssertionError("invalid signal accepted")
    assert all("rtcKey" not in player for player in c["players"])
    assert post("/api/coop/sync", {"room": code, "playerId": c["playerId"]})["rtcSignals"] == []
    assert post("/api/coop/sync", {**offer, "rtcSince": 0})["rtcSignals"] == []
    receipt = {"room": code, "playerId": c["playerId"], "rtcKey": c["rtcKey"]}
    signals = post("/api/coop/sync", {**receipt, "rtcSince": 0})["rtcSignals"]
    assert len(signals) == 1 and signals[0]["from"] == h["playerId"] and signals[0]["type"] == "offer"
    assert post("/api/coop/sync", {**receipt, "rtcSince": signals[0]["id"]})["rtcSignals"] == []
    post("/api/coop/leave", {"room": other["room"], "playerId": other["playerId"]})

    # 3. Host publishes simSnapshot + pose
    hs1 = post("/api/coop/sync", {
        "room": code,
        "playerId": h["playerId"],
        "pose": {"x": 8.0, "z": 9.0, "rotY": 1.2, "moving": True, "activeRoom": "CR-101"},
        "simSnapshot": {"time": 12.5, "worldTimeHours": 8.25, "controls": {"fuelValve": 62}},
    })
    assert hs1["isHost"] is True
    assert hs1["rev"] == 1

    # 4. Client receives snapshot, sends valve action + chat
    cs1 = post("/api/coop/sync", {
        "room": code,
        "playerId": c["playerId"],
        "pose": {"x": -12.0, "z": -13.0, "rotY": 0.5, "moving": False, "activeRoom": "MCC-101"},
        "actions": [{"type": "control", "payload": {"key": "fuelValve", "value": 48}}],
        "chatOut": ["Cutting FV-102 from field check!"],
    })
    assert cs1["simSnapshot"]["worldTimeHours"] == 8.25
    assert len(cs1["players"]) == 2
    assert any("Cutting FV-102" in m["text"] for m in cs1["chat"])

    # 5. Host receives client action & chat
    hs2 = post("/api/coop/sync", {
        "room": code,
        "playerId": h["playerId"],
        "pose": {"x": 8.0, "z": 9.0, "rotY": 1.2, "moving": False, "activeRoom": "CR-101"},
    })
    assert len(hs2["pendingActions"]) == 1
    assert hs2["pendingActions"][0]["type"] == "control"
    assert hs2["pendingActions"][0]["payload"]["value"] == 48

    # The HSE seat can relay a work hold. The field seat cannot impersonate it.
    officer = post("/api/coop/join", {"room": code, "name": "Safety", "roleKey": "hse"})
    post("/api/coop/sync", {
        "room": code,
        "playerId": c["playerId"],
        "pose": {"health": 84, "harness": True, "attached": True,
                 "interaction": {"name": "clip", "progress": 0.4}},
        "actions": [{"type": "heater_work", "payload": False}],
    })
    post("/api/coop/sync", {
        "room": code,
        "playerId": officer["playerId"],
        "pose": {"interaction": {"name": "unknown", "progress": 0.3}},
        "actions": [{"type": "heater_work", "payload": True}],
    })
    safety = post("/api/coop/sync", {"room": code, "playerId": h["playerId"]})
    assert safety["pendingActions"] == [
        {"from": officer["callsign"], "type": "heater_work", "payload": True}
    ]
    field = next(p["pose"] for p in safety["players"] if p["playerId"] == c["playerId"])
    assert field["health"] == 84 and field["harness"] and field["attached"]
    assert field["interaction"] == {"name": "clip", "progress": 0.4}
    officer_pose = next(p["pose"] for p in safety["players"] if p["playerId"] == officer["playerId"])
    assert officer_pose["interaction"] is None

    punch = post("/api/coop/sync", {
        "room": code,
        "playerId": c["playerId"],
        "pose": {"crouched": True, "interaction": {"name": "punch", "progress": 0.48}},
    })
    crouched_pose = next(p["pose"] for p in punch["players"] if p["playerId"] == c["playerId"])
    assert crouched_pose["crouched"] is True
    assert crouched_pose["interaction"] == {"name": "punch", "progress": 0.48}
    post("/api/coop/leave", {"room": code, "playerId": officer["playerId"]})

    # 6. Host leaves -> client promotes to host cleanly
    post("/api/coop/leave", {"room": code, "playerId": h["playerId"]})
    cs2 = post("/api/coop/sync", {
        "room": code,
        "playerId": c["playerId"],
        "pose": {"x": -12.0, "z": -13.0, "rotY": 0.5, "moving": False, "activeRoom": None},
    })
    assert cs2["isHost"] is True
    post("/api/coop/leave", {"room": code, "playerId": c["playerId"]})
    test_rescue()
    print("PASS: Co-op sync, WebRTC signaling, host migration, and clinic rescue")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
