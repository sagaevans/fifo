/* ============================================================
   admin.js — Kelola Master Data (riwayat barang masuk)
   Halaman ini EDIT & HAPUS saja — tidak bisa tambah baris manual.
   Baris baru masuk lewat halaman Saldo Masuk.
   Rp/Kg SELALU dihitung otomatis (Rupiah ÷ Kg), tidak bisa diketik.
   ============================================================ */

// Kolom yang benar-benar bisa diedit manual (Rp/Kg tidak termasuk,
// karena itu murni hasil hitungan Rupiah ÷ Kg).
const EDITABLE_FIELDS = ["tgl", "kode", "deskripsi", "ljr", "kg", "rupiah"];

let rows = loadMasterData();
if (rows.length === 0) rows = [emptyRow(), emptyRow(), emptyRow()];
rows.forEach((r) => {
  if (r.tgl) r.tgl = normalizeDateToISO(r.tgl);
  r.rpKg = String(hitungRpPerKg(r.rupiah, r.kg));
});

const tbody = document.getElementById("masterTbody");
const tfoot = document.getElementById("masterTfoot");

function render() {
  tbody.innerHTML = "";
  rows.forEach((row, i) => {
    tbody.appendChild(buildRowEl(row, i));
  });
  renderTotalsRow(tfoot, rows, { labelColspan: 3, hasActionsCol: true });
  updateStats();
  updateFilterOptions();
  applyFilters();
}

function buildRowEl(row, index) {
  const tr = document.createElement("tr");
  tr.dataset.rowIndex = String(index);

  FIELDS.forEach((field) => {
    const td = document.createElement("td");
    td.dataset.field = field;

    if (field === "rpKg") {
      // Rp/Kg: read-only, murni hasil hitungan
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
        updateFilterOptions();
      } else {
        row[field] = NUMERIC_FIELDS.includes(field) && val !== ""
          ? String(parseNumberSmart(val))
          : val;
      }
      if (field === "kg" || field === "rupiah") updateRpKgCell(tr, row);
      updateStats();
      applyFilters();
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
  delBtn.addEventListener("click", () => {
    rows.splice(index, 1);
    render();
  });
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
  if (nextRowIdx >= rows.length) return; // Master Data: tidak bisa menambah baris manual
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

function updateStats() {
  document.getElementById("statRows").textContent = rows.length.toLocaleString("id-ID");
  const totalKg = rows.reduce((s, r) => s + parseNumberSmart(r.kg), 0);
  const totalRp = rows.reduce((s, r) => s + parseNumberSmart(r.rupiah), 0);
  document.getElementById("statKg").textContent = fmtNum(totalKg, 2);
  document.getElementById("statRupiah").textContent = "Rp " + fmtNum(totalRp, 0);
  document.getElementById("statStatus").textContent = "Belum disimpan";
  document.getElementById("statStatus").className = "stat-value danger";
}

/* ---------------- Filter: Periode (Bulan+Tahun) / Kode / Deskripsi ----------------
   Filter hanya menyembunyikan baris (tr.style.display), TIDAK mengubah `rows`.
   Total, Save, Export, dll tetap bekerja dari seluruh data, bukan cuma yang difilter. */
const MONTH_NAMES_ID = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

function periodLabel(ym) {
  const [y, m] = ym.split("-");
  return `${MONTH_NAMES_ID[Number(m) - 1] || m} ${y}`;
}

function updateFilterOptions() {
  const sel = document.getElementById("filterPeriode");
  const current = sel.value;
  const set = new Set();
  rows.forEach((r) => { if (r.tgl && /^\d{4}-\d{2}/.test(r.tgl)) set.add(r.tgl.slice(0, 7)); });
  const options = Array.from(set).sort().reverse();
  sel.innerHTML = `<option value="">Semua Periode</option>` + options.map((ym) => `<option value="${ym}">${periodLabel(ym)}</option>`).join("");
  if (options.includes(current)) sel.value = current;
}

function applyFilters() {
  const periode = document.getElementById("filterPeriode").value;
  const kodeQ = document.getElementById("filterKode").value.trim().toLowerCase();
  const deskQ = document.getElementById("filterDeskripsi").value.trim().toLowerCase();

  let visibleCount = 0;
  tbody.querySelectorAll("tr").forEach((tr) => {
    const idx = Number(tr.dataset.rowIndex);
    const row = rows[idx];
    if (!row) return;
    const matchPeriode = !periode || (row.tgl && row.tgl.startsWith(periode));
    const matchKode = !kodeQ || String(row.kode || "").toLowerCase().includes(kodeQ);
    const matchDesk = !deskQ || String(row.deskripsi || "").toLowerCase().includes(deskQ);
    const visible = matchPeriode && matchKode && matchDesk;
    tr.style.display = visible ? "" : "none";
    if (visible) visibleCount++;
  });

  const countEl = document.getElementById("filterCount");
  const isFiltering = periode || kodeQ || deskQ;
  countEl.textContent = isFiltering ? `Menampilkan ${visibleCount} dari ${rows.length} baris` : "";
}

document.getElementById("filterPeriode").addEventListener("change", applyFilters);
document.getElementById("filterKode").addEventListener("input", applyFilters);
document.getElementById("filterDeskripsi").addEventListener("input", applyFilters);
document.getElementById("btnResetFilter").addEventListener("click", () => {
  document.getElementById("filterPeriode").value = "";
  document.getElementById("filterKode").value = "";
  document.getElementById("filterDeskripsi").value = "";
  applyFilters();
});

/* ---------------- Paste dari Excel (hanya mengisi baris yang sudah ada) ---------------- */
let pasteOverflowWarned = false;
attachExcelPaste({
  tbody,
  fields: EDITABLE_FIELDS, // Rp/Kg tidak ikut ditempel, selalu dihitung sistem
  getRowCount: () => rows.length,
  addRow: () => {
    if (!pasteOverflowWarned) {
      showToast("Master Data hanya bisa diedit, bukan ditambah — sebagian data tempelan diabaikan", "err");
      pasteOverflowWarned = true;
      setTimeout(() => (pasteOverflowWarned = false), 3000);
    }
  },
  setCell: (rowIndex, field, value) => {
    if (rowIndex >= rows.length) return; // jangan buat baris baru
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
    updateStats();
    updateFilterOptions();
    applyFilters();
  },
});

/* ---------------- Toolbar actions ---------------- */
document.getElementById("btnSave").addEventListener("click", () => {
  const cleaned = rows.filter((r) => FIELDS.some((f) => String(r[f] ?? "").trim() !== ""));
  saveMasterData(cleaned);
  rows = cleaned.length ? cleaned : [emptyRow()];
  render();
  document.getElementById("statStatus").textContent = "Tersimpan";
  document.getElementById("statStatus").className = "stat-value positive";
  showToast(`Master data disimpan (${cleaned.length} baris)`, "ok");
});

document.getElementById("btnClearAll").addEventListener("click", () => {
  if (!confirm("Hapus seluruh Master Data dari localStorage? Tindakan ini tidak bisa dibatalkan (pastikan sudah backup JSON).")) return;
  rows = [emptyRow()];
  saveMasterData([]);
  render();
  showToast("Master data dikosongkan", "err");
});

document.getElementById("btnDownloadJSON").addEventListener("click", () => {
  const cleaned = rows.filter((r) => FIELDS.some((f) => String(r[f] ?? "").trim() !== ""));
  const stamp = new Date().toISOString().slice(0, 10);
  downloadJSON(cleaned, `master_data_backup_${stamp}.json`);
});

document.getElementById("btnExportExcel").addEventListener("click", () => {
  const cleaned = rows.filter((r) => FIELDS.some((f) => String(r[f] ?? "").trim() !== ""));
  if (!cleaned.length) {
    showToast("Tidak ada data untuk diexport", "err");
    return;
  }
  const columns = [
    { key: "tgl", label: "Tgl" },
    { key: "kode", label: "Kode" },
    { key: "deskripsi", label: "Deskripsi" },
    { key: "ljr", label: "Ljr" },
    { key: "kg", label: "Kg" },
    { key: "rupiah", label: "Rupiah" },
    { key: "rpKg", label: "Rp/Kg" },
  ];
  const stamp = new Date().toISOString().slice(0, 10);
  exportRowsToExcel(cleaned, columns, `Master_Data_${stamp}.xlsx`, "Master Data");
});

document.getElementById("btnImportJSON").addEventListener("click", () => {
  document.getElementById("fileImport").click();
});

document.getElementById("fileImport").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = await readJSONFile(file);
    if (!Array.isArray(data)) throw new Error("Format JSON harus berupa array baris.");
    const normalized = data.map((r) => {
      const merged = { ...emptyRow(), ...r };
      merged.tgl = normalizeDateToISO(merged.tgl);
      merged.rpKg = String(hitungRpPerKg(merged.rupiah, merged.kg));
      return merged;
    });
    const mode = confirm("Klik OK untuk GABUNG dengan data yang ada, atau Cancel untuk GANTI seluruh data.");
    rows = mode ? [...rows.filter((r) => FIELDS.some((f) => String(r[f] ?? "").trim() !== "")), ...normalized] : normalized;
    render();
    showToast(`Import berhasil: ${normalized.length} baris`, "ok");
  } catch (err) {
    showToast(err.message, "err");
  } finally {
    e.target.value = "";
  }
});

render();
