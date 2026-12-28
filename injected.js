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
})();
