(() => {
  const errorMessage = (err) => (err && err.message) || String(err);
  const isUsable = (api) => api && typeof api.getState === "function" && typeof api.setState === "function";

  // Notebook pages expose Notebook instead of Calc; other tools keep using Calc.
  function getRuntime() {
    const notebook = typeof Notebook !== "undefined" ? Notebook : null;
    const calc = typeof Calc !== "undefined" ? Calc : null;
    const onNotebook = location.pathname.indexOf("/notebook") === 0;

    if (onNotebook && isUsable(notebook)) return { api: notebook, notebook: true };
    if (isUsable(calc)) return { api: calc, notebook: false };
    if (isUsable(notebook)) return { api: notebook, notebook: true };
    return null;
  }

  window.addEventListener("execPageFuncExport", () => {
    try {
      const runtime = getRuntime();
      if (!runtime) throw new Error("No supported Desmos calculator found on this page");
      window.dispatchEvent(new CustomEvent("getStateResult", {
        detail: { ok: true, state: runtime.api.getState() },
      }));
    } catch (err) {
      window.dispatchEvent(new CustomEvent("getStateResult", {
        detail: { ok: false, error: errorMessage(err) },
      }));
    }
  });

  window.addEventListener("execPageFuncImport", (event) => {
    try {
      const runtime = getRuntime();
      if (!runtime) throw new Error("No supported Desmos calculator found on this page");
      if (runtime.notebook) {
        // Keep Save enabled after loading an exported notebook into a scratch tab.
        runtime.api.setState(event.detail, { forceUnsavedChanges: true });
      } else {
        runtime.api.setState(event.detail);
      }
      window.dispatchEvent(new CustomEvent("setStateResult", { detail: { ok: true } }));
    } catch (err) {
      window.dispatchEvent(new CustomEvent("setStateResult", {
        detail: { ok: false, error: errorMessage(err) },
      }));
    }
  });

  function isNotebookState(value) {
    return Boolean(
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      typeof value.version === "number" &&
      value.cells &&
      typeof value.cells === "object" &&
      !Array.isArray(value.cells) &&
      value.doc &&
      typeof value.doc === "object" &&
      !Array.isArray(value.doc)
    );
  }

  function showToast(message, isError = false) {
    if (!document.body) return;
    const existing = document.getElementById("desmos-tio-toast");
    if (existing) existing.remove();

    const toast = document.createElement("div");
    toast.id = "desmos-tio-toast";
    toast.textContent = message;
    Object.assign(toast.style, {
      position: "fixed",
      bottom: "16px",
      right: "16px",
      zIndex: "999999",
      padding: "8px 14px",
      borderRadius: "6px",
      background: isError ? "#c0392b" : "#1f7a4c",
      color: "#fff",
      fontFamily: "system-ui, -apple-system, sans-serif",
      fontSize: "13px",
      fontWeight: "500",
      boxShadow: "0 4px 12px rgba(0, 0, 0, 0.25)",
      pointerEvents: "none",
      opacity: "1",
      transition: "opacity 0.25s ease",
    });
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = "0";
      setTimeout(() => toast.remove(), 250);
    }, 2200);
  }

  // Replicate calculator direct-paste import for Notebook JSON states.
  window.addEventListener("paste", (event) => {
    const runtime = getRuntime();
    if (!runtime || !runtime.notebook) return;

    const target = event.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

    const raw = event.clipboardData && event.clipboardData.getData("text/plain");
    if (!raw) return;

    const trimmed = raw.trim();
    if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return;

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return;
    }

    if (!isNotebookState(parsed)) return;

    event.preventDefault();
    event.stopPropagation();

    try {
      runtime.api.setState(parsed, { forceUnsavedChanges: true });
      showToast("✓ Notebook JSON imported");
    } catch (err) {
      showToast("✗ Import failed: " + errorMessage(err), true);
    }
  }, true);
})();
