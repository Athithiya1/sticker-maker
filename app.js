"use strict";

const dropZone       = document.getElementById("drop-zone");
const fileInput      = document.getElementById("file-input");
const fileQueue      = document.getElementById("file-queue");
const queueLabel     = document.getElementById("queue-label");
const queueList      = document.getElementById("queue-list");
const clearBtn       = document.getElementById("clear-btn");
const addMoreBtn     = document.getElementById("add-more-btn");
const progressWrap   = document.getElementById("progress-wrap");
const progressFill   = document.getElementById("progress-fill");
const progressLabel  = document.getElementById("progress-label");
const splitBtn       = document.getElementById("split-btn");
const spinner        = document.getElementById("spinner");
const statusEl       = document.getElementById("status");
const resultsSection = document.getElementById("results-section");
const resultsBadge   = document.getElementById("results-badge");
const resultsContainer = document.getElementById("results-container");
const downloadZipBtn = document.getElementById("download-zip-btn");

let files = [];          // File objects in queue
let allCrops = [];       // {filename, index, b64} — collected across all files

// ── Drag & drop ──────────────────────────────────────────────────────────────
dropZone.addEventListener("dragover", e => { e.preventDefault(); dropZone.classList.add("drag-over"); });
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
dropZone.addEventListener("drop", e => {
  e.preventDefault();
  dropZone.classList.remove("drag-over");
  addFiles([...e.dataTransfer.files]);
});

fileInput.addEventListener("change", () => {
  addFiles([...fileInput.files]);
  fileInput.value = "";
});

addMoreBtn.addEventListener("click", () => fileInput.click());
clearBtn.addEventListener("click", () => { files = []; renderQueue(); });

// ── File management ───────────────────────────────────────────────────────────
function addFiles(newFiles) {
  for (const f of newFiles) {
    if (!f.type.match(/image\/(jpeg|png)/)) continue;
    if (!files.find(x => x.name === f.name && x.size === f.size)) files.push(f);
  }
  renderQueue();
}

function removeFile(index) {
  files.splice(index, 1);
  renderQueue();
}

function renderQueue() {
  splitBtn.disabled = files.length === 0;
  if (files.length === 0) {
    fileQueue.style.display = "none";
    return;
  }
  fileQueue.style.display = "block";
  queueLabel.textContent = `${files.length} file${files.length !== 1 ? "s" : ""} selected`;
  queueList.innerHTML = "";
  files.forEach((f, i) => {
    const li = document.createElement("li");
    li.className = "queue-item";
    li.dataset.index = i;
    const thumb = document.createElement("img");
    thumb.className = "q-thumb";
    thumb.src = URL.createObjectURL(f);
    const name = document.createElement("span");
    name.className = "q-name";
    name.textContent = f.name;
    const size = document.createElement("span");
    size.className = "q-size";
    size.textContent = `${(f.size / 1024).toFixed(0)} KB`;
    const status = document.createElement("span");
    status.className = "q-status waiting";
    status.textContent = "Waiting";
    status.id = `status-${i}`;
    const remove = document.createElement("button");
    remove.className = "q-remove";
    remove.textContent = "✕";
    remove.addEventListener("click", () => removeFile(i));
    li.append(thumb, name, size, status, remove);
    queueList.appendChild(li);
  });
}

function setItemStatus(i, type, text) {
  const el = document.getElementById(`status-${i}`);
  if (!el) return;
  el.className = `q-status ${type}`;
  el.textContent = text;
}

// ── Split all ─────────────────────────────────────────────────────────────────
splitBtn.addEventListener("click", async () => {
  if (!files.length) return;
  setBusy(true);
  allCrops = [];
  resultsSection.style.display = "none";
  resultsContainer.innerHTML = "";
  setStatus("");
  progressWrap.style.display = "block";

  let totalCrops = 0;

  for (let i = 0; i < files.length; i++) {
    setProgress(i, files.length, `Processing ${files[i].name}…`);
    setItemStatus(i, "running", "Processing…");

    const form = new FormData();
    form.append("image", files[i]);

    try {
      const res = await fetch("/split", { method: "POST", body: form });
      const data = await res.json();

      if (!res.ok || data.error) {
        setItemStatus(i, "error", "Failed");
        appendGroupError(files[i].name, data.error || "Unknown error");
        continue;
      }

      const count = data.count || 0;
      setItemStatus(i, "done", `${count} sticker${count !== 1 ? "s" : ""}`);
      totalCrops += count;

      (data.crops || []).forEach((b64, j) => {
        allCrops.push({ filename: files[i].name, index: j + 1, b64 });
      });

      appendGroup(files[i].name, data);
    } catch (err) {
      setItemStatus(i, "error", "Error");
      appendGroupError(files[i].name, "Network error — is the server running?");
    }
  }

  setProgress(files.length, files.length, "Done");
  setBusy(false);

  if (totalCrops > 0) {
    resultsSection.style.display = "block";
    resultsBadge.textContent = `${totalCrops} sticker${totalCrops !== 1 ? "s" : ""}`;
    setStatus(`Done — ${totalCrops} sticker${totalCrops !== 1 ? "s" : ""} from ${files.length} sheet${files.length !== 1 ? "s" : ""}.`);
  } else {
    setStatus("No stickers found in any of the uploaded sheets.", true);
  }
});

// ── Render per-file group ─────────────────────────────────────────────────────
function appendGroup(filename, { crops, preview, count }) {
  resultsSection.style.display = "block";

  const group = document.createElement("div");
  group.className = "result-group";

  const header = document.createElement("div");
  header.className = "group-header";
  header.innerHTML = `<h3>${escHtml(filename)}</h3><span class="group-count">${count} sticker${count !== 1 ? "s" : ""}</span>`;
  group.appendChild(header);

  if (preview) {
    const aw = document.createElement("div");
    aw.className = "annotated-wrap";
    aw.innerHTML = `<p>Detected regions</p><img src="data:image/jpeg;base64,${preview}" alt="Annotated">`;
    group.appendChild(aw);
  }

  if (!count) {
    const msg = document.createElement("div");
    msg.className = "no-crops-msg";
    msg.textContent = "No stickers detected in this sheet.";
    group.appendChild(msg);
  } else {
    const grid = document.createElement("div");
    grid.className = "crops-grid";
    crops.forEach((b64, i) => {
      const src = `data:image/jpeg;base64,${b64}`;
      const card = document.createElement("div");
      card.className = "crop-card";
      card.innerHTML = `
        <img src="${src}" alt="Sticker ${i + 1}" loading="lazy">
        <footer>
          <span>#${i + 1}</span>
          <button class="btn btn-sm btn-success" data-src="${src}" data-name="${escHtml(filename.replace(/\.[^.]+$/, ""))}_${i + 1}.jpg">↓</button>
        </footer>`;
      grid.appendChild(card);
    });
    grid.querySelectorAll("[data-src]").forEach(btn => {
      btn.addEventListener("click", () => downloadImage(btn.dataset.src, btn.dataset.name));
    });
    group.appendChild(grid);
  }

  resultsContainer.appendChild(group);
}

function appendGroupError(filename, msg) {
  resultsSection.style.display = "block";
  const group = document.createElement("div");
  group.className = "result-group";
  group.innerHTML = `
    <div class="group-header"><h3>${escHtml(filename)}</h3></div>
    <div class="no-crops-msg" style="color:var(--danger)">Error: ${escHtml(msg)}</div>`;
  resultsContainer.appendChild(group);
}

// ── ZIP download ──────────────────────────────────────────────────────────────
downloadZipBtn.addEventListener("click", async () => {
  if (!allCrops.length) return;
  downloadZipBtn.textContent = "Zipping…";
  downloadZipBtn.disabled = true;

  const zip = new JSZip();
  allCrops.forEach(({ filename, index, b64 }) => {
    const base = filename.replace(/\.[^.]+$/, "");
    zip.file(`${base}_sticker_${index}.jpg`, b64, { base64: true });
  });

  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "stickers.zip";
  a.click();
  URL.revokeObjectURL(url);

  downloadZipBtn.textContent = "⬇ Download all as ZIP";
  downloadZipBtn.disabled = false;
});

// ── Helpers ───────────────────────────────────────────────────────────────────
function downloadImage(src, filename) {
  const a = document.createElement("a");
  a.href = src;
  a.download = filename;
  a.click();
}

function setProgress(done, total, label) {
  progressFill.style.width = total ? `${Math.round((done / total) * 100)}%` : "0%";
  progressLabel.textContent = label;
}

function setBusy(busy) {
  splitBtn.disabled = busy;
  spinner.style.display = busy ? "block" : "none";
  splitBtn.querySelector(".btn-label").textContent = busy ? "Splitting…" : "Split Images";
}

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.className = isError ? "error" : "";
}

function escHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
