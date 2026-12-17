@echo off
rem Replace everything in the app with a backup. Run from the project folder:
rem   scripts\restore                            shows the backups
rem   scripts\restore backup-2026-....tar.gz
setlocal
cd /d "%~dp0.."

if "%~1"=="" (
    docker compose run --rm -T backup list <nul
    exit /b 0
)
set "NAME=%~nx1"
docker compose run --rm -T backup inspect "%NAME%" <nul || exit /b 1
docker compose run --rm -T backup check <nul || exit /b 1
echo.
echo Everything now in the app will be replaced. A copy of it is saved first.
set "REPLY="
set /p REPLY="Type "restore" to go on: "
if not "%REPLY%"=="restore" (
    echo Nothing was changed.
    exit /b 1
)
set "RUNNING="
for /f %%i in ('docker compose ps --status running -q backend') do set "RUNNING=%%i"
docker compose stop backend || exit /b 1
docker compose run --rm -T backup safety <nul && docker compose run --rm -T backup restore "%NAME%" <nul
set "RESULT=%errorlevel%"
if defined RUNNING docker compose start backend
exit /b %RESULT%
