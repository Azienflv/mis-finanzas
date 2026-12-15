@echo off
title Mis Finanzas
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo No se encontro Node.js. Instalalo desde https://nodejs.org y vuelve a intentarlo.
  pause
  exit /b
)

echo.
echo  ==========================================
echo    Mis Finanzas esta corriendo
echo  ==========================================
echo.
echo  En esta computadora:  http://localhost:5173
echo.
echo  En tu celular (conectado al mismo Wi-Fi), abre una de estas direcciones:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do for /f "tokens=*" %%b in ("%%a") do echo      http://%%b:5173
echo.
echo  Para apagar la app, cierra esta ventana.
echo.

start "" http://localhost:5173
node server.js
pause
