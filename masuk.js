/* ============================================================
   masuk.js — Input Saldo Masuk Bulan Ini
   Baris yang disimpan di sini akan otomatis ditambahkan secara
   PERMANEN ke Master Data (localStorage), setelah dicek:
     1) semua kolom wajib terisi lengkap
     2) tidak ada bentrok Kode+Tanggal (internal maupun dgn Master Data)
   Rp/Kg SELALU dihitung otomatis (Rupiah ÷ Kg), tidak diketik manual.
   ============================================================ */

// Kolom yang wajib diisi user (Rp/Kg tidak termasuk — itu hasil hitungan).
const INPUT_FIELDS = ["tgl", "kode", "deskripsi", "ljr", "kg", "rupiah"];

let rows = [emptyRow(), emptyRow(), emptyRow()];

const tbody = document.getElementById("masukTbody");
const tfoot = document.getElementById("masukTfoot");

function render() {
  tbody.innerHTML = "";
  rows.forEach((row, i) => tbody.appendChild(buildRowEl(row, i)));
  renderTotalsRow(tfoot, rows, { labelColspan: 3, hasActionsCol: true });
  refreshRowStatus();
}

function buildRowEl(row, index) {
  const tr = document.createElement("tr");
  tr.dataset.rowIndex = String(index);

  FIELDS.forEach((field) => {
    const td = document.createElement("td");
    td.dataset.field = field;

    if (field === "rpKg") {
      td.className = "cell-computed";
      td.title = "Otomatis dihitung: Rupiah ÷ Kg";
      td.textContent = fmtNum(hitungRpPerKg(row.rupiah, row.kg), 4);
      tr.appendChild(td);
      return;
    }

    td.contentEditable = "true";
    td.textContent = row[field] ?? "";
    td.addEventListener("blur", () => {
      const val = td.textContent.trim();
      if (field === "tgl") {
        row.tgl = normalizeDateToISO(val);
        td.textContent = row.tgl;
      } else {
        row[field] = NUMERIC_FIELDS.includes(field) && val !== ""
          ? String(parseNumberSmart(val))
          : val;
      }
      if (field === "kg" || field === "rupiah") updateRpKgCell(tr, row);
      renderTotalsRow(tfoot, rows, { labelColspan: 3, hasActionsCol: true });
      refreshRowStatus();
    });
    td.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); td.blur(); focusNextRow(index, field); }
    });
    tr.appendChild(td);
  });

  const tdAction = document.createElement("td");
  tdAction.className = "col-actions";
  const delBtn = document.createElement("button");
  delBtn.className = "row-del";
  delBtn.innerHTML = "&times;";
  delBtn.title = "Hapus baris";
  delBtn.addEventListener("click", () => { rows.splice(index, 1); render(); });
  tdAction.appendChild(delBtn);
  tr.appendChild(tdAction);

  return tr;
}

function updateRpKgCell(tr, row) {
  const autoRpKg = hitungRpPerKg(row.rupiah, row.kg);
  row.rpKg = String(autoRpKg);
  const cell = tr.querySelector('td[data-field="rpKg"]');
  if (cell) cell.textContent = fmtNum(autoRpKg, 4);
}

function focusNextRow(index, field) {
  const nextRowIdx = index + 1;
  if (nextRowIdx >= rows.length) { rows.push(emptyRow()); render(); }
  const nextRow = tbody.querySelector(`tr[data-row-index="${nextRowIdx}"]`);
  if (nextRow) {
    const cell = nextRow.querySelector(`td[data-field="${field}"]`);
    if (cell) { cell.focus(); placeCaretAtEnd(cell); }
  }
}

function placeCaretAtEnd(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

/* Highlight real-time:
   - row-duplicate (merah): kode+tgl sudah ada di Master Data
   - row-incomplete (kuning): baris sudah mulai diisi tapi ada kolom wajib kosong */
function refreshRowStatus() {
  const master = loadMasterData();
  const masterKeys = new Set(master.filter((r) => r.kode && r.tgl).map(dupKey));

  tbody.querySelectorAll("tr").forEach((tr) => {
    const idx = Number(tr.dataset.rowIndex);
    const row = rows[idx];
    if (!row) return;

    const isDup = row.kode && row.tgl && masterKeys.has(dupKey(row));
    tr.classList.toggle("row-duplicate", !!isDup);

    const started = INPUT_FIELDS.some((f) => String(row[f] ?? "").trim() !== "");
    const incomplete = started && INPUT_FIELDS.some((f) => String(row[f] ?? "").trim() === "");
    tr.classList.toggle("row-incomplete", !!incomplete);
  });
}

function getCleanRows() {
  return rows.filter((r) => INPUT_FIELDS.some((f) => String(r[f] ?? "").trim() !== ""));
}

/* ---------------- Paste dari Excel (5 kolom, tanpa Rp/Kg) ---------------- */
attachExcelPaste({
  tbody,
  fields: INPUT_FIELDS,
  getRowCount: () => rows.length,
  addRow: (rowData) => { rows.push(rowData); render(); },
  setCell: (rowIndex, field, value) => {
    if (!rows[rowIndex]) rows[rowIndex] = emptyRow();
    rows[rowIndex][field] = value;
    const cell = tbody.querySelector(`tr[data-row-index="${rowIndex}"] td[data-field="${field}"]`);
    if (cell) cell.textContent = value;
  },
  onDone: () => {
    // hitung ulang semua Rp/Kg setelah paste selesai (bukan per sel, biar tidak lag)
    rows.forEach((row, idx) => {
      row.rpKg = String(hitungRpPerKg(row.rupiah, row.kg));
      const cell = tbody.querySelector(`tr[data-row-index="${idx}"] td[data-field="rpKg"]`);
      if (cell) cell.textContent = fmtNum(parseNumberSmart(row.rpKg), 4);
    });
    renderTotalsRow(tfoot, rows, { labelColspan: 3, hasActionsCol: true });
    refreshRowStatus();
  },
});

/* ---------------- Toolbar actions ---------------- */
document.getElementById("btnAddRow").addEventListener("click", () => {
  rows.push(emptyRow());
  render();
});

document.getElementById("btnClearForm").addEventListener("click", () => {
  if (!confirm("Kosongkan semua baris input di halaman ini? (Master Data tidak terpengaruh)")) return;
  rows = [emptyRow()];
  render();
});

document.getElementById("btnSubmit").addEventListener("click", () => {
  const cleaned = getCleanRows();
  if (cleaned.length === 0) {
    showToast("Belum ada data untuk disimpan", "err");
    return;
  }

  // 1) Cek kelengkapan — semua kolom wajib harus terisi
  const incomplete = findIncompleteRows(cleaned, INPUT_FIELDS);
  if (incomplete.length > 0) {
    const list = incomplete.map((r) => r.kode || "(kode kosong)").join(", ");
    showToast(`Ada baris belum lengkap — semua kolom (Tgl, Kode, Deskripsi, Ljr, Kg, Rupiah) wajib diisi: ${list}`, "err");
    refreshRowStatus();
    return;
  }

  // 2) Cek dobel ANTAR baris input ini sendiri
  const internalDupes = findInternalDuplicates(cleaned);
  // 3) Cek bentrok dengan Master Data yang sudah ada
  const master = loadMasterData();
  const masterDupes = findDuplicatesAgainst(cleaned, master);

  const allDupes = [...internalDupes, ...masterDupes];
  if (allDupes.length > 0) {
    const list = allDupes.map((d) => `${d.kode} @ ${d.tgl}`).join(", ");
    showToast(`Gagal simpan — Kode+Tgl sudah ada: ${list}`, "err");
    refreshRowStatus();
    return;
  }

  // Rp/Kg final dihitung ulang sesaat sebelum disimpan (jaga-jaga konsisten)
  const finalRows = cleaned.map((r) => ({ ...r, rpKg: String(hitungRpPerKg(r.rupiah, r.kg)) }));
  const updatedMaster = [...master, ...finalRows];
  saveMasterData(updatedMaster);

  rows = [emptyRow()];
  render();
  document.getElementById("masterCount").textContent = updatedMaster.length.toLocaleString("id-ID");
  showToast(`${finalRows.length} baris berhasil disimpan ke Master Data`, "ok");
});

document.getElementById("masterCount").textContent = loadMasterData().length.toLocaleString("id-ID");

render();
