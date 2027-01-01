/* Antigravity IDE — Secours Hors-Ligne (Qwen 4) — Client 100 % local */
(function () {
  "use strict";

  const state = {
    workspace: "",
    cwd: "",
    tabs: [],
    activeTabId: null,
    activeSidebarPanel: null,
    fsCurrentPath: "",
    fsEntries: [],
    favorites: [],
    diagnostics: [],
    terminalHistory: [],
    terminalHistIdx: -1,
    convId: "conv_" + Date.now(),
    convTitle: "Secours Hors-Ligne Qwen 4",
    messages: [],
    includeActiveFile: true,
    attachedFiles: [],
    models: ["antigravity-secours-qwen4:latest", "huihui_ai/qwen3.5-abliterated:2b"],
    activeModel: "antigravity-secours-qwen4:latest",
    ollamaOk: false,
    abortController: null,
    isStreaming: false,
    temperature: 0.35,
    numCtx: 12288,
  };

  const $ = (id) => document.getElementById(id);

  const el = {
    windowTitle: $("window-title"),
    sidebar: $("sidebar"),
    sidebarTitle: $("sidebar-title"),
    sidebarBody: $("sidebar-body"),
    editorTabs: $("editor-tabs"),
    breadcrumbs: $("breadcrumbs"),
    gutter: $("editor-gutter"),
    codeHighlight: $("code-highlight"),
    codeTextarea: $("code-textarea"),
    minimapWrap: $("minimap-wrap"),
    minimapCanvas: $("minimap-canvas"),
    minimapViewport: $("minimap-viewport"),
    findBar: $("find-bar"),
    findInput: $("find-input"),
    replaceInput: $("replace-input"),
    findCount: $("find-count"),
    bottomPanel: $("bottom-panel"),
    terminalMain: $("terminal-main"),
    terminalOutput: $("terminal-output"),
    terminalPrompt: $("terminal-prompt"),
    terminalInput: $("terminal-input"),
    problemsBadge: $("problems-badge"),
    problemsList: $("problems-list"),
    outputLog: $("output-log"),
    debugLog: $("debug-log"),
    portsList: $("ports-list"),
    agentPanel: $("agent-panel"),
    agentConvTitle: $("agent-conv-title"),
    agentMessages: $("agent-messages"),
    agentTaskBanner: $("agent-task-banner"),
    agentTaskText: $("agent-task-text"),
    agentInput: $("agent-input"),
    agentModeModel: $("agent-mode-model"),
    contextChips: $("context-chips"),
    slashPopup: $("slash-popup"),
    btnSendAgent: $("btn-send-agent"),
    btnStopAgent: $("btn-stop-agent"),
    statusWorkspace: $("status-workspace"),
    statusProblems: $("status-problems"),
    statusCursor: $("status-cursor"),
    statusLang: $("status-lang"),
    statusOllama: $("status-ollama"),
    modalBackdrop: $("modal-backdrop"),
    modalTitle: $("modal-title"),
    modalBody: $("modal-body"),
    modalFooter: $("modal-footer"),
  };

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function apiFetch(url, options) {
    const resp = await fetch(url, options);
    if (!resp.ok) {
      let msg = "HTTP " + resp.status;
      try {
        const j = await resp.json();
        if (j.detail) msg = j.detail;
      } catch (_) {}
      throw new Error(msg);
    }
    return resp.json();
  }

  /* ==================== COLORATION SYNTAXIQUE LIGHT+ ==================== */
  const PY_BLUE = new Set([
    "def", "class", "import", "from", "as", "global", "nonlocal", "lambda",
    "None", "True", "False", "async", "await", "and", "or", "not", "is", "in",
  ]);
  const PY_PURPLE = new Set([
    "if", "elif", "else", "for", "while", "break", "continue", "return",
    "yield", "try", "except", "finally", "raise", "with", "pass", "assert", "del",
  ]);
  const PY_TYPES = new Set([
    "str", "int", "float", "bool", "list", "dict", "tuple", "set", "Any",
    "Optional", "Callable", "Path", "Exception", "print", "len", "range",
    "enumerate", "isinstance", "getattr", "round", "min", "max", "sum", "open",
  ]);
  const JS_BLUE = new Set([
    "function", "const", "let", "var", "class", "true", "false", "null",
    "undefined", "new", "this", "typeof", "async", "await",
  ]);
  const JS_PURPLE = new Set([
    "if", "else", "for", "while", "return", "try", "catch", "finally",
    "throw", "switch", "case", "break", "continue", "import", "export", "from",
  ]);

  function highlightLine(line, lang) {
    if (!line) return "";
    if (lang === "JSON") {
      return escapeHtml(line)
        .replace(/(&quot;[^&]*?&quot;)(\s*:)/g, '<span class="tok-type">$1</span>$2')
        .replace(/:\s*(&quot;[^&]*?&quot;)/g, ': <span class="tok-str">$1</span>')
        .replace(/\b(true|false|null)\b/g, '<span class="tok-kw-blue">$1</span>')
        .replace(/\b(-?\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
    }

    const isPy = lang === "Python" || lang === "PowerShell" || lang === "YAML";
    const commentChar = isPy ? "#" : "//";
    let out = "";
    let i = 0;
    const n = line.length;

    while (i < n) {
      const ch = line[i];

      if (line.startsWith(commentChar, i)) {
        out += '<span class="tok-com">' + escapeHtml(line.slice(i)) + "</span>";
        break;
      }

      if (ch === '"' || ch === "'" || ch === "`") {
        const quote = ch;
        let j = i + 1;
        while (j < n) {
          if (line[j] === "\\" && j + 1 < n) {
            j += 2;
            continue;
          }
          if (line[j] === quote) {
            j++;
            break;
          }
          j++;
        }
        out += '<span class="tok-str">' + escapeHtml(line.slice(i, j)) + "</span>";
        i = j;
        continue;
      }

      if (/[0-9]/.test(ch) && (i === 0 || !/[a-zA-Z0-9_]/.test(line[i - 1]))) {
        let j = i + 1;
        while (j < n && /[0-9._xXa-fA-F]/.test(line[j])) j++;
        out += '<span class="tok-num">' + escapeHtml(line.slice(i, j)) + "</span>";
        i = j;
        continue;
      }

      if (/[a-zA-Z_À-ÿ]/.test(ch)) {
        let j = i + 1;
        while (j < n && /[a-zA-Z0-9_À-ÿ]/.test(line[j])) j++;
        const word = line.slice(i, j);
        const blueSet = isPy ? PY_BLUE : JS_BLUE;
        const purpleSet = isPy ? PY_PURPLE : JS_PURPLE;

        if (blueSet.has(word)) {
          out += '<span class="tok-kw-blue">' + escapeHtml(word) + "</span>";
        } else if (purpleSet.has(word)) {
          out += '<span class="tok-kw-purple">' + escapeHtml(word) + "</span>";
        } else if (PY_TYPES.has(word)) {
          out += '<span class="tok-type">' + escapeHtml(word) + "</span>";
        } else {
          let k = j;
          while (k < n && line[k] === " ") k++;
          if (line[k] === "(") {
            out += '<span class="tok-fn">' + escapeHtml(word) + "</span>";
          } else {
            out += escapeHtml(word);
          }
        }
        i = j;
        continue;
      }

      out += escapeHtml(ch);
      i++;
    }
    return out;
  }

  function renderCodeAndMinimap() {
    const tab = getActiveTab();
    const content = tab ? tab.content : "";
    const lang = tab ? tab.language : "Texte";
    const lines = content.split("\n");

    const nums = new Array(lines.length);
    const htmlLines = new Array(lines.length);
    for (let i = 0; i < lines.length; i++) {
      nums[i] = String(i + 1);
      htmlLines[i] = highlightLine(lines[i], lang);
    }

    el.gutter.textContent = nums.join("\n");
    el.codeHighlight.innerHTML = htmlLines.join("\n") + "\n";
    drawMinimap(lines, lang);
    updateMinimapViewport();
  }

  function drawMinimap(lines, lang) {
    const canvas = el.minimapCanvas;
    const wrapH = el.minimapWrap.clientHeight || 400;
    const width = 96;
    canvas.width = width;
    canvas.height = wrapH;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, wrapH);

    const step = lines.length > wrapH / 2 ? Math.ceil(lines.length / (wrapH / 2)) : 1;
    let y = 4;
    for (let i = 0; i < lines.length && y < wrapH - 2; i += step) {
      const ln = lines[i];
      const trimmed = ln.trimStart();
      if (!trimmed) {
        y += 2;
        continue;
      }
      const indent = Math.min(24, (ln.length - trimmed.length) * 0.8);
      const barW = Math.min(width - 10 - indent, Math.max(6, trimmed.length * 0.75));
      if (trimmed.startsWith("#") || trimmed.startsWith("//")) {
        ctx.fillStyle = "rgba(0, 128, 0, 0.45)";
      } else if (trimmed.startsWith("def ") || trimmed.startsWith("class ") || trimmed.startsWith("function ")) {
        ctx.fillStyle = "rgba(0, 0, 255, 0.5)";
      } else if (trimmed.includes("return") || trimmed.includes("if ")) {
        ctx.fillStyle = "rgba(175, 0, 219, 0.45)";
      } else {
        ctx.fillStyle = "rgba(51, 65, 85, 0.35)";
      }
      ctx.fillRect(6 + indent, y, barW, 1.5);
      y += 2.2;
    }
  }

  function updateMinimapViewport() {
    const ta = el.codeTextarea;
    const wrapH = el.minimapWrap.clientHeight || 400;
    const scrollH = Math.max(ta.scrollHeight, ta.clientHeight, 1);
    const ratio = ta.clientHeight / scrollH;
    const vpH = Math.max(24, Math.min(wrapH, ratio * wrapH));
    const maxScroll = Math.max(1, scrollH - ta.clientHeight);
    const top = (ta.scrollTop / maxScroll) * Math.max(0, wrapH - vpH);
    el.minimapViewport.style.height = vpH + "px";
    el.minimapViewport.style.top = top + "px";
  }

  /* ==================== GESTION DES ONGLETS ÉDITEUR ==================== */
  function getActiveTab() {
    return state.tabs.find((t) => t.id === state.activeTabId) || null;
  }

  function langShortBadge(lang) {
    const map = { Python: "PY", JavaScript: "JS", TypeScript: "TS", HTML: "HT", CSS: "CS", JSON: "{}", PowerShell: "PS", Markdown: "MD" };
    return map[lang] || "TX";
  }

  function renderTabs() {
    el.editorTabs.innerHTML = "";
    state.tabs.forEach((tab) => {
      const div = document.createElement("div");
      div.className = "editor-tab" + (tab.id === state.activeTabId ? " active" : "");
      div.innerHTML = `
        <span class="tab-lang-badge">${escapeHtml(langShortBadge(tab.language))}</span>
        <span class="tab-name">${escapeHtml(tab.name)}</span>
        ${tab.dirty ? '<span class="tab-dirty" title="Non enregistré"></span>' : ""}
        <button class="tab-close" type="button" title="Fermer">×</button>
      `;
      div.addEventListener("click", (ev) => {
        if (ev.target.classList.contains("tab-close")) {
          closeTab(tab.id);
        } else {
          activateTab(tab.id);
        }
      });
      el.editorTabs.appendChild(div);
    });
  }

  function renderBreadcrumbs() {
    const tab = getActiveTab();
    if (!tab) {
      el.breadcrumbs.innerHTML = "<span>Aucun fichier ouvert</span>";
      el.windowTitle.textContent = "Antigravity IDE — Secours Hors-Ligne (Qwen 4)";
      el.statusLang.textContent = "{ } Texte";
      return;
    }
    const parts = tab.path.split(/[\\/]+/).filter(Boolean);
    el.breadcrumbs.innerHTML = parts
      .map((p, idx) => `<span>${escapeHtml(p)}</span>${idx < parts.length - 1 ? '<span class="crumb-sep">&gt;</span>' : ""}`)
      .join(" ");
    el.windowTitle.textContent = `Antigravity IDE — Secours Hors-Ligne (Qwen 4) — ${tab.name}`;
    el.statusLang.textContent = `{ } ${tab.language}`;
  }

  function activateTab(tabId) {
    state.activeTabId = tabId;
    const tab = getActiveTab();
    el.codeTextarea.value = tab ? tab.content : "";
    el.codeTextarea.scrollTop = 0;
    el.codeTextarea.scrollLeft = 0;
    el.codeHighlight.scrollTop = 0;
    el.gutter.scrollTop = 0;
    renderTabs();
    renderBreadcrumbs();
    renderCodeAndMinimap();
    updateCursorStatus();
    renderContextChips();
    runLint();
  }

  function closeTab(tabId) {
    const idx = state.tabs.findIndex((t) => t.id === tabId);
    if (idx === -1) return;
    state.tabs.splice(idx, 1);
    if (state.activeTabId === tabId) {
      const next = state.tabs[Math.min(idx, state.tabs.length - 1)];
      state.activeTabId = next ? next.id : null;
    }
    activateTab(state.activeTabId);
  }

  async function openFile(filePath, targetLine) {
    const existing = state.tabs.find((t) => t.path.toLowerCase() === filePath.toLowerCase());
    if (existing) {
      activateTab(existing.id);
      if (targetLine) jumpToLine(targetLine);
      return;
    }
    try {
      const data = await apiFetch("/api/fs/read?path=" + encodeURIComponent(filePath));
      const newTab = {
        id: "tab_" + Date.now() + "_" + Math.random().toString(16).slice(2, 6),
        path: data.path,
        name: data.name,
        language: data.language,
        content: data.content,
        dirty: false,
      };
      state.tabs.push(newTab);
      state.diagnostics = data.diagnostics || [];
      renderDiagnostics();
      activateTab(newTab.id);
      if (targetLine) jumpToLine(targetLine);
    } catch (err) {
      appendOutput("[Erreur ouverture] " + err.message);
    }
  }

  async function reloadFileIfOpen(filePath) {
    const tab = state.tabs.find((t) => t.path.toLowerCase() === filePath.toLowerCase());
    if (!tab) return;
    try {
      const data = await apiFetch("/api/fs/read?path=" + encodeURIComponent(filePath));
      tab.content = data.content;
      tab.dirty = false;
      if (tab.id === state.activeTabId) {
        el.codeTextarea.value = tab.content;
        renderCodeAndMinimap();
      }
      renderTabs();
      state.diagnostics = data.diagnostics || [];
      renderDiagnostics();
    } catch (_) {}
  }

  async function saveActiveFile() {
    const tab = getActiveTab();
    if (!tab) return;
    if (tab.isUnsavedNew) {
      const chosen = window.prompt("Chemin complet où enregistrer le nouveau fichier :", state.workspace + "\\" + tab.name);
      if (!chosen) return;
      tab.path = chosen;
      tab.name = chosen.split(/[\\/]/).pop() || tab.name;
      tab.isUnsavedNew = false;
    }
    try {
      const data = await apiFetch("/api/fs/write", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: tab.path, content: tab.content }),
      });
      tab.dirty = false;
      tab.language = data.language;
      state.diagnostics = data.diagnostics || [];
      renderTabs();
      renderBreadcrumbs();
      renderDiagnostics();
      appendOutput("[Enregistré] " + tab.path);
    } catch (err) {
      appendOutput("[Erreur sauvegarde] " + err.message);
    }
  }

  function createUntitledTab() {
    const num = state.tabs.length + 1;
    const tab = {
      id: "tab_" + Date.now(),
      path: state.workspace + `\\nouveau_${num}.py`,
      name: `nouveau_${num}.py`,
      language: "Python",
      content: "# -*- coding: utf-8 -*-\n\ndef main():\n    print(\"Bonjour depuis Antigravity Secours Qwen 4 !\")\n\n\nif __name__ == \"__main__\":\n    main()\n",
      dirty: true,
      isUnsavedNew: true,
    };
    state.tabs.push(tab);
    activateTab(tab.id);
  }

  function jumpToLine(lineNum) {
    const tab = getActiveTab();
    if (!tab) return;
    const lines = tab.content.split("\n");
    const target = Math.max(1, Math.min(lines.length, Number(lineNum) || 1));
    let pos = 0;
    for (let i = 0; i < target - 1; i++) pos += lines[i].length + 1;
    el.codeTextarea.focus();
    el.codeTextarea.setSelectionRange(pos, pos);
    el.codeTextarea.scrollTop = Math.max(0, (target - 5) * 21);
    syncEditorScroll();
    updateCursorStatus();
  }

  function updateCursorStatus() {
    const ta = el.codeTextarea;
    const pos = ta.selectionStart || 0;
    const upTo = ta.value.slice(0, pos);
    const lines = upTo.split("\n");
    const line = lines.length;
    const col = lines[lines.length - 1].length + 1;
    el.statusCursor.textContent = `L ${line}, col ${col}`;
  }

  function syncEditorScroll() {
    el.codeHighlight.scrollTop = el.codeTextarea.scrollTop;
    el.codeHighlight.scrollLeft = el.codeTextarea.scrollLeft;
    el.gutter.scrollTop = el.codeTextarea.scrollTop;
    updateMinimapViewport();
  }

  let lintTimer = null;
  function runLintDebounced() {
    clearTimeout(lintTimer);
    lintTimer = setTimeout(runLint, 400);
  }

  async function runLint() {
    const tab = getActiveTab();
    if (!tab || tab.language !== "Python") {
      state.diagnostics = [];
      renderDiagnostics();
      return;
    }
    try {
      const data = await apiFetch("/api/lint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: tab.content, filename: tab.name }),
      });
      state.diagnostics = data.diagnostics || [];
      renderDiagnostics();
    } catch (_) {}
  }

  function renderDiagnostics() {
    const diags = state.diagnostics || [];
    el.problemsBadge.textContent = String(diags.length);
    el.statusProblems.textContent = `⊗ ${diags.length}  ⚠ 0`;
    if (!diags.length) {
      el.problemsList.textContent = "Aucun problème détecté dans le fichier actif.";
      return;
    }
    el.problemsList.innerHTML = "";
    diags.forEach((d) => {
      const row = document.createElement("div");
      row.className = "diag-row";
      row.innerHTML = `<span style="color:#dc2626">⊗</span><strong>L${d.line}:${d.col}</strong><span>${escapeHtml(d.message)}</span>`;
      row.addEventListener("click", () => jumpToLine(d.line));
      el.problemsList.appendChild(row);
    });
  }

  /* ==================== PANNEAU GAUCHE (EXPLORATEUR, RECHERCHE, HISTORIQUE...) ==================== */
  function toggleSidebarPanel(panel) {
    if (state.activeSidebarPanel === panel && !el.sidebar.classList.contains("hidden")) {
      el.sidebar.classList.add("hidden");
      state.activeSidebarPanel = null;
    } else {
      state.activeSidebarPanel = panel;
      el.sidebar.classList.remove("hidden");
      renderSidebarContent();
    }
    document.querySelectorAll(".activity-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.panel === state.activeSidebarPanel);
    });
    $("btn-layout-left").classList.toggle("active", !el.sidebar.classList.contains("hidden"));
  }

  async function loadDir(path) {
    try {
      const data = await apiFetch("/api/fs/list?path=" + encodeURIComponent(path));
      state.fsCurrentPath = data.path;
      state.fsEntries = data.entries || [];
      state.favorites = data.favorites || state.favorites;
      if (state.activeSidebarPanel === "explorer") renderSidebarContent();
    } catch (err) {
      appendOutput("[Explorateur] " + err.message);
    }
  }

  async function renderSidebarContent() {
    const p = state.activeSidebarPanel;
    if (!p) return;
    if (p === "explorer") {
      el.sidebarTitle.textContent = "EXPLORATEUR";
      let html = '<div class="fav-bar">';
      state.favorites.forEach((f) => {
        html += `<button class="fav-chip" type="button" data-fav="${escapeHtml(f.path)}">${escapeHtml(f.name)}</button>`;
      });
      html += `</div><div class="fs-path-bar"><span>📁 ${escapeHtml(state.fsCurrentPath)}</span></div>`;
      html += `<div class="fs-entry" id="fs-parent-btn">⬆️ .. (Dossier parent)</div>`;
      state.fsEntries.forEach((entry, idx) => {
        const icon = entry.is_dir ? "📁" : "📄";
        html += `<div class="fs-entry" data-idx="${idx}">${icon} ${escapeHtml(entry.name)}</div>`;
      });
      el.sidebarBody.innerHTML = html;

      el.sidebarBody.querySelectorAll("[data-fav]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.workspace = btn.dataset.fav;
          el.statusWorkspace.textContent = state.workspace.split(/[\\/]/).pop() || state.workspace;
          loadDir(btn.dataset.fav);
        });
      });
      const parentBtn = $("fs-parent-btn");
      if (parentBtn) {
        parentBtn.addEventListener("click", () => {
          const parts = state.fsCurrentPath.split(/[\\/]+/).filter(Boolean);
          if (parts.length > 1) {
            parts.pop();
            const up = parts.length === 1 ? parts[0] + "\\" : parts.join("\\");
            loadDir(up);
          }
        });
      }
      el.sidebarBody.querySelectorAll("[data-idx]").forEach((row) => {
        row.addEventListener("click", () => {
          const entry = state.fsEntries[Number(row.dataset.idx)];
          if (!entry) return;
          if (entry.is_dir) loadDir(entry.path);
          else openFile(entry.path);
        });
      });
    } else if (p === "search") {
      el.sidebarTitle.textContent = "RECHERCHER DANS LE DOSSIER";
      el.sidebarBody.innerHTML = `
        <div class="search-box-wrap">
          <input type="text" id="ws-search-input" placeholder="Mot-clé dans ${escapeHtml(state.workspace)}…" />
          <button type="button" id="ws-search-go">OK</button>
        </div>
        <div id="ws-search-results"></div>
      `;
      const runSearch = async () => {
        const q = $("ws-search-input").value.trim();
        if (!q) return;
        $("ws-search-results").innerHTML = '<div class="pane-list">Recherche locale en cours…</div>';
        try {
          const data = await apiFetch("/api/fs/search", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ root: state.workspace, query: q }),
          });
          const res = data.results || [];
          if (!res.length) {
            $("ws-search-results").innerHTML = '<div class="pane-list">Aucun résultat.</div>';
            return;
          }
          const box = $("ws-search-results");
          box.innerHTML = "";
          res.forEach((m) => {
            const d = document.createElement("div");
            d.className = "fs-entry";
            d.title = m.path;
            d.textContent = `${m.name}:${m.line} — ${m.preview}`;
            d.addEventListener("click", () => openFile(m.path, m.line));
            box.appendChild(d);
          });
        } catch (err) {
          $("ws-search-results").innerHTML = `<div class="pane-list">${escapeHtml(err.message)}</div>`;
        }
      };
      $("ws-search-go").addEventListener("click", runSearch);
      $("ws-search-input").addEventListener("keydown", (e) => {
        if (e.key === "Enter") runSearch();
      });
    } else if (p === "history") {
      el.sidebarTitle.textContent = "HISTORIQUE CONVERSATIONS";
      el.sidebarBody.innerHTML = '<div class="pane-list">Chargement…</div>';
      try {
        const data = await apiFetch("/api/conversations");
        const convs = data.conversations || [];
        if (!convs.length) {
          el.sidebarBody.innerHTML = '<div class="pane-list">Aucune conversation archivée pour le moment.</div>';
          return;
        }
        el.sidebarBody.innerHTML = "";
        convs.forEach((c) => {
          const d = document.createElement("div");
          d.className = "fs-entry" + (c.id === state.convId ? " active" : "");
          d.textContent = `💬 ${c.title} (${c.message_count})`;
          d.addEventListener("click", () => loadConversation(c.id));
          el.sidebarBody.appendChild(d);
        });
      } catch (err) {
        el.sidebarBody.innerHTML = `<div class="pane-list">${escapeHtml(err.message)}</div>`;
      }
    } else if (p === "tools") {
      el.sidebarTitle.textContent = "EXÉCUTION & QWEN 4";
      el.sidebarBody.innerHTML = `
        <div class="pane-list">
          <p><strong>Modèle actif :</strong><br/><code>${escapeHtml(state.activeModel)}</code></p>
          <p><button class="btn-primary" id="sb-run-btn" type="button">▶ Exécuter le fichier actif (F5)</button></p>
          <p><button class="btn-secondary" id="sb-warmup-btn" type="button">🧠 Précharger Qwen 4 en RAM</button></p>
        </div>
      `;
      $("sb-run-btn").addEventListener("click", runActiveFile);
      $("sb-warmup-btn").addEventListener("click", warmupModel);
    } else if (p === "settings") {
      openSettingsModal();
    }
  }

  /* ==================== TERMINAL & PANNEAU BAS ==================== */
  function appendOutput(text) {
    el.outputLog.textContent += (el.outputLog.textContent ? "\n" : "") + text;
    el.outputLog.scrollTop = el.outputLog.scrollHeight;
  }

  function appendDebug(text) {
    el.debugLog.textContent += (el.debugLog.textContent ? "\n" : "") + text;
    el.debugLog.scrollTop = el.debugLog.scrollHeight;
  }

  function appendTerminalLine(text, cls) {
    const div = document.createElement("div");
    if (cls) div.className = cls;
    div.textContent = text;
    el.terminalOutput.appendChild(div);
    el.terminalMain.scrollTop = el.terminalMain.scrollHeight;
  }

  async function execTerminalCommand(cmd) {
    if (!cmd.trim()) return;
    if (cmd.trim().toLowerCase() === "cls" || cmd.trim().toLowerCase() === "clear") {
      el.terminalOutput.innerHTML = "";
      return;
    }
    state.terminalHistory.push(cmd);
    state.terminalHistIdx = state.terminalHistory.length;
    appendTerminalLine(`PS ${state.cwd}> ${cmd}`, "term-cmd");
    try {
      const res = await apiFetch("/api/terminal/exec", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: cmd, cwd: state.cwd }),
      });
      if (res.cwd) {
        state.cwd = res.cwd;
        el.terminalPrompt.textContent = `PS ${state.cwd}>`;
      }
      if (res.stdout) appendTerminalLine(res.stdout, "");
      if (res.stderr) appendTerminalLine(res.stderr, "term-err");
    } catch (err) {
      appendTerminalLine("[Erreur] " + err.message, "term-err");
    }
  }

  async function runActiveFile() {
    const tab = getActiveTab();
    if (!tab) return;
    if (tab.dirty) await saveActiveFile();
    switchBottomTab("terminal");
    appendTerminalLine(`PS ${state.cwd}> [Exécution] ${tab.name}`, "term-cmd");
    try {
      const res = await apiFetch("/api/terminal/run_file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: tab.path }),
      });
      if (res.stdout) appendTerminalLine(res.stdout, "");
      if (res.stderr) appendTerminalLine(res.stderr, "term-err");
      appendOutput(`[Exécution ${tab.name} — code ${res.returncode}]`);
    } catch (err) {
      appendTerminalLine("[Erreur exécution] " + err.message, "term-err");
    }
  }

  function switchBottomTab(tabName) {
    el.bottomPanel.classList.remove("hidden");
    document.querySelectorAll(".bottom-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabName);
    });
    document.querySelectorAll(".bottom-pane").forEach((p) => {
      p.classList.toggle("active", p.id === "pane-" + tabName);
    });
    $("btn-layout-bottom").classList.remove("active");
    $("btn-layout-bottom").classList.add("active");
  }

  /* ==================== RENDU MARKDOWN AGENT & STREAMING ==================== */
  function renderMarkdownOffline(mdText) {
    const marker = "### 🧒 En résumé (comme à un enfant de 10 ans)";
    let mainPart = mdText || "";
    let kidPart = "";
    const markerIdx = mainPart.indexOf(marker);
    if (markerIdx !== -1) {
      kidPart = mainPart.slice(markerIdx + marker.length).trim();
      mainPart = mainPart.slice(0, markerIdx).trim();
    }

    const renderBlock = (txt) => {
      const codeBlocks = [];
      let safe = txt.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
        const idx = codeBlocks.length;
        codeBlocks.push({ lang: lang || "code", code });
        return `@@CODEBLOCK_${idx}@@`;
      });

      safe = escapeHtml(safe);
      safe = safe.replace(/^### (.*)$/gm, "<h3>$1</h3>");
      safe = safe.replace(/^## (.*)$/gm, "<h2>$1</h2>");
      safe = safe.replace(/^# (.*)$/gm, "<h1>$1</h1>");
      safe = safe.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      safe = safe.replace(/`([^`]+)`/g, "<code>$1</code>");
      safe = safe.replace(/^- (.*)$/gm, "<li>$1</li>");
      safe = safe.replace(/(<li>[\s\S]*?<\/li>)/g, "<ul>$1</ul>");
      safe = safe.replace(/<\/ul>\s*<ul>/g, "");
      safe = safe.replace(/\n{2,}/g, "<br/><br/>").replace(/\n/g, "<br/>");

      codeBlocks.forEach((cb, idx) => {
        const encoded = encodeURIComponent(cb.code);
        const blockHtml = `
          <div class="code-block-wrap">
            <div class="code-block-head">
              <span>${escapeHtml(cb.lang)}</span>
              <div class="code-block-actions">
                <button type="button" data-copy-code="${encoded}">Copier</button>
                <button type="button" data-apply-code="${encoded}">Appliquer dans l'éditeur</button>
              </div>
            </div>
            <pre class="code-block-pre">${escapeHtml(cb.code)}</pre>
          </div>`;
        safe = safe.replace(`@@CODEBLOCK_${idx}@@`, blockHtml);
      });
      return safe;
    };

    let html = renderBlock(mainPart);
    if (kidPart) {
      html += `
        <div class="kid-summary-box">
          <div class="kid-summary-title">🧒 En résumé (comme à un enfant de 10 ans)</div>
          <div>${renderBlock(kidPart)}</div>
        </div>`;
    }
    return html;
  }

  function wireCodeBlockButtons(container) {
    container.querySelectorAll("[data-copy-code]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = decodeURIComponent(btn.dataset.copyCode);
        navigator.clipboard?.writeText(code);
        btn.textContent = "Copié ✓";
        setTimeout(() => (btn.textContent = "Copier"), 1400);
      });
    });
    container.querySelectorAll("[data-apply-code]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = decodeURIComponent(btn.dataset.applyCode);
        const tab = getActiveTab();
        if (!tab) return;
        tab.content = code;
        tab.dirty = true;
        el.codeTextarea.value = code;
        renderTabs();
        renderCodeAndMinimap();
        runLint();
      });
    });
  }

  function renderAllMessages() {
    el.agentMessages.innerHTML = "";
    if (!state.messages.length) {
      const welcome = document.createElement("div");
      welcome.className = "msg-assistant";
      welcome.innerHTML = renderMarkdownOffline(
        `Bonjour David ! Je suis **Antigravity Secours Hors-Ligne**, propulsé localement par **Qwen 4**.\n\nJe peux lire, analyser, modifier et exécuter tes fichiers locaux sans aucune connexion Internet.\n\n### 🧒 En résumé (comme à un enfant de 10 ans)\nTon atelier de secours hors-ligne est prêt : même si Internet est coupé, ton assistant Qwen 4 est assis juste à côté de ton cahier de code pour t'aider et tester tes programmes.`
      );
      el.agentMessages.appendChild(welcome);
      return;
    }

    state.messages.forEach((m, idx) => {
      if (m.role === "user") {
        const d = document.createElement("div");
        d.className = "msg-user";
        d.textContent = m.content;
        el.agentMessages.appendChild(d);
      } else {
        const wrap = document.createElement("div");
        wrap.className = "msg-assistant";
        if (m.tools && m.tools.length) {
          m.tools.forEach((t) => {
            const det = document.createElement("details");
            det.className = "tool-card";
            det.innerHTML = `<summary>${t.ok ? "✅" : "⚠️"} ${escapeHtml(t.name)} — ${escapeHtml(t.summary || "en cours…")}</summary><pre>${escapeHtml(t.output || "")}</pre>`;
            wrap.appendChild(det);
          });
        }
        const body = document.createElement("div");
        body.innerHTML = renderMarkdownOffline(m.content || "");
        wireCodeBlockButtons(body);
        wrap.appendChild(body);

        const foot = document.createElement("div");
        foot.className = "msg-footer-actions";
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.textContent = "📋 Copier";
        copyBtn.addEventListener("click", () => {
          navigator.clipboard?.writeText(m.content || "");
          copyBtn.textContent = "Copié ✓";
          setTimeout(() => (copyBtn.textContent = "📋 Copier"), 1200);
        });
        foot.appendChild(copyBtn);

        if (idx === state.messages.length - 1 && !state.isStreaming) {
          const regenBtn = document.createElement("button");
          regenBtn.type = "button";
          regenBtn.textContent = "↻ Régénérer";
          regenBtn.addEventListener("click", () => regenerateLast());
          foot.appendChild(regenBtn);
        }
        wrap.appendChild(foot);
        el.agentMessages.appendChild(wrap);
      }
    });
    el.agentMessages.scrollTop = el.agentMessages.scrollHeight;
  }

  function renderContextChips() {
    el.contextChips.innerHTML = "";
    const tab = getActiveTab();
    if (tab && state.includeActiveFile) {
      const chip = document.createElement("span");
      chip.className = "ctx-chip";
      chip.innerHTML = `📄 ${escapeHtml(tab.name)} <button type="button" title="Retirer du contexte">×</button>`;
      chip.querySelector("button").addEventListener("click", () => {
        state.includeActiveFile = false;
        renderContextChips();
      });
      el.contextChips.appendChild(chip);
    }
    state.attachedFiles.forEach((f, idx) => {
      const chip = document.createElement("span");
      chip.className = "ctx-chip";
      chip.innerHTML = `📎 ${escapeHtml(f.name)} <button type="button">×</button>`;
      chip.querySelector("button").addEventListener("click", () => {
        state.attachedFiles.splice(idx, 1);
        renderContextChips();
      });
      el.contextChips.appendChild(chip);
    });
  }

  async function saveCurrentConversation() {
    if (!state.messages.length) return;
    const firstUser = state.messages.find((m) => m.role === "user");
    if (firstUser) {
      state.convTitle = firstUser.content.slice(0, 48);
      el.agentConvTitle.textContent = state.convTitle;
    }
    try {
      await apiFetch("/api/conversations/" + encodeURIComponent(state.convId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: state.convTitle, messages: state.messages }),
      });
    } catch (_) {}
  }

  async function loadConversation(convId) {
    try {
      const data = await apiFetch("/api/conversations/" + encodeURIComponent(convId));
      const c = data.conversation;
      state.convId = c.id;
      state.convTitle = c.title || "Conversation Qwen 4";
      state.messages = c.messages || [];
      el.agentConvTitle.textContent = state.convTitle;
      renderAllMessages();
    } catch (err) {
      appendOutput("[Historique] " + err.message);
    }
  }

  async function sendAgentMessage(customPrompt) {
    if (state.isStreaming) return;
    let prompt = (customPrompt !== undefined ? customPrompt : el.agentInput.value).trim();
    if (!prompt) return;

    // Raccourcis slash rapides
    if (prompt === "/nouveau") {
      el.agentInput.value = "";
      newConversation();
      return;
    }
    if (prompt.startsWith("/expliquer")) {
      prompt = "Explique clairement ce que fait le fichier ouvert et sa structure principale.";
    } else if (prompt.startsWith("/corriger")) {
      prompt = "Analyse le fichier ouvert pour repérer d'éventuels bugs ou problèmes, et corrige-les proprement si besoin.";
    } else if (prompt.startsWith("/executer")) {
      el.agentInput.value = "";
      await runActiveFile();
      return;
    } else if (prompt.startsWith("/plan")) {
      prompt = "Propose un plan étape par étape concret et unique (la meilleure approche) pour : " + prompt.slice(5).trim();
    }

    if (customPrompt === undefined) el.agentInput.value = "";
    el.slashPopup.classList.add("hidden");

    state.messages.push({ role: "user", content: prompt });
    const assistantMsg = { role: "assistant", content: "", tools: [] };
    state.messages.push(assistantMsg);
    renderAllMessages();

    const [mode, model] = (el.agentModeModel.value || "agent|" + state.activeModel).split("|");
    const tab = getActiveTab();
    const cursorLine = el.codeTextarea.value.slice(0, el.codeTextarea.selectionStart || 0).split("\n").length;

    let extraAttachment = "";
    if (state.attachedFiles.length) {
      extraAttachment = "\n\nFichiers joints :\n" + state.attachedFiles.map((f) => `--- ${f.path} ---\n${f.content.slice(0, 6000)}`).join("\n");
    }

    const payloadMessages = state.messages
      .slice(0, -1)
      .map((m, idx, arr) => ({
        role: m.role,
        content: idx === arr.length - 1 && extraAttachment ? m.content + extraAttachment : m.content,
      }));

    state.isStreaming = true;
    state.abortController = new AbortController();
    el.btnSendAgent.classList.add("hidden");
    el.btnStopAgent.classList.remove("hidden");
    el.agentTaskBanner.classList.remove("hidden");
    el.agentTaskText.textContent = "1 task running — Qwen 4 réfléchit…";

    try {
      const resp = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: state.abortController.signal,
        body: JSON.stringify({
          model,
          mode,
          workspace: state.workspace,
          include_file: state.includeActiveFile,
          temperature: state.temperature,
          num_ctx: state.numCtx,
          active_file: tab
            ? { path: tab.path, language: tab.language, content: tab.content, cursor_line: cursorLine }
            : null,
          messages: payloadMessages,
        }),
      });

      const reader = resp.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buf = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";

        for (const ln of lines) {
          if (!ln.trim()) continue;
          const ev = JSON.parse(ln);
          if (ev.type === "token") {
            assistantMsg.content += ev.text;
            renderAllMessages();
          } else if (ev.type === "tool_start") {
            el.agentTaskText.textContent = `Outil local : ${ev.name}…`;
            assistantMsg.tools.push({ name: ev.name, ok: true, summary: "en cours…", output: JSON.stringify(ev.args || {}) });
            appendDebug(`[Tool Start] ${ev.name} ${JSON.stringify(ev.args || {})}`);
            renderAllMessages();
          } else if (ev.type === "tool_progress") {
            el.agentTaskText.textContent = `Outil local : ${ev.summary || ev.name}`;
            const last = assistantMsg.tools[assistantMsg.tools.length - 1];
            if (last && last.name === ev.name) {
              last.summary = ev.summary || "écriture en cours…";
              renderAllMessages();
            }
          } else if (ev.type === "tool_result") {
            const last = assistantMsg.tools[assistantMsg.tools.length - 1];
            if (last && last.name === ev.name) {
              last.ok = ev.ok;
              last.summary = ev.summary;
              last.output = ev.output;
            }
            appendDebug(`[Tool Result] ${ev.name} -> ${ev.summary}`);
            renderAllMessages();
          } else if (ev.type === "file_changed") {
            await reloadFileIfOpen(ev.path);
            if (state.activeSidebarPanel === "explorer") loadDir(state.fsCurrentPath);
          } else if (ev.type === "error") {
            assistantMsg.content += `\n\n⚠️ Erreur locale : ${ev.error}`;
            renderAllMessages();
          }
        }
      }
    } catch (err) {
      if (err.name === "AbortError") {
        assistantMsg.content += "\n\n*(Génération interrompue)*";
      } else {
        assistantMsg.content += `\n\n⚠️ Erreur de connexion locale : ${err.message}`;
      }
    } finally {
      state.isStreaming = false;
      state.abortController = null;
      el.btnSendAgent.classList.remove("hidden");
      el.btnStopAgent.classList.add("hidden");
      el.agentTaskBanner.classList.add("hidden");
      renderAllMessages();
      await saveCurrentConversation();
    }
  }

  function regenerateLast() {
    if (state.isStreaming || state.messages.length < 2) return;
    if (state.messages[state.messages.length - 1].role === "assistant") {
      state.messages.pop();
    }
    const lastUser = state.messages.pop();
    if (lastUser) sendAgentMessage(lastUser.content);
  }

  function newConversation() {
    state.convId = "conv_" + Date.now();
    state.convTitle = "Secours Hors-Ligne Qwen 4";
    state.messages = [];
    el.agentConvTitle.textContent = state.convTitle;
    renderAllMessages();
  }

  /* ==================== MODALES & MENUS ==================== */
  function openModal(title, bodyHtml, buttons) {
    el.modalTitle.textContent = title;
    el.modalBody.innerHTML = bodyHtml;
    el.modalFooter.innerHTML = "";
    buttons.forEach((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = b.primary ? "btn-primary" : "btn-secondary";
      btn.textContent = b.label;
      btn.addEventListener("click", () => b.onClick());
      el.modalFooter.appendChild(btn);
    });
    el.modalBackdrop.classList.remove("hidden");
  }

  function closeModal() {
    el.modalBackdrop.classList.add("hidden");
  }

  function openSettingsModal() {
    openModal(
      "Paramètres Antigravity Secours (Qwen 4)",
      `
        <label>Modèle Ollama par défaut :
          <select id="set-model">
            ${state.models.map((m) => `<option value="${escapeHtml(m)}" ${m === state.activeModel ? "selected" : ""}>${escapeHtml(m)}</option>`).join("")}
          </select>
        </label>
        <label style="display:block;margin-top:10px;">Température (précision ↔ créativité) :
          <input type="number" id="set-temp" step="0.1" min="0" max="1.5" value="${state.temperature}" />
        </label>
        <label style="display:block;margin-top:10px;">Fenêtre de contexte (num_ctx) :
          <input type="number" id="set-ctx" step="1024" min="4096" max="32768" value="${state.numCtx}" />
        </label>
      `,
      [
        { label: "Annuler", onClick: closeModal },
        {
          label: "Enregistrer",
          primary: true,
          onClick: () => {
            state.activeModel = $("set-model").value;
            state.temperature = parseFloat($("set-temp").value) || 0.4;
            state.numCtx = parseInt($("set-ctx").value, 10) || 16384;
            closeModal();
          },
        },
      ]
    );
  }

  function openHelpModal() {
    openModal(
      "Guide — Antigravity Secours Hors-Ligne (Qwen 4)",
      `
        <p><strong>100 % Autonome &amp; Hors-Ligne :</strong> Cette interface fonctionne entièrement sur votre ordinateur via Ollama et le profil personnalisé <code>antigravity-secours-qwen4</code>.</p>
        <ul>
          <li><strong>Ctrl+S</strong> : Enregistrer le fichier actif.</li>
          <li><strong>F5</strong> : Exécuter le script Python/PowerShell ouvert.</li>
          <li><strong>Ctrl+F / Ctrl+G</strong> : Rechercher ou aller à une ligne.</li>
          <li><strong>@ et /</strong> dans l'Agent : Mentionner un fichier ou lancer un raccourci (<code>/expliquer</code>, <code>/corriger</code>, <code>/plan</code>, <code>/executer</code>).</li>
        </ul>
      `,
      [{ label: "Fermer", primary: true, onClick: closeModal }]
    );
  }

  async function warmupModel() {
    el.agentTaskBanner.classList.remove("hidden");
    el.agentTaskText.textContent = "Préchargement de Qwen 4 en RAM…";
    try {
      await apiFetch("/api/warmup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: state.activeModel, num_ctx: state.numCtx }),
      });
      appendOutput("[OK] Modèle Qwen 4 préchargé en mémoire.");
    } catch (err) {
      appendOutput("[Erreur warmup] " + err.message);
    } finally {
      el.agentTaskBanner.classList.add("hidden");
    }
  }

  /* ==================== REDIMENSIONNEMENT & ÉVÉNEMENTS ==================== */
  function initResizers() {
    const resBottom = $("resizer-bottom");
    resBottom.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const startY = e.clientY;
      const startH = el.bottomPanel.offsetHeight;
      const onMove = (ev) => {
        const nextH = Math.max(90, Math.min(500, startH - (ev.clientY - startY)));
        el.bottomPanel.style.height = nextH + "px";
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });

    const resAgent = $("resizer-agent");
    resAgent.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startW = el.agentPanel.offsetWidth;
      const onMove = (ev) => {
        const nextW = Math.max(290, Math.min(680, startW - (ev.clientX - startX)));
        el.agentPanel.style.width = nextW + "px";
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  function handleMenuAction(action) {
    if (action === "new-file") createUntitledTab();
    else if (action === "save-file") saveActiveFile();
    else if (action === "open-folder") {
      const p = window.prompt("Chemin du dossier à ouvrir :", state.workspace);
      if (p) {
        state.workspace = p;
        el.statusWorkspace.textContent = p.split(/[\\/]/).pop() || p;
        loadDir(p);
        if (state.activeSidebarPanel !== "explorer") toggleSidebarPanel("explorer");
      }
    } else if (action === "open-file") {
      const p = window.prompt("Chemin complet du fichier à ouvrir :", state.workspace + "\\");
      if (p) openFile(p);
    } else if (action === "find-in-file" || action === "replace-in-file") {
      el.findBar.classList.remove("hidden");
      const showRep = action === "replace-in-file";
      el.replaceInput.classList.toggle("hidden", !showRep);
      $("btn-replace-one").classList.toggle("hidden", !showRep);
      el.findInput.focus();
    } else if (action === "select-all") {
      el.codeTextarea.focus();
      el.codeTextarea.select();
    } else if (action === "toggle-sidebar") {
      toggleSidebarPanel(state.activeSidebarPanel || "explorer");
    } else if (action === "toggle-bottom") {
      el.bottomPanel.classList.toggle("hidden");
      $("btn-layout-bottom").classList.toggle("active", !el.bottomPanel.classList.contains("hidden"));
    } else if (action === "toggle-agent") {
      el.agentPanel.classList.toggle("hidden");
      $("btn-layout-right").classList.toggle("active", !el.agentPanel.classList.contains("hidden"));
    } else if (action === "goto-line") {
      const ln = window.prompt("Aller à la ligne numéro :", "1");
      if (ln) jumpToLine(ln);
    } else if (action === "run-active-file") {
      runActiveFile();
    } else if (action === "warmup-qwen") {
      warmupModel();
    } else if (action === "focus-terminal") {
      switchBottomTab("terminal");
      el.terminalInput.focus();
    } else if (action === "clear-terminal") {
      el.terminalOutput.innerHTML = "";
    } else if (action === "show-help") {
      openHelpModal();
    }
  }

  function bindEvents() {
    // Menus barre supérieure
    document.querySelectorAll(".menu-item").forEach((item) => {
      item.querySelector(".menu-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        const wasOpen = item.classList.contains("open");
        document.querySelectorAll(".menu-item").forEach((m) => m.classList.remove("open"));
        if (!wasOpen) item.classList.add("open");
      });
      item.querySelectorAll("[data-action]").forEach((btn) => {
        btn.addEventListener("click", () => {
          item.classList.remove("open");
          handleMenuAction(btn.dataset.action);
        });
      });
    });

    document.addEventListener("click", () => {
      document.querySelectorAll(".menu-item").forEach((m) => m.classList.remove("open"));
      $("agent-more-menu").classList.add("hidden");
    });

    $("btn-layout-left").addEventListener("click", () => handleMenuAction("toggle-sidebar"));
    $("btn-layout-bottom").addEventListener("click", () => handleMenuAction("toggle-bottom"));
    $("btn-layout-right").addEventListener("click", () => handleMenuAction("toggle-agent"));
    $("btn-open-settings").addEventListener("click", openSettingsModal);

    // Barre d'activité
    document.querySelectorAll(".activity-btn").forEach((btn) => {
      btn.addEventListener("click", () => toggleSidebarPanel(btn.dataset.panel));
    });
    $("btn-sidebar-close").addEventListener("click", () => toggleSidebarPanel(state.activeSidebarPanel));
    $("btn-sidebar-refresh").addEventListener("click", () => loadDir(state.fsCurrentPath));
    $("btn-sidebar-newfile").addEventListener("click", async () => {
      const name = window.prompt("Nom du nouveau fichier dans " + state.fsCurrentPath + " :", "script.py");
      if (!name) return;
      const full = state.fsCurrentPath.replace(/[\\/]$/, "") + "\\" + name;
      await apiFetch("/api/fs/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: full, kind: "file" }),
      });
      await loadDir(state.fsCurrentPath);
      await openFile(full);
    });

    // Éditeur
    $("btn-new-tab").addEventListener("click", createUntitledTab);
    $("btn-run-file").addEventListener("click", runActiveFile);
    $("btn-save-file").addEventListener("click", saveActiveFile);

    el.codeTextarea.addEventListener("input", () => {
      const tab = getActiveTab();
      if (!tab) return;
      tab.content = el.codeTextarea.value;
      tab.dirty = true;
      renderTabs();
      renderCodeAndMinimap();
      updateCursorStatus();
      runLintDebounced();
    });

    el.codeTextarea.addEventListener("scroll", syncEditorScroll);
    el.codeTextarea.addEventListener("click", updateCursorStatus);
    el.codeTextarea.addEventListener("keyup", updateCursorStatus);

    el.codeTextarea.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        const ta = el.codeTextarea;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        ta.value = ta.value.slice(0, start) + "    " + ta.value.slice(end);
        ta.selectionStart = ta.selectionEnd = start + 4;
        ta.dispatchEvent(new Event("input"));
      }
    });

    // Minimap clic
    el.minimapWrap.addEventListener("mousedown", (e) => {
      const rect = el.minimapWrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      el.codeTextarea.scrollTop = ratio * Math.max(0, el.codeTextarea.scrollHeight - el.codeTextarea.clientHeight);
      syncEditorScroll();
    });

    // Recherche dans le fichier
    $("btn-find-close").addEventListener("click", () => el.findBar.classList.add("hidden"));
    $("btn-find-next").addEventListener("click", () => {
      const q = el.findInput.value;
      if (!q) return;
      const text = el.codeTextarea.value;
      const start = el.codeTextarea.selectionEnd || 0;
      let idx = text.toLowerCase().indexOf(q.toLowerCase(), start);
      if (idx === -1) idx = text.toLowerCase().indexOf(q.toLowerCase(), 0);
      if (idx !== -1) {
        el.codeTextarea.focus();
        el.codeTextarea.setSelectionRange(idx, idx + q.length);
        const line = text.slice(0, idx).split("\n").length;
        el.codeTextarea.scrollTop = Math.max(0, (line - 5) * 21);
        syncEditorScroll();
      }
    });
    $("btn-replace-one").addEventListener("click", () => {
      const q = el.findInput.value;
      const rep = el.replaceInput.value;
      const ta = el.codeTextarea;
      if (!q) return;
      const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
      if (sel.toLowerCase() === q.toLowerCase()) {
        const s = ta.selectionStart;
        ta.value = ta.value.slice(0, s) + rep + ta.value.slice(ta.selectionEnd);
        ta.setSelectionRange(s, s + rep.length);
        ta.dispatchEvent(new Event("input"));
      } else {
        $("btn-find-next").click();
      }
    });

    // Raccourcis clavier globaux
    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveActiveFile();
      } else if (e.ctrlKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        handleMenuAction("find-in-file");
      } else if (e.ctrlKey && e.key.toLowerCase() === "g") {
        e.preventDefault();
        handleMenuAction("goto-line");
      } else if (e.key === "F5") {
        e.preventDefault();
        runActiveFile();
      }
    });

    // Panneau bas & Terminal
    document.querySelectorAll(".bottom-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchBottomTab(btn.dataset.tab));
    });
    $("btn-close-bottom").addEventListener("click", () => handleMenuAction("toggle-bottom"));
    $("btn-clear-bottom").addEventListener("click", () => {
      el.terminalOutput.innerHTML = "";
      el.outputLog.textContent = "";
      el.debugLog.textContent = "";
    });
    $("shell-python-btn").addEventListener("click", runActiveFile);

    el.terminalInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const cmd = el.terminalInput.value;
        el.terminalInput.value = "";
        execTerminalCommand(cmd);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (state.terminalHistIdx > 0) {
          state.terminalHistIdx--;
          el.terminalInput.value = state.terminalHistory[state.terminalHistIdx] || "";
        }
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (state.terminalHistIdx < state.terminalHistory.length - 1) {
          state.terminalHistIdx++;
          el.terminalInput.value = state.terminalHistory[state.terminalHistIdx] || "";
        } else {
          state.terminalHistIdx = state.terminalHistory.length;
          el.terminalInput.value = "";
        }
      }
    });

    // Panneau Agent
    $("btn-agent-history").addEventListener("click", () => toggleSidebarPanel("history"));
    $("btn-agent-search").addEventListener("click", () => {
      $("agent-search-bar").classList.toggle("hidden");
      $("agent-search-input").focus();
    });
    $("btn-agent-search-close").addEventListener("click", () => {
      $("agent-search-bar").classList.add("hidden");
      $("agent-search-input").value = "";
      renderAllMessages();
    });
    $("agent-search-input").addEventListener("input", () => {
      const q = $("agent-search-input").value.toLowerCase();
      document.querySelectorAll("#agent-messages > div").forEach((node) => {
        node.style.display = !q || node.textContent.toLowerCase().includes(q) ? "" : "none";
      });
    });

    $("btn-agent-more").addEventListener("click", (e) => {
      e.stopPropagation();
      $("agent-more-menu").classList.toggle("hidden");
    });
    $("btn-clear-chat").addEventListener("click", () => newConversation());
    $("btn-export-chat").addEventListener("click", () => {
      const md = state.messages.map((m) => `### ${m.role === "user" ? "David" : "Qwen 4"}\n\n${m.content}`).join("\n\n---\n\n");
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${state.convId}.md`;
      a.click();
    });

    $("btn-new-chat").addEventListener("click", newConversation);
    $("btn-close-agent").addEventListener("click", () => handleMenuAction("toggle-agent"));

    $("btn-attach-file").addEventListener("click", async () => {
      const tab = getActiveTab();
      if (tab && !state.includeActiveFile) {
        state.includeActiveFile = true;
        renderContextChips();
        return;
      }
      const p = window.prompt("Chemin du fichier à joindre au message :", state.workspace + "\\");
      if (!p) return;
      try {
        const data = await apiFetch("/api/fs/read?path=" + encodeURIComponent(p));
        state.attachedFiles.push({ path: data.path, name: data.name, content: data.content });
        renderContextChips();
      } catch (err) {
        appendOutput("[Pièce jointe] " + err.message);
      }
    });

    el.btnSendAgent.addEventListener("click", () => sendAgentMessage());
    el.btnStopAgent.addEventListener("click", () => state.abortController?.abort());

    el.agentInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendAgentMessage();
      }
    });

    el.agentInput.addEventListener("input", () => {
      const val = el.agentInput.value;
      if (val.endsWith("/")) {
        const cmds = [
          { cmd: "/plan", desc: "Établir un plan étape par étape" },
          { cmd: "/expliquer", desc: "Expliquer le fichier ouvert" },
          { cmd: "/corriger", desc: "Trouver et corriger les erreurs" },
          { cmd: "/executer", desc: "Exécuter le fichier actif (F5)" },
          { cmd: "/nouveau", desc: "Démarrer une nouvelle conversation" },
        ];
        el.slashPopup.innerHTML = cmds
          .map((c) => `<div class="popup-item" data-insert="${c.cmd} "><strong>${c.cmd}</strong><span>${c.desc}</span></div>`)
          .join("");
        el.slashPopup.classList.remove("hidden");
      } else if (val.endsWith("@")) {
        const tab = getActiveTab();
        const items = [];
        if (tab) items.push({ name: tab.name, path: tab.path });
        state.fsEntries.slice(0, 12).forEach((f) => items.push({ name: f.name, path: f.path }));
        el.slashPopup.innerHTML = items
          .map((it) => `<div class="popup-item" data-insert="${escapeHtml(it.path)} "><strong>@${escapeHtml(it.name)}</strong><span>fichier</span></div>`)
          .join("");
        el.slashPopup.classList.remove("hidden");
      } else {
        el.slashPopup.classList.add("hidden");
      }

      el.slashPopup.querySelectorAll("[data-insert]").forEach((row) => {
        row.addEventListener("click", () => {
          el.agentInput.value = el.agentInput.value.slice(0, -1) + row.dataset.insert;
          el.slashPopup.classList.add("hidden");
          el.agentInput.focus();
        });
      });
    });

    $("status-cursor").addEventListener("click", () => handleMenuAction("goto-line"));
    $("modal-close").addEventListener("click", closeModal);
    el.modalBackdrop.addEventListener("click", (e) => {
      if (e.target === el.modalBackdrop) closeModal();
    });
  }

  /* ==================== INITIALISATION ==================== */
  async function init() {
    initResizers();
    bindEvents();
    renderAllMessages();

    try {
      const st = await apiFetch("/api/status");
      state.workspace = st.default_workspace || state.workspace;
      state.cwd = state.workspace;
      state.fsCurrentPath = state.workspace;
      if ($("status-user") && st.user) $("status-user").textContent = "👤 " + st.user + " (" + (st.os || "Local") + ")";
      if (el.terminalPrompt) el.terminalPrompt.textContent = (st.os === "Windows" ? "PS " + state.cwd + ">" : state.cwd + " $");
      state.favorites = st.favorites || [];
      state.models = st.models && st.models.length ? st.models : state.models;
      state.activeModel = st.active_model || state.activeModel;
      state.ollamaOk = Boolean(st.ollama_ok);

      el.statusWorkspace.textContent = state.workspace.split(/[\\/]/).pop() || "Projet Local";
      el.statusOllama.textContent = state.ollamaOk ? "● Qwen 4 (Prêt)" : "○ Ollama hors-ligne";
      el.statusOllama.style.color = state.ollamaOk ? "#bbf7d0" : "#fecaca";

      // Peupler le sélecteur Agent / Chat avec les modèles locaux disponibles (Rapide 2B + Qwen 4 35B Complet + autres)
      const sel = el.agentModeModel;
      const fmtLabel = (m) => {
        if (m.startsWith("antigravity-secours-qwen4")) return "Qwen 4 35B Complet";
        if (m.includes("Qwen4-35B")) return "Qwen 4 35B GGUF";
        if (m.includes("qwen3.5-abliterated:2b")) return "Qwen Turbo 2B (Instantané)";
        if (m.includes("qwen3.5-abliterated:latest")) return "Qwen 3.5 Complet";
        return m;
      };
      sel.innerHTML = `
        <option value="agent|${escapeHtml(state.activeModel)}">Agent • ${escapeHtml(fmtLabel(state.activeModel))}</option>
        <option value="chat|${escapeHtml(state.activeModel)}">Chat • ${escapeHtml(fmtLabel(state.activeModel))}</option>
      `;
      const qwen4Full = state.models.find((m) => m.startsWith("antigravity-secours-qwen4"));
      if (qwen4Full && qwen4Full !== state.activeModel) {
        sel.innerHTML += `<option value="agent|${escapeHtml(qwen4Full)}">Agent • Qwen 4 35B Complet</option>`;
        sel.innerHTML += `<option value="chat|${escapeHtml(qwen4Full)}">Chat • Qwen 4 35B Complet</option>`;
      }
      state.models
        .filter((m) => m !== state.activeModel && m !== qwen4Full)
        .slice(0, 6)
        .forEach((m) => {
          sel.innerHTML += `<option value="agent|${escapeHtml(m)}">Agent (${escapeHtml(fmtLabel(m))})</option>`;
        });

      // Remplir l'onglet Ports
      el.portsList.innerHTML = "";
      (st.ports || []).forEach((p) => {
        const r = document.createElement("div");
        r.className = "port-row";
        r.innerHTML = `<strong>:${p.port}</strong><span>${escapeHtml(p.label)}</span><span style="margin-left:auto;color:${p.active ? "#16a34a" : "#94a3b8"}">${p.active ? "● Actif" : "○ Arrêté"}</span>`;
        el.portsList.appendChild(r);
      });

      await loadDir(state.workspace);
      if (st.default_file) {
        await openFile(st.default_file, 241);
      } else {
        createUntitledTab();
      }
    } catch (err) {
      el.statusOllama.textContent = "○ Serveur indisponible";
      createUntitledTab();
      appendOutput("[Initialisation] " + err.message);
    }
  }

  init();
})();
