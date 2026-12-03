// Adds a copy button above every code block. Without this script, blocks have no button.
const COPY_LABEL = "Copy";
/** How long a button shows what happened before it reads "Copy" again. */
const RESULT_SHOWN_MS = 2500;

// A screen reader is told the result here, because a changed button label is not announced.
const copyStatus = document.createElement("p");
copyStatus.className = "visually-hidden";
copyStatus.setAttribute("role", "status");
document.body.append(copyStatus);

for (const panel of document.querySelectorAll("pre.panel")) {
  addCopyButton(panel);
}

function addCopyButton(panel) {
  const frame = document.createElement("div");
  frame.className = "copyable";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy";
  button.textContent = COPY_LABEL;
  panel.before(frame);
  frame.append(button, panel);

  let resetTimer;
  button.addEventListener("click", async () => {
    const result = await copyCode(panel.querySelector("code"));
    button.textContent = result;
    copyStatus.textContent = result;
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      button.textContent = COPY_LABEL;
      copyStatus.textContent = "";
    }, RESULT_SHOWN_MS);
  });
}

/** Puts the code on the clipboard, or selects it when the browser refuses. Returns what to tell the reader. */
async function copyCode(code) {
  try {
    await navigator.clipboard.writeText(code.textContent);
    return "Copied";
  } catch {
    getSelection().selectAllChildren(code);
    return "Not copied: the code is selected";
  }
}
