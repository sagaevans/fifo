/* ============================================================
   index.js — Kalkulator FIFO
   ============================================================ */

/* Tabel Saldo Akhir Persediaan (target) tidak punya kolom Tgl per
   baris — periodenya satu untuk seluruh tabel, dipilih lewat dropdown
   Bulan/Tahun di atas tabel. Rp/Kg juga tidak diketik manual, selalu
   dihitung otomatis dari Rupiah ÷ Kg. */
const TARGET_FIELDS = ["kode", "deskripsi", "ljr", "kg", "rupiah", "rpKg"]; // dipakai untuk render tabel
const TARGET_INPUT_FIELDS = ["kode", "deskripsi", "ljr", "kg", "rupiah"];   // wajib diisi user & dipetakan saat paste

function getSelectedPeriod() {
  const bulan = document.getElementById("periodBulan").value;
  let tahun = parseInt(document.getElementById("periodTahun").value, 10);
  if (isNaN(tahun)) tahun = new Date().getFullYear();
  tahun = Math.min(2050, Math.max(2000, tahun));
  document.getElementById("periodTahun").value = tahun;
  return `${tahun}-${bulan}-01`;
}

/* ---------------- Tabel controller (Saldo Akhir Persediaan) ---------------- */
function createTableController(tbodyEl, tfootEl) {
  let rows = [emptyRow(), emptyRow(), emptyRow()];

  function render() {
    tbodyEl.innerHTML = "";
    rows.forEach((row, i) => tbodyEl.appendChild(buildRowEl(row, i)));
    if (tfootEl) renderTotalsRow(tfootEl, rows, { labelColspan: 2, hasActionsCol: true });
    refreshRowStatus();
  }

  function refreshRowStatus() {
    // 1) Kode dobel (semua baris di tabel ini memakai periode yang sama,
    //    jadi cek dobel cukup berdasarkan Kode saja)
    const kodeCount = new Map();
    rows.forEach((r) => {
      const k = String(r.kode || "").trim().toUpperCase();
      if (!k) return;
      kodeCount.set(k, (kodeCount.get(k) || 0) + 1);
    });

    tbodyEl.querySelectorAll("tr").forEach((tr) => {
      const idx = Number(tr.dataset.rowIndex);
      const row = rows[idx];
      if (!row) return;
      const k = String(row.kode || "").trim().toUpperCase();
      tr.classList.toggle("row-duplicate", !!k && kodeCount.get(k) > 1);

      // 2) Baris sudah mulai diisi tapi ada kolom wajib yang masih kosong
      const started = TARGET_INPUT_FIELDS.some((f) => String(row[f] ?? "").trim() !== "");
      const incomplete = started && TARGET_INPUT_FIELDS.some((f) => String(row[f] ?? "").trim() === "");
      tr.classList.toggle("row-incomplete", !!incomplete);
    });
  }

  function updateRpKgCell(tr, row) {
    const autoRpKg = hitungRpPerKg(row.rupiah, row.kg);
    row.rpKg = String(autoRpKg);
    const cell = tr.querySelector('td[data-field="rpKg"]');
    if (cell) cell.textContent = fmtNum(autoRpKg, 4);
  }

  function buildRowEl(row, index) {
    const tr = document.createElement("tr");
    tr.dataset.rowIndex = String(index);

    TARGET_FIELDS.forEach((field) => {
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
        row[field] = NUMERIC_FIELDS.includes(field) && val !== ""
          ? String(parseNumberSmart(val))
          : val;
        if (field === "kg" || field === "rupiah") updateRpKgCell(tr, row);
        if (tfootEl) renderTotalsRow(tfootEl, rows, { labelColspan: 2, hasActionsCol: true });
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

  function focusNextRow(index, field) {
    const nextRowIdx = index + 1;
    if (nextRowIdx >= rows.length) { rows.push(emptyRow()); render(); }
    const nextRow = tbodyEl.querySelector(`tr[data-row-index="${nextRowIdx}"]`);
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

  attachExcelPaste({
    tbody: tbodyEl,
    fields: TARGET_INPUT_FIELDS, // 5 kolom, Rp/Kg tidak ikut ditempel
    getRowCount: () => rows.length,
    addRow: (rowData) => {
      rows.push(rowData);
      tbodyEl.appendChild(buildRowEl(rowData, rows.length - 1));
    },
    setCell: (rowIndex, field, value) => {
      if (!rows[rowIndex]) rows[rowIndex] = emptyRow();
      rows[rowIndex][field] = value;
      const cellEl = tbodyEl.querySelector(`tr[data-row-index="${rowIndex}"] td[data-field="${field}"]`);
      if (cellEl) cellEl.textContent = value;
    },
    onDone: () => {
      // hitung ulang semua Rp/Kg setelah paste selesai (bukan per sel, biar tidak lag)
      rows.forEach((row, idx) => {
        row.rpKg = String(hitungRpPerKg(row.rupiah, row.kg));
        const cell = tbodyEl.querySelector(`tr[data-row-index="${idx}"] td[data-field="rpKg"]`);
        if (cell) cell.textContent = fmtNum(parseNumberSmart(row.rpKg), 4);
      });
      if (tfootEl) renderTotalsRow(tfootEl, rows, { labelColspan: 2, hasActionsCol: true });
      refreshRowStatus();
    },
  });

  render();

  return {
    addRow: () => { rows.push(emptyRow()); render(); },
    clear: () => { rows = [emptyRow()]; render(); },
    getIncompleteRows: () => findIncompleteRows(rows, TARGET_INPUT_FIELDS),
    getCleanRows: () => {
      const periodTgl = getSelectedPeriod();
      return rows
        .filter((r) => TARGET_INPUT_FIELDS.some((f) => String(r[f] ?? "").trim() !== ""))
        .map((r) => ({
          tgl: periodTgl,
          kode: r.kode,
          deskripsi: r.deskripsi,
          ljr: parseNumberSmart(r.ljr),
          kg: parseNumberSmart(r.kg),
          rupiah: parseNumberSmart(r.rupiah),
          rpKg: hitungRpPerKg(r.rupiah, r.kg),
        }));
    },
  };
}

const table1 = createTableController(document.getElementById("tbody1"), document.getElementById("tfoot1"));

document.querySelectorAll("[data-add]").forEach((btn) => btn.addEventListener("click", () => table1.addRow()));
document.querySelectorAll("[data-clear]").forEach((btn) => btn.addEventListener("click", () => table1.clear()));

document.getElementById("masterCount").textContent = loadMasterData().length.toLocaleString("id-ID");

/* set tahun default = tahun berjalan */
document.getElementById("periodTahun").value = new Date().getFullYear();

/* ============================================================
   MESIN FIFO
   Aturan:
   1. Kebutuhan Kg dibaca per baris tabel target (per Kode), semua
      baris memakai satu periode (Bulan/Tahun) yang dipilih di atas.
   2. Stok diambil dari Master Data, HANYA batch yang tanggalnya
      <= periode target (batch di bulan setelah periode target
      diabaikan sama sekali — tidak boleh "mengintip" stok masa depan).
   3. Dari batch yang lolos filter tanggal, diambil terbaru -> terlama.
   4. Semua angka pakai parseFloat, TIDAK ADA pembulatan selama iterasi.
   5. Saat batch dipecah sebagian:
        rasio (Ljr)     = Kg Saldo Akhir target ÷ Ljr Saldo Akhir target
                          (pakai kepadatan TARGET, bukan kepadatan batch asal —
                           supaya total Ljr hasil alokasi selalu pas dengan Ljr
                           target, selama Kg-nya juga terpenuhi penuh. Kalau Ljr
                           target kosong/0, fallback ke kepadatan batch asal —
                           walau di alur normal ini seharusnya tidak pernah
                           terjadi karena kolom Ljr wajib diisi sebelum Generate.)
        ljrDialokasikan = kgDiambil ÷ rasio
        rupiahDialokasikan = kgDiambil * rpKgBatch   (tetap pakai Rp/Kg batch asal)
   6. Jika kebutuhan tidak terpenuhi:
        - sama sekali tidak ada batch (kode+periode) di Master Data -> "notFound"
        - ada batch tapi jumlahnya kurang -> "shortage" biasa
   ============================================================ */

function buildStockPool(masterRows) {
  const byDateDesc = (a, b) => parseDateSmart(b.tgl) - parseDateSmart(a.tgl);
  const pool = {};
  const allKodes = new Set(masterRows.map((r) => r.kode));

  allKodes.forEach((kode) => {
    const batches = masterRows.filter((r) => r.kode === kode).sort(byDateDesc);

    pool[kode] = batches.map((r) => ({
      tgl: r.tgl,
      kode: r.kode,
      deskripsi: r.deskripsi,
      ljrAsli: parseFloat(r.ljr) || 0,
      kgAsli: parseFloat(r.kg) || 0,
      rpKg: parseFloat(r.rpKg) || 0,
      remainingKg: parseFloat(r.kg) || 0,
    }));
  });

  return pool;
}

function runFIFO(tabel1Rows, masterRows) {
  const pool = buildStockPool(masterRows);
  const results = [];
  const shortages = [];

  tabel1Rows.forEach((target) => {
    const kode = target.kode;
    let needed = parseFloat(target.kg) || 0;
    if (!kode || needed <= 0) return;

    const targetDate = parseDateSmart(target.tgl);
    const batches = (pool[kode] || []).filter((b) => parseDateSmart(b.tgl) <= targetDate);
    const hadAnyBatch = batches.length > 0;
    let ptr = 0;

    const targetLjr = parseFloat(target.ljr) || 0;
    const useTargetRasio = targetLjr > 0;
    const targetRasio = useTargetRasio ? needed / targetLjr : 0; // Kg per 1 Ljr, versi target

    while (needed > 1e-9 && ptr < batches.length) {
      const batch = batches[ptr];
      if (batch.remainingKg <= 1e-9) { ptr++; continue; }

      const ambilKg = Math.min(needed, batch.remainingKg);
      let allocatedLjr;
      if (useTargetRasio) {
        allocatedLjr = targetRasio !== 0 ? ambilKg / targetRasio : 0;
      } else {
        const rasioBatch = batch.ljrAsli !== 0 ? batch.kgAsli / batch.ljrAsli : 0;
        allocatedLjr = rasioBatch !== 0 ? ambilKg / rasioBatch : 0;
      }
      const allocatedRupiah = ambilKg * batch.rpKg;

      results.push({
        tgl: batch.tgl,
        kode: batch.kode,
        deskripsi: batch.deskripsi,
        ljr: allocatedLjr,
        kg: ambilKg,
        rupiah: allocatedRupiah,
        rpKg: batch.rpKg,
        target: `${target.kode} — ${target.tgl || "?"}`,
      });

      batch.remainingKg -= ambilKg;
      needed -= ambilKg;
      if (batch.remainingKg <= 1e-9) ptr++;
    }

    if (needed > 1e-9) {
      shortages.push({
        kode,
        deskripsi: target.deskripsi,
        targetKg: parseFloat(target.kg) || 0,
        kurangKg: needed,
        notFound: !hadAnyBatch,
      });
    }
  });

  return { results, shortages };
}

/* ---------------- Render hasil ---------------- */
function renderResults(results, shortages) {
  const panel = document.getElementById("resultPanel");
  panel.style.display = "";

  const tbody = document.getElementById("resultTbody");
  tbody.innerHTML = "";

  if (results.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">Tidak ada alokasi. Periksa apakah Kode &amp; periode di tabel target cocok dengan Master Data.</div></td></tr>`;
  }

  let totalKg = 0, totalRp = 0;
  results.forEach((r) => {
    totalKg += r.kg;
    totalRp += r.rupiah;
    const tr = document.createElement("tr");
    tr.className = "row-master";
    tr.innerHTML = `
      <td>${escapeHtml(r.tgl)}</td>
      <td style="font-family:var(--font-body);font-weight:600;">${escapeHtml(r.kode)}</td>
      <td style="font-family:var(--font-body);">${escapeHtml(r.deskripsi)}</td>
      <td>${fmtNum(r.ljr, 6)}</td>
      <td>${fmtNum(r.kg, 6)}</td>
      <td>${fmtNum(r.rupiah, 4)}</td>
      <td>${fmtNum(r.rpKg, 4)}</td>
      <td style="font-family:var(--font-body);color:var(--text-dim);">${escapeHtml(r.target)}</td>
    `;
    tbody.appendChild(tr);
  });

  document.getElementById("rTotalRows").textContent = results.length.toLocaleString("id-ID");
  document.getElementById("rTotalKg").textContent = fmtNum(totalKg, 2);
  document.getElementById("rTotalRp").textContent = "Rp " + fmtNum(totalRp, 0);

  const totalLjr = results.reduce((s, r) => s + r.ljr, 0);
  const resultTfoot = document.getElementById("resultTfoot");
  resultTfoot.innerHTML = results.length
    ? `<tr class="totals-row">
        <td colspan="3">Total</td>
        <td>${fmtNum(totalLjr, 2)}</td>
        <td>${fmtNum(totalKg, 2)}</td>
        <td>Rp ${fmtNum(totalRp, 0)}</td>
        <td></td>
        <td></td>
      </tr>`
    : "";

  const shortageStat = document.getElementById("rShortage");
  shortageStat.textContent = shortages.length.toLocaleString("id-ID");
  shortageStat.className = "stat-value " + (shortages.length ? "danger" : "positive");

  const box = document.getElementById("shortageBox");
  if (shortages.length) {
    box.innerHTML = `
      <div class="table-wrap" style="margin-bottom:16px; max-height:220px;">
        <table>
          <thead><tr><th>Kode</th><th>Deskripsi</th><th>Target Kg</th><th>Status</th></tr></thead>
          <tbody>
            ${shortages
              .map(
                (s) => `<tr class="row-shortage">
                  <td style="font-family:var(--font-body);font-weight:600;">${escapeHtml(s.kode)}</td>
                  <td style="font-family:var(--font-body);">${escapeHtml(s.deskripsi || "")}</td>
                  <td>${fmtNum(s.targetKg, 4)}</td>
                  <td style="font-family:var(--font-body);${s.notFound ? "color:var(--danger);font-weight:700;" : ""}">
                    ${s.notFound ? "⚠ Data tidak ditemukan di Master Data" : `Kurang ${fmtNum(s.kurangKg, 6)} Kg`}
                  </td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`;
  } else {
    box.innerHTML = "";
  }

  panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

let lastResults = [];

document.getElementById("btnGenerate").addEventListener("click", () => {
  const t1 = table1.getCleanRows();
  const master = loadMasterData().map((r) => ({
    tgl: r.tgl, kode: r.kode, deskripsi: r.deskripsi,
    ljr: parseNumberSmart(r.ljr), kg: parseNumberSmart(r.kg),
    rupiah: parseNumberSmart(r.rupiah), rpKg: parseNumberSmart(r.rpKg),
  }));

  if (t1.length === 0) {
    showToast("Saldo Akhir Persediaan masih kosong", "err");
    return;
  }

  const incomplete = table1.getIncompleteRows();
  if (incomplete.length > 0) {
    const list = incomplete.map((r) => r.kode || "(kode kosong)").join(", ");
    showToast(`Ada baris belum lengkap — semua kolom (Kode, Deskripsi, Ljr, Kg, Rupiah) wajib diisi: ${list}`, "err");
    return;
  }

  const dupes = findInternalDuplicates(t1);
  if (dupes.length > 0) {
    const list = dupes.map((d) => d.kode).join(", ");
    showToast(`Ada Kode dobel di tabel (periode sama): ${list}`, "err");
    return;
  }

  const { results, shortages } = runFIFO(t1, master);
  lastResults = results;
  renderResults(results, shortages);

  const notFoundCount = shortages.filter((s) => s.notFound).length;
  const shortageOnlyCount = shortages.length - notFoundCount;

  if (notFoundCount > 0 && shortageOnlyCount > 0) {
    showToast(`${notFoundCount} kode tidak ditemukan di Master Data, ${shortageOnlyCount} kode kurang stok`, "err");
  } else if (notFoundCount > 0) {
    showToast(`${notFoundCount} kode tidak ditemukan di Master Data untuk periode ini`, "err");
  } else if (shortageOnlyCount > 0) {
    showToast(`FIFO selesai dengan ${shortageOnlyCount} kode kekurangan stok`, "err");
  } else {
    showToast("FIFO berhasil dihitung — semua target terpenuhi", "ok");
  }
});

document.getElementById("btnExport").addEventListener("click", () => {
  if (!lastResults.length) {
    showToast("Belum ada hasil untuk diexport", "err");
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
  exportRowsToExcel(lastResults, columns, `Hasil_FIFO_${stamp}.xlsx`, "Hasil FIFO");
});
