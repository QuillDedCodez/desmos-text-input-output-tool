(() => {
  const errorMessage = (err) => (err && err.message) || String(err);

  // Inject the page-context bridge. It must run in the page world to reach Calc/Notebook.
  const script = document.createElement("script");
  script.src = browser.runtime.getURL("injected.js");
  script.onload = function () { this.remove(); };
  (document.head || document.documentElement).appendChild(script);

  let exportResult = { ok: false, error: "Desmos bridge is not ready yet - reload the page" };
  let importResult = { ok: false, error: "Desmos bridge did not respond" };

  window.addEventListener("getStateResult", (event) => { exportResult = event.detail; });
  window.addEventListener("setStateResult", (event) => { importResult = event.detail; });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message) return;

    if (message.message === "export") {
      exportResult = { ok: false, error: "Desmos bridge did not respond" };
      window.dispatchEvent(new CustomEvent("execPageFuncExport"));
      if (!exportResult || !exportResult.ok) {
        sendResponse({ ok: false, error: (exportResult && exportResult.error) || "Export failed" });
        return;
      }
      try {
        sendResponse({ ok: true, state: JSON.stringify(exportResult.state, null, 2) });
      } catch (err) {
        sendResponse({ ok: false, error: errorMessage(err) });
      }
      return;
    }

    if (message.message === "import") {
      let state;
      try {
        state = JSON.parse(message.state_json);
      } catch (err) {
        sendResponse({ ok: false, error: "Invalid JSON: " + errorMessage(err) });
        return;
      }

      importResult = { ok: false, error: "Desmos bridge did not respond" };
      try {
        // Firefox content scripts need cloneInto before passing an object to page events.
        const detail = typeof cloneInto !== "undefined" ? cloneInto(state, document.defaultView) : state;
        window.dispatchEvent(new CustomEvent("execPageFuncImport", { detail }));
      } catch (err) {
        sendResponse({ ok: false, error: errorMessage(err) });
        return;
      }
      sendResponse(importResult && typeof importResult === "object"
        ? importResult
        : { ok: false, error: "Import failed" });
    }
  });
})();
