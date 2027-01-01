@echo off
chcp 65001 >nul
title Antigravity Secours Hors-Ligne (Edition Windows)
cd /d "%~dp0"

echo ======================================================================
echo   ANTIGRAVITY SECOURS HORS-LIGNE — EDITION PARTAGEE WINDOWS
echo   100 %% Local, Gratuit et Sans Abonnement (Propulse par Ollama)
echo ======================================================================

where python >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [!] Python 3 n'est pas encore installe sur ce PC.
    echo     Telechargez Python 3 gratuitement sur : https://www.python.org/downloads/
    echo     ^(Cochez bien "Add Python to PATH" lors de l'installation^)
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [1/3] Preparation de l'environnement local autonome ^(.venv^)...
    python -m venv .venv
    ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q -r requirements.txt
)

where ollama >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    tasklist /FI "IMAGENAME eq ollama.exe" 2>NUL | find /I "ollama.exe" >NUL
    if %ERRORLEVEL% NEQ 0 (
        echo [2/3] Demarrage du moteur local Ollama...
        start "" /B ollama serve >nul 2>nul
        timeout /t 2 /nobreak >nul
    )
) else (
    echo [Info] Ollama n'est pas encore detecte. Installez-le gratuitement sur https://ollama.com
)

echo [3/3] Ouverture d'Antigravity Secours sur http://127.0.0.1:8795 ...
start "" http://127.0.0.1:8795
".venv\Scripts\python.exe" server.py
