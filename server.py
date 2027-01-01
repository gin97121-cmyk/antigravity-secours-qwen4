# -*- coding: utf-8 -*-
"""
===========================================================================
🛡️ ANTIGRAVITY SECOURS HORS-LIGNE — ÉDITION UNIVERSELLE (Windows • Mac • Linux)
Atelier de programmation IA 100 % local, gratuit et souverain sur http://127.0.0.1:8795
Propulsé localement par Ollama (Qwen 4 35B / Qwen 3.5 / tout modèle Ollama local).
===========================================================================
"""

import ast
import asyncio
import getpass
import json
import os
import platform
import re
import shutil
import socket
import subprocess
import sys
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

IS_WINDOWS = os.name == "nt"
IS_MAC = sys.platform == "darwin"
IS_LINUX = sys.platform.startswith("linux")
OS_LABEL = "Windows" if IS_WINDOWS else ("macOS" if IS_MAC else "Linux")

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
CONVERSATIONS_DIR = BASE_DIR / "conversations"
STATIC_DIR.mkdir(parents=True, exist_ok=True)
CONVERSATIONS_DIR.mkdir(parents=True, exist_ok=True)


def _detect_user_desktop() -> Path:
    home = Path.home()
    candidates = [
        home / "OneDrive" / "Desktop",
        home / "OneDrive" / "Bureau",
        home / "Desktop",
        home / "Bureau",
    ]
    for c in candidates:
        if c.is_dir():
            return c
    return home


PORT = int(os.environ.get("ANTIGRAVITY_SECOURS_PORT", "8795"))
OLLAMA_BASE_URL = os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
DEFAULT_MODEL = os.environ.get("ANTIGRAVITY_DEFAULT_MODEL", "antigravity-secours-qwen4:latest")
FALLBACK_MODEL = os.environ.get("ANTIGRAVITY_FALLBACK_MODEL", "qwen2.5-coder:7b")
DEFAULT_WORKSPACE = str(_detect_user_desktop())
DEFAULT_NUM_CTX = 12288
MAX_READ_BYTES = 2 * 1024 * 1024
MAX_SEARCH_FILE_BYTES = 512 * 1024
CURRENT_USER = getpass.getuser() or "Utilisateur"

IGNORED_DIRS = {
    ".venv",
    "venv",
    "node_modules",
    "__pycache__",
    ".git",
    ".mypy_cache",
    ".pytest_cache",
}

KNOWN_LOCAL_PORTS = [
    {"port": PORT, "label": "Antigravity Secours (Interface Locale)"},
    {"port": 11434, "label": "Ollama (Moteur IA Local)"},
]

EXT_LANG_MAP = {
    ".py": "Python",
    ".js": "JavaScript",
    ".mjs": "JavaScript",
    ".ts": "TypeScript",
    ".html": "HTML",
    ".htm": "HTML",
    ".css": "CSS",
    ".json": "JSON",
    ".ps1": "PowerShell",
    ".sh": "Shell",
    ".command": "Shell macOS",
    ".bat": "Batch",
    ".cmd": "Batch",
    ".md": "Markdown",
    ".txt": "Texte",
    ".yml": "YAML",
    ".yaml": "YAML",
    ".toml": "TOML",
    ".xml": "XML",
    ".sql": "SQL",
}

PRINCIPES_ASSISTANT = f"""Principes fondamentaux d'Antigravity Secours ({OS_LABEL}) :
1. Langue : Communique clairement en français (ou dans la langue demandée par l'utilisateur).
2. Choix unique : Lorsqu'il y a plusieurs approches techniques, recommande TOUJOURS UNE SEULE solution — la meilleure et la plus adaptée — directement actionnable.
3. Autonomie réelle : Agis directement avec tes outils pour créer les fichiers, vérifier l'absence d'erreur et poser un raccourci de lancement sur le Bureau sans demander à l'utilisateur de copier-coller du code.
4. Résumé final clair : Termine chacune de tes réponses par une courte section intitulée exactement :
### 🧒 En résumé (comme à un enfant de 10 ans)
qui résume simplement avec une image concrète du quotidien ce qui vient d'être réalisé."""

OUTILS_AGENT_PROMPT = f"""Mode Agent actif sur {OS_LABEL} (Dossier Bureau : {DEFAULT_WORKSPACE}).

=== MÉTHODE 1 (PRIORITAIRE POUR CRÉER OU ÉCRASER UN FICHIER COMPLET) ===
Écris directement le code brut entre ces balises XML (sans JSON et sans échapper les guillemets) :
<write_file path="{Path(DEFAULT_WORKSPACE) / 'mon_application.py'}">
# -*- coding: utf-8 -*-
...code complet ici...
</write_file>
(Le serveur enregistre immédiatement le fichier et vérifie automatiquement sa syntaxe Python AST.)

=== MÉTHODE 2 (POUR LES AUTRES OUTILS D'ACTION) ===
Écris une balise JSON sur une ligne :
<tool_call>{{"name": "nom_outil", "args": {{...}}}}</tool_call>

Outils disponibles :
1. `creer_raccourci_bureau` : Crée une icône/lanceur cliquable directement sur le Bureau ({'.lnk Windows' if IS_WINDOWS else ('.command macOS' if IS_MAC else '.desktop Linux')}). Args: `{{"nom": "Mon Application", "cible": "{Path(DEFAULT_WORKSPACE) / 'mon_application.py'}", "sans_console": true}}`
2. `list_dir` : Liste le contenu d'un dossier. Args: `{{"path": "{DEFAULT_WORKSPACE}"}}`
3. `read_file` : Lit un fichier existant. Args: `{{"path": "...", "start_line": 1, "end_line": 200}}`
4. `edit_file` : Remplace un extrait exact dans un fichier existant. Args: `{{"path": "...", "target": "ancien texte", "replacement": "nouveau texte"}}`
5. `run_command` : Exécute une commande shell locale ({'PowerShell' if IS_WINDOWS else ('zsh/sh' if IS_MAC else 'bash/sh')}). Args: `{{"command": "...", "cwd": "{DEFAULT_WORKSPACE}"}}`

Standards de qualité :
- Pour une interface Python `tkinter`, utilise `tk.Frame`, `tk.Label`, `tk.Button`, `tk.Entry`, `tk.Text` avec une palette sombre moderne (`#0f172a`, `#1e293b`, `#38bdf8`, `#10b981`) et n'utilise jamais `bg=` sur un widget `ttk.*`.
- Après avoir créé et vérifié les fichiers + le raccourci Bureau, donne une explication claire suivie de `### 🧒 En résumé (comme à un enfant de 10 ans)`."""

app = FastAPI(title="Antigravity Secours Hors-Ligne (Édition Universelle)", version="2.0.0")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


def _detect_language(path: Path) -> str:
    return EXT_LANG_MAP.get(path.suffix.lower(), "Texte")


def _check_port_open(port: int, host: str = "127.0.0.1") -> bool:
    try:
        with socket.create_connection((host, port), timeout=0.25):
            return True
    except OSError:
        return False


def _python_diagnostics(content: str, filename: str = "fichier.py") -> List[Dict[str, Any]]:
    diagnostics: List[Dict[str, Any]] = []
    try:
        tree = ast.parse(content, filename=filename)
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                if isinstance(node.func.value, ast.Name) and node.func.value.id == "ttk":
                    if kw_bg := [kw.arg for kw in node.keywords if kw.arg in ("bg", "fg")]:
                        diagnostics.append(
                            {
                                "severity": "error",
                                "line": getattr(node, "lineno", 1),
                                "col": getattr(node, "col_offset", 1),
                                "message": f"ttk.{node.func.attr} n'accepte pas {kw_bg[0]}= (utilise tk.{node.func.attr})",
                                "file": filename,
                            }
                        )
    except SyntaxError as exc:
        diagnostics.append(
            {
                "severity": "error",
                "line": exc.lineno or 1,
                "col": exc.offset or 1,
                "message": exc.msg or "Erreur de syntaxe Python",
                "file": filename,
            }
        )
    return diagnostics


def _read_text_with_fallback(path: Path) -> str:
    raw = path.read_bytes()
    if len(raw) > MAX_READ_BYTES:
        raise HTTPException(status_code=413, detail="Fichier trop volumineux (> 2 Mo)")
    for enc in ("utf-8", "utf-8-sig", "cp1252", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def _resolve_python_exe() -> str:
    if sys.executable and Path(sys.executable).is_file():
        return sys.executable
    return "python" if IS_WINDOWS else "python3"


def _run_shell_sync(command: str, cwd: Optional[str] = None, timeout: int = 120) -> Dict[str, Any]:
    """Exécute une commande locale sur Windows (PowerShell), macOS (zsh/sh) ou Linux (bash/sh)."""
    work_dir = Path(cwd) if cwd else Path(DEFAULT_WORKSPACE)
    if not work_dir.exists() or not work_dir.is_dir():
        work_dir = Path(DEFAULT_WORKSPACE) if Path(DEFAULT_WORKSPACE).exists() else Path.home()

    marker = f"__AGY_CWD_{uuid.uuid4().hex[:8]}__"
    try:
        if IS_WINDOWS:
            wrapped = (
                "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n"
                "$OutputEncoding = [System.Text.Encoding]::UTF8\n"
                f"{command}\n"
                "$__agy_code = $LASTEXITCODE\n"
                f"Write-Output \"`n{marker}$((Get-Location).Path)\"\n"
                "if ($null -ne $__agy_code) { exit $__agy_code }\n"
            )
            cmd_args = ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", wrapped]
        else:
            shell_bin = shutil.which("bash") or shutil.which("zsh") or "/bin/sh"
            wrapped = f"{command}\n__agy_code=$?\nprintf '\\n{marker}%s\\n' \"$(pwd)\"\nexit $__agy_code\n"
            cmd_args = [shell_bin, "-c", wrapped]

        proc = subprocess.run(
            cmd_args,
            cwd=str(work_dir),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        )
        stdout = proc.stdout or ""
        new_cwd = str(work_dir)
        cleaned_lines: List[str] = []
        for line in stdout.splitlines():
            if line.startswith(marker):
                cand = line[len(marker):].strip()
                if cand and Path(cand).is_dir():
                    new_cwd = cand
            else:
                cleaned_lines.append(line)
        return {
            "ok": proc.returncode == 0,
            "stdout": "\n".join(cleaned_lines).rstrip("\r\n"),
            "stderr": (proc.stderr or "").rstrip("\r\n"),
            "returncode": proc.returncode,
            "cwd": new_cwd,
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "stdout": "", "stderr": f"Délai dépassé ({timeout}s).", "returncode": -1, "cwd": str(work_dir)}
    except Exception as exc:
        return {"ok": False, "stdout": "", "stderr": str(exc), "returncode": -1, "cwd": str(work_dir)}


def _favorite_paths() -> List[Dict[str, str]]:
    home = Path.home()
    favs = [
        {"name": "Bureau", "path": DEFAULT_WORKSPACE},
        {"name": "Dossier Personnel", "path": str(home)},
        {"name": "Dossier Antigravity Secours", "path": str(BASE_DIR)},
    ]
    docs = home / "Documents"
    if docs.is_dir():
        favs.insert(1, {"name": "Documents", "path": str(docs)})
    return [f for f in favs if Path(f["path"]).exists()]


def _pick_best_model(models: List[str]) -> str:
    if not models:
        return DEFAULT_MODEL
    for preferred in (DEFAULT_MODEL, "antigravity-secours-qwen4:latest"):
        for m in models:
            if m == preferred or m.startswith(f"{preferred}:"):
                return m
    for kw in ("qwen4", "qwen3.5", "qwen3", "qwen2.5-coder", "qwen", "deepseek", "llama"):
        for m in models:
            if kw in m.lower():
                return m
    return models[0]


@app.get("/")
async def index():
    return FileResponse(str(STATIC_DIR / "index.html"))


@app.get("/api/status")
async def api_status():
    ollama_ok = False
    models: List[str] = []
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            resp = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
            if resp.status_code == 200:
                ollama_ok = True
                data = resp.json()
                models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
    except Exception:
        ollama_ok = False

    active_model = _pick_best_model(models)
    ports_status = [{"port": p["port"], "label": p["label"], "active": _check_port_open(p["port"])} for p in KNOWN_LOCAL_PORTS]

    return {
        "ok": True,
        "offline": True,
        "os": OS_LABEL,
        "user": CURRENT_USER,
        "ollama_ok": ollama_ok,
        "active_model": active_model,
        "models": models,
        "default_workspace": DEFAULT_WORKSPACE,
        "default_file": "",
        "favorites": _favorite_paths(),
        "ports": ports_status,
    }


def _ollama_safe_options_for_model(model_name: str, temperature: float, requested_ctx: int) -> Dict[str, Any]:
    ml = (model_name or "").lower()
    is_heavy = any(tag in ml for tag in ("35b", "secours-qwen4", "27b", "32b", "70b"))
    opts: Dict[str, Any] = {
        "temperature": round(float(temperature or 0.35), 2),
        "num_ctx": 12288 if is_heavy else min(max(4096, int(requested_ctx or 12288)), 16384),
        "num_predict": 8192,
        "stop": ["<|im_end|>", "<|endoftext|>"],
    }
    # Protection automatique contre la saturation VRAM sur iGPU Windows / APU intégrés pour modèles >= 30B
    if is_heavy and IS_WINDOWS and os.environ.get("ANTIGRAVITY_FORCE_GPU") != "1":
        opts["num_gpu"] = 0
        opts["num_thread"] = min(8, max(4, (os.cpu_count() or 8) - 2))
    return opts


@app.post("/api/warmup")
async def api_warmup(request: Request):
    try:
        body = await request.json()
    except Exception:
        body = {}
    model = str(body.get("model") or DEFAULT_MODEL)
    num_ctx = int(body.get("num_ctx") or DEFAULT_NUM_CTX)
    opts = _ollama_safe_options_for_model(model, 0.35, num_ctx)
    try:
        async with httpx.AsyncClient(timeout=180.0) as client:
            resp = await client.post(
                f"{OLLAMA_BASE_URL}/api/chat",
                json={"model": model, "messages": [], "keep_alive": "30m", "options": opts},
            )
            resp.raise_for_status()
        return {"ok": True, "model": model, "num_ctx": opts["num_ctx"]}
    except Exception as exc:
        return JSONResponse({"ok": False, "model": model, "error": str(exc)}, status_code=500)


@app.get("/api/fs/list")
async def api_fs_list(path: str = Query(default=DEFAULT_WORKSPACE)):
    target = Path(path or DEFAULT_WORKSPACE)
    if not target.exists():
        target = Path(DEFAULT_WORKSPACE) if Path(DEFAULT_WORKSPACE).exists() else Path.home()
    if target.is_file():
        target = target.parent

    dirs: List[Dict[str, Any]] = []
    files: List[Dict[str, Any]] = []
    try:
        for entry in target.iterdir():
            name = entry.name
            if name in IGNORED_DIRS or name.startswith("~$"):
                continue
            try:
                is_dir = entry.is_dir()
                item = {
                    "name": name,
                    "path": str(entry),
                    "is_dir": is_dir,
                    "ext": entry.suffix.lower() if not is_dir else "",
                    "lang": _detect_language(entry) if not is_dir else "Dossier",
                    "size": entry.stat().st_size if not is_dir else 0,
                }
                (dirs if is_dir else files).append(item)
            except OSError:
                continue
    except PermissionError:
        raise HTTPException(status_code=403, detail="Accès refusé à ce dossier")

    dirs.sort(key=lambda x: x["name"].lower())
    files.sort(key=lambda x: x["name"].lower())
    return {
        "ok": True,
        "path": str(target),
        "parent": str(target.parent) if target.parent != target else "",
        "entries": dirs + files,
        "favorites": _favorite_paths(),
    }


@app.get("/api/fs/read")
async def api_fs_read(path: str = Query(...)):
    target = Path(path)
    if not target.is_file():
        raise HTTPException(status_code=404, detail=f"Fichier introuvable : {path}")
    content = _read_text_with_fallback(target)
    return {
        "ok": True,
        "path": str(target),
        "name": target.name,
        "language": _detect_language(target),
        "lines": content.count("\n") + 1,
        "content": content,
        "diagnostics": _python_diagnostics(content, target.name) if target.suffix.lower() == ".py" else [],
    }


@app.post("/api/fs/write")
async def api_fs_write(request: Request):
    body = await request.json()
    path_str = str(body.get("path") or "").strip()
    content = body.get("content")
    if not path_str or content is None:
        raise HTTPException(status_code=400, detail="Paramètres path et content requis")
    target = Path(path_str)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(str(content), encoding="utf-8")
    return {
        "ok": True,
        "path": str(target),
        "name": target.name,
        "language": _detect_language(target),
        "lines": str(content).count("\n") + 1,
        "diagnostics": _python_diagnostics(str(content), target.name) if target.suffix.lower() == ".py" else [],
    }


@app.post("/api/fs/create")
async def api_fs_create(request: Request):
    body = await request.json()
    path_str = str(body.get("path") or "").strip()
    kind = str(body.get("kind") or "file").lower()
    if not path_str:
        raise HTTPException(status_code=400, detail="Chemin requis")
    target = Path(path_str)
    if target.exists():
        raise HTTPException(status_code=409, detail="Cet élément existe déjà")
    if kind == "dir":
        target.mkdir(parents=True, exist_ok=True)
    else:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text("", encoding="utf-8")
    return {"ok": True, "path": str(target), "kind": kind}


@app.post("/api/fs/search")
async def api_fs_search(request: Request):
    body = await request.json()
    root = Path(str(body.get("root") or DEFAULT_WORKSPACE))
    query = str(body.get("query") or "").strip()
    if not query or not root.is_dir():
        return {"ok": True, "results": []}
    q_lower = query.lower()

    def _search_sync() -> List[Dict[str, Any]]:
        matches: List[Dict[str, Any]] = []
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d not in IGNORED_DIRS]
            for fname in filenames:
                fpath = Path(dirpath) / fname
                try:
                    if fpath.stat().st_size > MAX_SEARCH_FILE_BYTES:
                        continue
                    text = fpath.read_text(encoding="utf-8", errors="ignore")
                except OSError:
                    continue
                for idx, line in enumerate(text.splitlines(), start=1):
                    if q_lower in line.lower():
                        matches.append({"path": str(fpath), "name": fname, "line": idx, "preview": line.strip()[:160]})
                        if len(matches) >= 100:
                            return matches
        return matches

    return {"ok": True, "results": await asyncio.to_thread(_search_sync)}


@app.post("/api/lint")
async def api_lint(request: Request):
    body = await request.json()
    content = str(body.get("content") or "")
    filename = str(body.get("filename") or "fichier.py")
    return {"ok": True, "diagnostics": _python_diagnostics(content, filename) if filename.lower().endswith(".py") else []}


@app.post("/api/terminal/exec")
async def api_terminal_exec(request: Request):
    body = await request.json()
    command = str(body.get("command") or "").strip()
    cwd = str(body.get("cwd") or DEFAULT_WORKSPACE)
    if not command:
        return {"ok": True, "stdout": "", "stderr": "", "returncode": 0, "cwd": cwd}
    return await asyncio.to_thread(_run_shell_sync, command, cwd, 120)


@app.post("/api/terminal/run_file")
async def api_terminal_run_file(request: Request):
    body = await request.json()
    target = Path(str(body.get("path") or "").strip())
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Fichier introuvable")
    ext = target.suffix.lower()
    py_exe = _resolve_python_exe()
    if ext == ".py":
        cmd = f'& "{py_exe}" "{target}"' if IS_WINDOWS else f'"{py_exe}" "{target}"'
    elif ext in (".sh", ".command"):
        cmd = f'sh "{target}"'
    elif ext == ".ps1" and IS_WINDOWS:
        cmd = f'& "{target}"'
    elif ext in (".bat", ".cmd") and IS_WINDOWS:
        cmd = f'cmd /c "`"{target}`""'
    else:
        raise HTTPException(status_code=400, detail=f"Extension non exécutable directement : {ext}")
    res = await asyncio.to_thread(_run_shell_sync, cmd, str(target.parent), 120)
    res["command"] = cmd
    return res


@app.get("/api/conversations")
async def api_list_conversations():
    items: List[Dict[str, Any]] = []
    for f in CONVERSATIONS_DIR.glob("*.json"):
        try:
            data = json.loads(f.read_text(encoding="utf-8"))
            items.append(
                {
                    "id": data.get("id", f.stem),
                    "title": data.get("title", "Nouvelle conversation"),
                    "updated_at": data.get("updated_at", f.stat().st_mtime),
                    "message_count": len(data.get("messages", [])),
                }
            )
        except Exception:
            continue
    items.sort(key=lambda x: x["updated_at"], reverse=True)
    return {"ok": True, "conversations": items}


@app.get("/api/conversations/{conv_id}")
async def api_get_conversation(conv_id: str):
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", conv_id)
    fpath = CONVERSATIONS_DIR / f"{safe_id}.json"
    if not fpath.is_file():
        raise HTTPException(status_code=404, detail="Conversation introuvable")
    return {"ok": True, "conversation": json.loads(fpath.read_text(encoding="utf-8"))}


@app.post("/api/conversations/{conv_id}")
async def api_save_conversation(conv_id: str, request: Request):
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", conv_id)
    body = await request.json()
    payload = {
        "id": safe_id,
        "title": str(body.get("title") or "Conversation Qwen 4")[:120],
        "updated_at": time.time(),
        "messages": body.get("messages") or [],
    }
    (CONVERSATIONS_DIR / f"{safe_id}.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": True, "id": safe_id}


@app.delete("/api/conversations/{conv_id}")
async def api_delete_conversation(conv_id: str):
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", conv_id)
    fpath = CONVERSATIONS_DIR / f"{safe_id}.json"
    if fpath.is_file():
        fpath.unlink()
    return {"ok": True}


def _create_cross_platform_desktop_shortcut(nom: str, cible_p: Path, sans_console: bool = True) -> Dict[str, Any]:
    desk_p = _detect_user_desktop()
    clean_name = re.sub(r'[<>:"/\\|?*]+', "", nom).strip() or "Application"
    py_exe = Path(_resolve_python_exe())

    if IS_WINDOWS:
        lnk_path = desk_p / (clean_name if clean_name.lower().endswith(".lnk") else f"{clean_name}.lnk")
        pyw = py_exe.with_name("pythonw.exe")
        if cible_p.suffix.lower() == ".py":
            target_exe = str(pyw if (sans_console and pyw.is_file()) else py_exe)
            target_args = f'"{cible_p}"'
        else:
            target_exe = str(cible_p)
            target_args = ""
        ps_lnk = (
            "$sh = New-Object -ComObject WScript.Shell; "
            f"$s = $sh.CreateShortcut('{str(lnk_path).replace(chr(39), chr(39)*2)}'); "
            f"$s.TargetPath = '{target_exe.replace(chr(39), chr(39)*2)}'; "
            f"$s.Arguments = '{target_args.replace(chr(39), chr(39)*2)}'; "
            f"$s.WorkingDirectory = '{str(cible_p.parent).replace(chr(39), chr(39)*2)}'; "
            "$s.Save()"
        )
        r = _run_shell_sync(ps_lnk, str(desk_p), 20)
        if r["ok"] and lnk_path.is_file():
            return {"ok": True, "summary": f"Raccourci Bureau créé : {lnk_path.name}", "output": f"Raccourci créé : {lnk_path}"}
        return {"ok": False, "summary": "Échec raccourci Windows", "output": r["stderr"] or r["stdout"]}

    if IS_MAC:
        cmd_path = desk_p / f"{clean_name}.command"
        runner = f'"{py_exe}" "{cible_p}"' if cible_p.suffix.lower() == ".py" else f'"{cible_p}"'
        script = f"#!/bin/sh\ncd \"{cible_p.parent}\"\n{runner} &\nexit 0\n"
        cmd_path.write_bytes(script.encode("utf-8"))
        os.chmod(cmd_path, 0o755)
        return {"ok": True, "summary": f"Lanceur Mac créé sur le Bureau : {cmd_path.name}", "output": f"Lanceur macOS créé : {cmd_path}"}

    # Linux (.desktop Freedesktop)
    dt_path = desk_p / f"{re.sub(r'[^a-zA-Z0-9_-]+', '_', clean_name)}.desktop"
    exec_cmd = f'"{py_exe}" "{cible_p}"' if cible_p.suffix.lower() == ".py" else f'"{cible_p}"'
    desktop_txt = (
        "[Desktop Entry]\n"
        "Version=1.0\n"
        "Type=Application\n"
        f"Name={clean_name}\n"
        f"Path={cible_p.parent}\n"
        f"Exec={exec_cmd}\n"
        "Icon=utilities-terminal\n"
        f"Terminal={'false' if sans_console else 'true'}\n"
        "Categories=Utility;\n"
    )
    dt_path.write_bytes(desktop_txt.encode("utf-8"))
    os.chmod(dt_path, 0o755)
    return {"ok": True, "summary": f"Raccourci Linux créé sur le Bureau : {dt_path.name}", "output": f"Raccourci Linux créé : {dt_path}"}


def _execute_agent_tool(name: str, args: Dict[str, Any], default_cwd: str) -> Dict[str, Any]:
    try:
        raw_path = args.get("path") or args.get("file_path") or args.get("Path") or args.get("chemin") or ""
        if name == "list_dir":
            p = Path(str(raw_path or default_cwd))
            if not p.is_dir():
                return {"ok": False, "summary": f"Dossier introuvable : {p}", "output": f"Erreur : dossier inexistant ({p})."}
            entries = sorted([e for e in p.iterdir() if e.name not in IGNORED_DIRS], key=lambda e: (not e.is_dir(), e.name.lower()))
            lines = [f"[{'DIR' if e.is_dir() else 'FILE'}] {e.name}" for e in entries[:120]]
            return {"ok": True, "summary": f"{len(entries)} élément(s) dans {p.name}", "output": "\n".join(lines) or "(dossier vide)"}

        if name == "read_file":
            p = Path(str(raw_path))
            if not p.is_file():
                return {"ok": False, "summary": f"Fichier introuvable : {p}", "output": f"Erreur : fichier inexistant ({p})."}
            all_lines = _read_text_with_fallback(p).splitlines()
            start = max(1, int(args.get("start_line") or 1))
            end = min(len(all_lines), int(args.get("end_line") or (start + 199)))
            return {
                "ok": True,
                "summary": f"Lu {p.name} (L{start}-L{end} / {len(all_lines)})",
                "output": "\n".join(f"{i}: {all_lines[i - 1]}" for i in range(start, end + 1)),
            }

        if name == "write_file":
            p = Path(str(raw_path))
            if not p.is_absolute():
                p = Path(default_cwd) / p
            content = str(args.get("content") if args.get("content") is not None else (args.get("Content") or ""))
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(content, encoding="utf-8")
            n_lines = content.count("\n") + 1
            if p.suffix.lower() == ".py":
                errs = [d for d in _python_diagnostics(content, p.name) if d.get("severity") == "error"]
                if errs:
                    err_txt = "\n".join(f"- Ligne {d['line']} : {d['message']}" for d in errs[:6])
                    return {
                        "ok": False,
                        "summary": f"Écrit {p.name} ({n_lines} lignes) — ⚠️ Erreur Python à corriger",
                        "output": f"Le fichier {p} contient une erreur Python :\n{err_txt}\nCorrige-le immédiatement avec <write_file path=\"{p}\">...</write_file>.",
                        "changed_path": str(p),
                    }
                return {
                    "ok": True,
                    "summary": f"Écrit {p.name} ({n_lines} lignes • Syntaxe Python 100 % valide ✅)",
                    "output": f"Fichier Python enregistré et vérifié sans erreur AST : {p} ({n_lines} lignes).",
                    "changed_path": str(p),
                }
            return {"ok": True, "summary": f"Écrit {p.name} ({n_lines} lignes)", "output": f"Fichier enregistré : {p}", "changed_path": str(p)}

        if name == "edit_file":
            p = Path(str(raw_path))
            if not p.is_file():
                return {"ok": False, "summary": f"Fichier introuvable : {p}", "output": f"Erreur : {p} n'existe pas."}
            target = str(args.get("target") or "")
            replacement = str(args.get("replacement") if args.get("replacement") is not None else "")
            current = _read_text_with_fallback(p)
            if not target or target not in current:
                return {"ok": False, "summary": f"Cible introuvable dans {p.name}", "output": "Erreur : texte 'target' introuvable."}
            p.write_text(current.replace(target, replacement, 1), encoding="utf-8")
            return {"ok": True, "summary": f"Modifié {p.name}", "output": f"Modification enregistrée dans {p}.", "changed_path": str(p)}

        if name == "creer_raccourci_bureau":
            nom = str(args.get("nom") or args.get("name") or "Application").strip()
            cible = str(args.get("cible") or args.get("target") or raw_path or "").strip()
            if not cible:
                return {"ok": False, "summary": "Cible manquante", "output": "Précise l'argument 'cible'."}
            return _create_cross_platform_desktop_shortcut(nom, Path(cible), bool(args.get("sans_console", True)))

        if name == "run_command":
            cmd = str(args.get("command") or args.get("cmd") or "").strip()
            cwd = str(args.get("cwd") or default_cwd)
            if not cmd:
                return {"ok": False, "summary": "Commande vide", "output": "Passe l'argument 'command'."}
            res = _run_shell_sync(cmd, cwd, 60)
            out = (res["stdout"] + ("\n[STDERR]\n" + res["stderr"] if res["stderr"] else "")).strip()[:6000]
            return {"ok": res["ok"], "summary": f"Shell (code {res['returncode']})", "output": out or f"(code {res['returncode']})"}

        return {"ok": False, "summary": f"Outil inconnu : {name}", "output": f"Outil inconnu : {name}"}
    except Exception as exc:
        return {"ok": False, "summary": f"Erreur {name}", "output": f"Erreur : {exc}"}


def _partial_tag_prefix_len(text: str, tags: List[str]) -> int:
    idx = text.rfind("<")
    if idx == -1:
        return 0
    tail = text[idx:]
    for tag in tags:
        if tag.startswith(tail):
            return len(tail)
    return 0


def _strip_code_fences(raw_code: str) -> str:
    txt = raw_code.strip("\r\n")
    m = re.match(r"^```[a-zA-Z0-9_+-]*\r?\n([\s\S]*?)\r?\n```\s*$", txt)
    return m.group(1) if m else txt


def _parse_tool_call_lenient(raw_str: str) -> Optional[Dict[str, Any]]:
    cleaned = _strip_code_fences(raw_str.strip()).strip()
    m_fn = re.search(r"<function\s*=\s*([a-zA-Z0-9_.-]+)\s*>([\s\S]*?)(?:</function>|$)", cleaned)
    if m_fn:
        fn_name = m_fn.group(1).strip()
        params: Dict[str, Any] = {}
        for pm in re.finditer(r"<parameter\s*=\s*([a-zA-Z0-9_.-]+)\s*>([\s\S]*?)</parameter>", m_fn.group(2)):
            k = pm.group(1).strip()
            v_raw = pm.group(2).strip("\r\n")
            params[k] = _strip_code_fences(v_raw) if k in ("content", "replacement", "target") else v_raw.strip()
        return {"name": fn_name, "args": params}

    for candidate in (cleaned, re.sub(r",\s*([}\]])", r"\1", cleaned)):
        try:
            obj = json.loads(candidate)
            if isinstance(obj, dict) and obj.get("name"):
                raw_args = obj.get("args") if obj.get("args") is not None else obj.get("arguments")
                return {"name": str(obj["name"]).strip(), "args": raw_args if isinstance(raw_args, dict) else {}}
        except Exception:
            pass
    return None


def _build_active_file_context(active_file: Optional[Dict[str, Any]], user_prompt: str = "") -> str:
    if not active_file or not active_file.get("path"):
        return ""
    fpath = str(active_file.get("path") or "")
    fname = Path(fpath).name
    content = str(active_file.get("content") or "")
    if fname.lower().startswith("nouveau_") or "Bonjour depuis Antigravity Secours" in content:
        return ""
    pl = (user_prompt or "").lower()
    if fname.lower() not in pl and not any(k in pl for k in ("ce fichier", "fichier ouvert", "corrige", "explique", "ligne ")):
        return f"\n(Note : `{fpath}` est ouvert en arrière-plan ; ignore-le sauf si la demande porte dessus.)\n"
    lines = content.splitlines()
    cursor_line = int(active_file.get("cursor_line") or 1)
    start = max(1, cursor_line - 60)
    end = min(len(lines), cursor_line + 100)
    excerpt = "\n".join(f"{i}: {lines[i - 1]}" for i in range(start, end + 1))
    return f"\nFichier actif : {fpath} (L{start}-L{end}/{len(lines)}) :\n```\n{excerpt}\n```\n"


@app.post("/api/agent/chat")
async def api_agent_chat(request: Request):
    body = await request.json()
    model = str(body.get("model") or DEFAULT_MODEL)
    mode = str(body.get("mode") or "agent").lower()
    messages = body.get("messages") or []
    workspace = str(body.get("workspace") or DEFAULT_WORKSPACE)
    active_file = body.get("active_file")
    include_file = bool(body.get("include_file", True))
    temperature = float(body.get("temperature", 0.35))
    num_ctx = int(body.get("num_ctx", DEFAULT_NUM_CTX))

    latest_user_text = next((str(m.get("content")) for m in reversed(messages) if m.get("role") == "user" and m.get("content")), "")

    sys_parts = [
        f"Tu es Antigravity Secours Hors-Ligne, l'assistant IDE 100 % local et open-source fonctionnant sur {OS_LABEL} via Ollama.",
        PRINCIPES_ASSISTANT,
        f"Dossier de travail actuel : {workspace}",
    ]
    if include_file and active_file:
        act_ctx = _build_active_file_context(active_file, latest_user_text)
        if act_ctx:
            sys_parts.append(act_ctx)
    if mode == "agent":
        sys_parts.append(OUTILS_AGENT_PROMPT)

    ollama_messages: List[Dict[str, str]] = [{"role": "system", "content": "\n\n".join(sys_parts)}]
    for m in messages[-12:]:
        if m.get("role") in ("user", "assistant") and m.get("content"):
            ollama_messages.append({"role": m["role"], "content": str(m["content"])})

    async def event_stream():
        max_iters = 12 if mode == "agent" else 1
        eff_model = model
        try:
            async with httpx.AsyncClient(timeout=420.0) as client:
                _iter = 0
                while _iter < max_iters:
                    _iter += 1
                    payload = {
                        "model": eff_model,
                        "messages": ollama_messages,
                        "stream": True,
                        "think": False,
                        "keep_alive": "25m",
                        "options": _ollama_safe_options_for_model(eff_model, temperature, num_ctx),
                    }
                    full_turn_raw = ""
                    buf = ""
                    in_think = False
                    in_tool = False
                    in_write_file = False
                    tool_buf = ""
                    write_file_path = ""
                    write_file_buf = ""
                    write_progress_ts = time.time()
                    emitted_tool_call: Optional[str] = None
                    emitted_write_file: Optional[Dict[str, str]] = None

                    async with client.stream("POST", f"{OLLAMA_BASE_URL}/api/chat", json=payload) as resp:
                        if resp.status_code >= 400:
                            err_txt = (await resp.aread()).decode("utf-8", errors="ignore")
                            yield json.dumps({"type": "error", "error": f"Ollama HTTP {resp.status_code} : {err_txt}"}) + "\n"
                            return

                        async for line in resp.aiter_lines():
                            if await request.is_disconnected():
                                return
                            if not line.strip():
                                continue
                            data = json.loads(line)
                            if data.get("error"):
                                yield json.dumps({"type": "error", "error": str(data["error"])}) + "\n"
                                return
                            chunk = (data.get("message") or {}).get("content") or ""
                            done = bool(data.get("done", False))
                            if chunk:
                                full_turn_raw += chunk
                                buf += chunk
                                while buf:
                                    if in_think:
                                        end_idx = buf.find("</think>")
                                        if end_idx != -1:
                                            buf = buf[end_idx + len("</think>"):]
                                            in_think = False
                                        else:
                                            keep = _partial_tag_prefix_len(buf, ["</think>"])
                                            buf = buf[len(buf) - keep:] if keep else ""
                                            break
                                    elif in_write_file:
                                        end_idx = buf.find("</write_file>")
                                        if end_idx != -1:
                                            write_file_buf += buf[:end_idx]
                                            buf = buf[end_idx + len("</write_file>"):]
                                            in_write_file = False
                                            emitted_write_file = {"path": write_file_path, "content": _strip_code_fences(write_file_buf)}
                                            write_file_buf = ""
                                            break
                                        else:
                                            keep = _partial_tag_prefix_len(buf, ["</write_file>"])
                                            safe_len = len(buf) - keep
                                            if safe_len > 0:
                                                write_file_buf += buf[:safe_len]
                                                buf = buf[safe_len:]
                                            if time.time() - write_progress_ts >= 1.1:
                                                write_progress_ts = time.time()
                                                lines_cnt = write_file_buf.count("\n") + 1
                                                yield json.dumps({"type": "tool_progress", "name": "write_file", "summary": f"écriture en direct ({lines_cnt} lignes)…"}) + "\n"
                                            break
                                    elif in_tool:
                                        end_idx = buf.find("</tool_call>")
                                        if end_idx != -1:
                                            tool_buf += buf[:end_idx]
                                            buf = buf[end_idx + len("</tool_call>"):]
                                            in_tool = False
                                            emitted_tool_call = tool_buf.strip()
                                            tool_buf = ""
                                            break
                                        else:
                                            keep = _partial_tag_prefix_len(buf, ["</tool_call>"])
                                            safe_len = len(buf) - keep
                                            if safe_len > 0:
                                                tool_buf += buf[:safe_len]
                                                buf = buf[safe_len:]
                                            break
                                    else:
                                        idx_think = buf.find("<think>")
                                        idx_tool = buf.find("<tool_call>")
                                        idx_wf = buf.find("<write_file")
                                        candidates = [i for i in (idx_think, idx_tool, idx_wf) if i != -1]
                                        if candidates:
                                            first = min(candidates)
                                            if first > 0:
                                                yield json.dumps({"type": "token", "text": buf[:first]}) + "\n"
                                                buf = buf[first:]
                                            if first == idx_think:
                                                buf = buf[len("<think>"):]
                                                in_think = True
                                            elif first == idx_tool:
                                                buf = buf[len("<tool_call>"):]
                                                in_tool = True
                                                tool_buf = ""
                                            else:
                                                gt_idx = buf.find(">")
                                                if gt_idx == -1:
                                                    break
                                                open_tag = buf[:gt_idx + 1]
                                                buf = buf[gt_idx + 1:].lstrip("\r\n")
                                                m_p = re.search(r'path\s*=\s*["\']([^"\']+)["\']', open_tag)
                                                write_file_path = m_p.group(1).strip() if m_p else str(Path(workspace) / "application.py")
                                                in_write_file = True
                                                write_file_buf = ""
                                                write_progress_ts = time.time()
                                                yield json.dumps({"type": "tool_start", "name": "write_file", "args": {"path": write_file_path}}) + "\n"
                                        else:
                                            keep = _partial_tag_prefix_len(buf, ["<think>", "<tool_call>", "<write_file"])
                                            emit_len = len(buf) - keep
                                            if emit_len > 0:
                                                yield json.dumps({"type": "token", "text": buf[:emit_len]}) + "\n"
                                                buf = buf[emit_len:]
                                            break
                            if emitted_write_file is not None or emitted_tool_call is not None:
                                break
                            if done:
                                if buf and not in_think and not in_tool and not in_write_file:
                                    yield json.dumps({"type": "token", "text": buf}) + "\n"
                                    buf = ""
                                break

                    if emitted_write_file is not None and mode == "agent":
                        wf_path, wf_content = emitted_write_file["path"], emitted_write_file["content"]
                        tool_res = await asyncio.to_thread(_execute_agent_tool, "write_file", {"path": wf_path, "content": wf_content}, workspace)
                        yield json.dumps({"type": "tool_result", "name": "write_file", "ok": tool_res["ok"], "summary": tool_res["summary"], "output": tool_res.get("output", "")[:900]}) + "\n"
                        if tool_res.get("changed_path"):
                            yield json.dumps({"type": "file_changed", "path": tool_res["changed_path"]}) + "\n"
                        repl_tag = f'<write_file path="{wf_path}">[# Fichier écrit et validé]</write_file>'
                        compact_hist = re.sub(r"<write_file[^>]*>[\s\S]*?</write_file>", lambda _m: repl_tag, full_turn_raw) if tool_res["ok"] else full_turn_raw
                        ollama_messages.append({"role": "assistant", "content": compact_hist})
                        ollama_messages.append({"role": "user", "content": f"Résultat de `write_file` :\n{tool_res['output']}"})
                        continue

                    if emitted_tool_call is not None and mode == "agent":
                        tool_req = _parse_tool_call_lenient(emitted_tool_call)
                        if not tool_req:
                            yield json.dumps({"type": "tool_result", "name": "parse_error", "ok": False, "summary": "Outil mal formé", "output": "Utilise <write_file path=\"...\">...</write_file> pour écrire un fichier."}) + "\n"
                            ollama_messages.append({"role": "user", "content": "Format d'outil invalide : utilise <write_file path=\"...\">...</write_file> pour créer un fichier."})
                            continue
                        t_name, t_args = str(tool_req.get("name") or ""), tool_req.get("args") or {}
                        yield json.dumps({"type": "tool_start", "name": t_name, "args": t_args}) + "\n"
                        tool_res = await asyncio.to_thread(_execute_agent_tool, t_name, t_args, workspace)
                        yield json.dumps({"type": "tool_result", "name": t_name, "ok": tool_res["ok"], "summary": tool_res["summary"], "output": tool_res.get("output", "")[:900]}) + "\n"
                        if tool_res.get("changed_path"):
                            yield json.dumps({"type": "file_changed", "path": tool_res["changed_path"]}) + "\n"
                        ollama_messages.append({"role": "assistant", "content": full_turn_raw})
                        ollama_messages.append({"role": "user", "content": f"Résultat de `{t_name}` :\n{tool_res['output']}\nPoursuis ou conclus avec le résumé enfant de 10 ans."})
                        continue
                    break
            yield json.dumps({"type": "done"}) + "\n"
        except Exception as exc:
            yield json.dumps({"type": "error", "error": str(exc)}) + "\n"

    return StreamingResponse(event_stream(), media_type="application/x-ndjson")


if __name__ == "__main__":
    import uvicorn

    print("=" * 72)
    print(f"🛡️  ANTIGRAVITY SECOURS HORS-LIGNE ({OS_LABEL}) -> http://127.0.0.1:{PORT}")
    print("=" * 72)
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
