@echo off
cd /d "%~dp0"
where py >nul 2>&1
if %errorlevel%==0 (
    py -3 run_sim.py
) else (
    python run_sim.py
)
if %errorlevel% neq 0 pause
