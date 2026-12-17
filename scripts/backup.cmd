@echo off
rem Save everything into one file in backups\. Run from the project folder: scripts\backup
rem The app is not reachable for about a minute meanwhile.
setlocal
cd /d "%~dp0.."

docker compose run --rm -T backup check <nul || exit /b 1
set "RUNNING="
for /f %%i in ('docker compose ps --status running -q backend') do set "RUNNING=%%i"
docker compose stop backend || exit /b 1
docker compose run --rm -T backup backup <nul
set "RESULT=%errorlevel%"
rem Start the backend again also after an error, but only if it was running before.
if defined RUNNING docker compose start backend
exit /b %RESULT%
