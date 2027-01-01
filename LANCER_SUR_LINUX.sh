#!/usr/bin/env sh
# Lanceur universel Clé USB & Partage Linux — Antigravity Secours Hors-Ligne
# Compatible Ubuntu, Linux Mint, Debian, Fedora, Arch, Zorin, Raspberry Pi (x86_64 & ARM64)
set -e
DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
cd "$DIR"

echo "======================================================================"
echo "  🐧 ANTIGRAVITY SECOURS HORS-LIGNE — ÉDITION PARTAGÉE LINUX"
echo "  100 % Local, Gratuit et Souverain (http://127.0.0.1:8795)"
echo "======================================================================"

if ! command -v python3 >/dev/null 2>&1; then
    echo "[!] Python 3 est requis. Installez-le via votre gestionnaire de paquets (ex: sudo apt install python3 python3-venv)."
    exit 1
fi

VENV_DIR="$DIR/.venv_linux"
# Sur clé USB FAT32 sans symlinks, créer le venv dans ~/.cache/antigravity-secours-venv
if [ ! -x "$VENV_DIR/bin/python3" ]; then
    echo "[1/3] Préparation de l'environnement Python autonome..."
    if ! python3 -m venv "$VENV_DIR" 2>/dev/null; then
        VENV_DIR="$HOME/.cache/antigravity-secours-venv"
        mkdir -p "$HOME/.cache"
        python3 -m venv "$VENV_DIR"
    fi
    "$VENV_DIR/bin/pip" install --disable-pip-version-check -q -r "$DIR/requirements.txt"
fi

if command -v ollama >/dev/null 2>&1; then
    if ! pgrep -x "ollama" >/dev/null 2>&1; then
        echo "[2/3] Démarrage du moteur local Ollama..."
        ollama serve >/dev/null 2>&1 &
        sleep 2
    fi
else
    echo "[Info] Ollama non détecté. Installez-le en 1 ligne : curl -fsSL https://ollama.com/install.sh | sh"
fi

echo "[3/3] Ouverture d'Antigravity Secours sur http://127.0.0.1:8795 ..."
(sleep 1.5 && (xdg-open "http://127.0.0.1:8795" >/dev/null 2>&1 || true)) &
exec "$VENV_DIR/bin/python3" "$DIR/server.py"
