@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Installa-TotoBar.ps1"
if errorlevel 1 (
  echo.
  echo Installazione non completata. Leggi il messaggio qui sopra.
  pause
  exit /b 1
)
echo.
echo Installazione completata. Avvia Toto Bar dall icona sul Desktop o dal menu Start.
pause
