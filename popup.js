const editor = ace.edit("editor");
editor.setTheme("ace/theme/chrome"); // light theme
editor.getSession().setMode("ace/mode/json");
editor.setOptions({
    fontSize: "13px",
    showPrintMargin: false,
});

const btnImport = document.getElementById("btn_import");
const btnExport = document.getElementById("btn_export");
const btnCopy = document.getElementById("btn_copy");
const btnDownload = document.getElementById("btn_download");
const btnFormat = document.getElementById("btn_format");
const btnClear = document.getElementById("btn_clear");
const fileInput = document.getElementById("file_input");
const feedback = document.getElementById("feedback");
const charCount = document.getElementById("char_count");

let activeTab = null;
let onDesmosPage = false;

btnImport.disabled = true;
btnExport.disabled = true;

function errorText(err) {
    const msg = (err && err.message) || String(err);
    if (/Receiving end does not exist|Could not establish connection/i.test(msg)) {
        return msg + " - reload the Desmos tab after installing the extension";
    }
    return msg;
}

function isValidJson(str) {
    try { JSON.parse(str); return true; } catch { return false; }
}

function isNotebookState(data) {
    return Boolean(
        data &&
        typeof data === "object" &&
        !Array.isArray(data) &&
        data.cells &&
        typeof data.cells === "object" &&
        !Array.isArray(data.cells) &&
        data.doc &&
        typeof data.doc === "object" &&
        Array.isArray(data.doc.content)
    );
}

function escapeHtmlAttr(str) {
    return str
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

// Wrap notebook JSON in Desmos Notebook's native ProseMirror clipboard format
// so pasting directly into any desmos.com/notebook tab works without the extension.
function buildNotebookClipboardHtml(state) {
    const payload = JSON.stringify({
        type: "application/desmos-notebook+json",
        data: {
            slice: {
                content: state.doc.content,
                openStart: 0,
                openEnd: 0,
            },
            cells: state.cells,
        },
    });
    return `<div data-dcg-clipboard-format="dcg-notebook-slice" data-dcg-clipboard-payload="${escapeHtmlAttr(payload)}"></div>`;
}

function setFeedback(msg, isError = false) {
    feedback.textContent = msg;
    feedback.style.color = isError ? "#e74c3c" : "#2ecc71";
}

function updateStats() {
    const val = editor.getValue();
    charCount.textContent = `${val.length} chars`;
    if (val.length === 0) {
        btnImport.disabled = true;
        setFeedback("");
    } else if (isValidJson(val)) {
        btnImport.disabled = !onDesmosPage;
        setFeedback("✓ Valid JSON");
    } else {
        btnImport.disabled = true;
        setFeedback("✗ Invalid JSON — check syntax", true);
    }
}

function checkTab() {
    browser.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
        activeTab = tabs[0] || null;
        const url = activeTab && activeTab.url;
        onDesmosPage = !!(url && url.includes("desmos.com"));
        btnExport.disabled = !onDesmosPage;
        updateStats();
        if (!onDesmosPage) setFeedback("Not on Desmos page", true);
    }).catch((err) => {
        setFeedback("✗ " + errorText(err), true);
    });
}

editor.getSession().on("change", updateStats);

function sendToActiveTab(message) {
    if (!activeTab) return Promise.reject(new Error("No active tab"));
    return Promise.resolve(browser.tabs.sendMessage(activeTab.id, message));
}

// Export
btnExport.addEventListener("click", () => {
    setFeedback("Exporting...");
    sendToActiveTab({ message: "export" }).then((response) => {
        if (!response || !response.ok) throw new Error((response && response.error) || "Export failed");
        editor.setValue(response.state, -1);
        setFeedback("✓ Exported");
    }).catch((err) => {
        setFeedback("✗ " + errorText(err), true);
    });
});

// Import
btnImport.addEventListener("click", () => {
    const state_json = editor.getValue();
    setFeedback("Importing...");
    sendToActiveTab({ message: "import", state_json }).then((response) => {
        if (!response || !response.ok) throw new Error((response && response.error) || "Import failed");
        setFeedback("✓ Imported");
    }).catch((err) => {
        setFeedback("✗ " + errorText(err), true);
    });
});

// Copy to clipboard
btnCopy.addEventListener("click", async () => {
    const val = editor.getValue();
    try {
        let parsed = null;
        try { parsed = JSON.parse(val); } catch { /* plain text copy */ }

        if (isNotebookState(parsed) && typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
            const html = buildNotebookClipboardHtml(parsed);
            await navigator.clipboard.write([
                new ClipboardItem({
                    "text/plain": new Blob([val], { type: "text/plain" }),
                    "text/html": new Blob([html], { type: "text/html" }),
                }),
            ]);
            setFeedback("✓ Copied (JSON + Notebook)");
        } else {
            await navigator.clipboard.writeText(val);
            setFeedback("✓ Copied to clipboard");
        }
    } catch (err) {
        // Fall back to plain text copy if multi-type clipboard write fails.
        navigator.clipboard.writeText(val).then(() => {
            setFeedback("✓ Copied to clipboard");
        }).catch(() => {
            setFeedback("✗ " + errorText(err), true);
        });
    }
});

// Download as .json file
btnDownload.addEventListener("click", () => {
    const val = editor.getValue();
    if (!val) return setFeedback("✗ Nothing to download", true);
    let filename = "desmos-graph.json";
    try {
        const data = JSON.parse(val);
        if (isNotebookState(data)) filename = "desmos-notebook.json";
    } catch { /* keep default filename for non-JSON text */ }
    const blob = new Blob([val], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback("✓ Downloaded");
});

// Format/prettify JSON
btnFormat.addEventListener("click", () => {
    const val = editor.getValue();
    if (isValidJson(val)) {
        editor.setValue(JSON.stringify(JSON.parse(val), null, 2), -1);
        setFeedback("✓ Formatted");
    } else {
        setFeedback("✗ Cannot format invalid JSON", true);
    }
});

// Clear editor
btnClear.addEventListener("click", () => {
    editor.setValue("", -1);
    setFeedback("✓ Cleared");
});

// Load from file
fileInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        editor.setValue(e.target.result, -1);
        setFeedback("✓ File loaded");
    };
    reader.readAsText(file);
});

window.addEventListener("load", () => {
    // Removed automatic focus to prevent Firefox popup issues
    // Focus will happen on first user interaction
});

// Focus editor on first click anywhere in popup
let focused = false;
document.addEventListener("click", () => {
    if (!focused) {
        editor.focus();
        focused = true;
    }
});

// Keyboard shortcuts
document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.key === "e") { e.preventDefault(); btnExport.click(); }
    if (e.ctrlKey && e.key === "i") { e.preventDefault(); if (!btnImport.disabled) btnImport.click(); }
});

window.addEventListener("load", checkTab);
browser.tabs.onActivated.addListener(checkTab);
browser.tabs.onUpdated.addListener(checkTab);
