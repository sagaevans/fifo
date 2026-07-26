/* ============================================================
   FIFO Ledger — shared utilities
   Digunakan oleh admin.js, masuk.js, dan index.js
   ============================================================ */

const FIELDS = ["tgl", "kode", "deskripsi", "ljr", "kg", "rupiah", "rpKg"];
const NUMERIC_FIELDS = ["ljr", "kg", "rupiah", "rpKg"];
const MASTER_KEY = "fifo_master_data";

/* ---------------- Number parsing (NO ROUNDING) ----------------
   Menerima format Indonesia (1.234,56) maupun Inggris (1,234.56)
   maupun angka polos (1234.56). Selalu mengembalikan float penuh,
   tidak pernah dibulatkan.
------------------------------------------------------------- */
function parseNumberSmart(raw) {
  if (raw === null || raw === undefined) return 0;
  let s = String(raw).trim();
  if (s === "") return 0;

  // buang semua kecuali digit, koma, titik, minus
  s = s.replace(/[^\d.,-]/g, "");
  if (s === "" || s === "-") return 0;

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      // format ID: 1.234,56  -> titik = ribuan, koma = desimal
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      // format EN: 1,234.56  -> koma = ribuan
      s = s.replace(/,/g, "");
    }
  } else if (lastComma > -1) {
    const decimalsLen = s.length - lastComma - 1;
    const commaCount = (s.match(/,/g) || []).length;
    if (commaCount > 1 || decimalsLen === 3) {
      // beberapa koma, atau 3 digit setelah koma -> anggap pemisah ribuan
      s = s.replace(/,/g, "");
    } else {
      s = s.replace(",", ".");
    }
  }
  // jika hanya titik (atau tidak ada pemisah) -> biarkan sebagai desimal standar

  const val = parseFloat(s);
  return isNaN(val) ? 0 : val;
}

/* ---------------- Rp/Kg otomatis ----------------
   Rp/Kg TIDAK PERNAH diketik/ditempel user lagi — selalu dihitung
   sistem dari Rupiah ÷ Kg, supaya tidak ada risiko salah ketik/
   tidak sinkron antara Rupiah, Kg, dan Rp/Kg.
------------------------------------------------------------- */
function hitungRpPerKg(rupiah, kg) {
  const r = typeof rupiah === "number" ? rupiah : parseNumberSmart(rupiah);
  const k = typeof kg === "number" ? kg : parseNumberSmart(kg);
  if (!k) return 0;
  return r / k;
}

/* ---------------- Excel serial date -> YYYY-MM-DD ----------------
   Excel menyimpan tanggal sebagai angka hari sejak 1899-12-30. Kalau
   sel sumber tidak diformat sebagai Date, clipboard cuma berisi angka
   mentah ini (mis. 46174). Dideteksi hanya untuk pola angka bulat
   4-6 digit dalam rentang tahun 1950-2200 agar tidak salah konversi
   kode/nomor lain yang kebetulan berupa angka.
------------------------------------------------------------- */
function excelSerialToISODate(serial) {
  const ms = (serial - 25569) * 86400 * 1000; // 25569 = jarak epoch Excel ke epoch Unix
  const d = new Date(ms);
  if (isNaN(d.getTime())) return null;
  const y = d.getUTCFullYear();
  if (y < 1950 || y > 2200) return null;
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${mm}-${dd}`;
}

function maybeConvertPastedDate(raw) {
  const trimmed = raw.trim();
  if (/^\d{4,6}$/.test(trimmed)) {
    const converted = excelSerialToISODate(parseInt(trimmed, 10));
    if (converted) return converted;
  }
  return raw;
}

/* ---------------- Parser tanggal yang AMAN terhadap ambiguitas -----
   `new Date("01/06/2026")` di JS SELALU dibaca format Amerika
   (MM/DD/YYYY), padahal input Indonesia biasanya DD/MM/YYYY. Ini bisa
   membuat perbandingan tanggal (sort, filter periode) salah total
   tanpa error apapun. Fungsi ini mengenali pola secara eksplisit
   supaya tidak pernah salah tafsir.
------------------------------------------------------------- */
function parseDateSmart(raw) {
  if (!raw) return null;
  const s = String(raw).trim();

  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); // ISO: YYYY-MM-DD
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));

  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // DD/MM/YYYY (konvensi ID)
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));

  m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/); // DD-MM-YYYY
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));

  const d = new Date(s); // fallback terakhir
  return isNaN(d.getTime()) ? null : d;
}

/** Normalisasi string tanggal apapun (ISO, DD/MM/YYYY, DD-MM-YYYY) ke YYYY-MM-DD. */
function normalizeDateToISO(raw) {
  if (!raw) return raw;
  const d = parseDateSmart(raw);
  if (!d) return raw; // tidak dikenali -> biarkan apa adanya, jangan rusak data
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return `${y}-${mo}-${da}`;
}

function emptyRow() {
  return { tgl: "", kode: "", deskripsi: "", ljr: "", kg: "", rupiah: "", rpKg: "" };
}

/* ---------------- localStorage helpers ---------------- */
function loadMasterData() {
  try {
    const raw = localStorage.getItem(MASTER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.error("Gagal membaca master data:", e);
    return [];
  }
}

function saveMasterData(rows) {
  localStorage.setItem(MASTER_KEY, JSON.stringify(rows));
}

/* ---------------- Toast ---------------- */
function showToast(msg, type = "") {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = "toast show" + (type ? " " + type : "");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), 2800);
}

/* ============================================================
   Cek duplikat Kode + Tanggal
   Kunci pembanding = kode (case-insensitive) + tgl persis sama.
   ============================================================ */
function dupKey(row) {
  return `${String(row.kode || "").trim().toUpperCase()}__${String(row.tgl || "").trim()}`;
}

/**
 * Cari kode+tgl yang muncul lebih dari sekali DI DALAM satu kumpulan baris.
 * @returns {Array<{kode:string, tgl:string}>} daftar pasangan yang dobel
 */
function findInternalDuplicates(rows) {
  const seen = new Map();
  const dupes = new Map();
  rows.forEach((r) => {
    if (!r.kode || !r.tgl) return;
    const key = dupKey(r);
    if (seen.has(key)) {
      dupes.set(key, { kode: r.kode, tgl: r.tgl });
    } else {
      seen.set(key, true);
    }
  });
  return Array.from(dupes.values());
}

/**
 * Cari baris (dari `rows`) yang kode+tgl-nya sudah ada di `existingRows`.
 * @returns {Array<{kode:string, tgl:string}>} daftar pasangan yang bentrok
 */
function findDuplicatesAgainst(rows, existingRows) {
  const existingKeys = new Set(existingRows.filter((r) => r.kode && r.tgl).map(dupKey));
  const clashes = [];
  const seenInBatch = new Set();
  rows.forEach((r) => {
    if (!r.kode || !r.tgl) return;
    const key = dupKey(r);
    if (existingKeys.has(key) && !seenInBatch.has(key)) {
      clashes.push({ kode: r.kode, tgl: r.tgl });
      seenInBatch.add(key);
    }
  });
  return clashes;
}

/**
 * Cari baris yang SUDAH MULAI diisi (minimal 1 kolom terisi) tapi MASIH ADA
 * kolom wajib yang kosong. Baris yang benar-benar kosong total (belum
 * disentuh sama sekali) tidak dianggap "tidak lengkap" — itu cuma baris
 * kosong biasa yang nanti otomatis diabaikan.
 */
function findIncompleteRows(rows, requiredFields) {
  return rows.filter((r) => {
    const started = requiredFields.some((f) => String(r[f] ?? "").trim() !== "");
    if (!started) return false;
    return requiredFields.some((f) => String(r[f] ?? "").trim() === "");
  });
}

/* ---------------- Baris Total (Ljr / Kg / Rupiah) ----------------
   Dipasang di <tfoot> tabel. labelColspan = jumlah kolom sebelum Ljr
   yang digabung jadi 1 sel label "Total", hasActionsCol = ada kolom
   aksi kosong di ujung kanan atau tidak.
------------------------------------------------------------- */
function renderTotalsRow(tfootEl, rows, opts = {}) {
  if (!tfootEl) return;
  const labelColspan = opts.labelColspan ?? 3;
  const hasActionsCol = opts.hasActionsCol ?? true;
  const totalLjr = rows.reduce((s, r) => s + parseNumberSmart(r.ljr), 0);
  const totalKg = rows.reduce((s, r) => s + parseNumberSmart(r.kg), 0);
  const totalRp = rows.reduce((s, r) => s + parseNumberSmart(r.rupiah), 0);

  tfootEl.innerHTML = `
    <tr class="totals-row">
      <td colspan="${labelColspan}">Total</td>
      <td>${fmtNum(totalLjr, 2)}</td>
      <td>${fmtNum(totalKg, 2)}</td>
      <td>Rp ${fmtNum(totalRp, 0)}</td>
      <td></td>
      ${hasActionsCol ? "<td></td>" : ""}
    </tr>`;
}

/* ============================================================
   Paste-from-Excel handler
   Dipasang pada <tbody>. Saat user menekan Ctrl+V di sel manapun
   (contenteditable), data dari clipboard (tab-separated, baris
   dipisah newline) akan dipecah dan disebar mulai dari sel yang
   sedang fokus. Baris baru otomatis ditambahkan bila data lebih
   panjang dari jumlah baris yang ada (kalau addRow diizinkan
   caller-nya untuk benar-benar menambah).

   opts:
     tbody        - element <tbody>
     getRowCount  - () => jumlah baris data saat ini
     addRow       - (rowData) => tambah baris baru ke tabel & state
     setCell      - (rowIndex, field, value) => update 1 sel (DOM + state
                    SAJA — jangan taruh kalkulasi berat di sini, karena
                    dipanggil per SEL, bisa ratusan kali dalam 1 paste)
     onDone       - () => dipanggil SEKALI setelah seluruh paste selesai;
                    taruh recompute berat (total, filter, cek duplikat,
                    Rp/Kg otomatis) di sini
     fields       - array nama field sesuai urutan kolom yang ditempel
                    (default FIELDS 7 kolom; caller bisa kirim subset,
                    misal tanpa "rpKg" karena itu dihitung otomatis)
------------------------------------------------------------- */
function attachExcelPaste(opts) {
  const fields = opts.fields || FIELDS;

  opts.tbody.addEventListener("paste", function (e) {
    const cell = e.target.closest("td[contenteditable]");
    if (!cell) return;
    e.preventDefault();

    const clipboard = (e.clipboardData || window.clipboardData).getData("text");
    if (!clipboard) return;

    // Normalisasi newline, buang baris kosong di AWAL maupun AKHIR.
    // Baris kosong di awal sering nyelip dari clipboard Excel (mis. area
    // blok ikut menyentuh baris kosong/header tersembunyi di atas data),
    // dan kalau dibiarkan akan membuat baris pertama tabel selalu kosong.
    const rows = clipboard.replace(/\r/g, "").split("\n");
    while (rows.length && rows[0] === "") rows.shift();
    while (rows.length && rows[rows.length - 1] === "") rows.pop();
    if (!rows.length) return;

    const startRowIdx = parseInt(cell.closest("tr").dataset.rowIndex, 10);
    const startFieldIdx = fields.indexOf(cell.dataset.field);
    if (startFieldIdx === -1) return;

    rows.forEach((line, rOffset) => {
      const cols = line.split("\t");
      const targetRow = startRowIdx + rOffset;

      while (opts.getRowCount() <= targetRow) {
        opts.addRow(emptyRow());
      }

      cols.forEach((val, cOffset) => {
        const fieldIdx = startFieldIdx + cOffset;
        if (fieldIdx >= fields.length) return; // lebih banyak kolom dari yang diharapkan -> abaikan sisanya
        const field = fields[fieldIdx];
        let cleanVal = val.trim();
        if (field === "tgl") {
          cleanVal = normalizeDateToISO(maybeConvertPastedDate(cleanVal));
        } else if (NUMERIC_FIELDS.includes(field)) {
          // simpan sebagai string angka murni (tanpa pembulatan) agar bisa diedit lagi
          const num = parseNumberSmart(cleanVal);
          cleanVal = cleanVal === "" ? "" : String(num);
        }
        opts.setCell(targetRow, field, cleanVal);
      });
    });

    if (typeof opts.onDone === "function") opts.onDone();

    showToast(`Ditempel ${rows.length} baris dari clipboard`, "ok");
  });
}

/* ============================================================
   Export ke Excel (.xlsx) via SheetJS — murni client-side,
   tidak memerlukan server. Library dimuat on-demand agar tidak
   memblokir render halaman saat load pertama.
   ============================================================ */
let _xlsxLoading = null;
function ensureSheetJS() {
  if (window.XLSX) return Promise.resolve();
  if (_xlsxLoading) return _xlsxLoading;
  _xlsxLoading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Gagal memuat pustaka export Excel. Periksa koneksi internet."));
    document.head.appendChild(script);
  });
  return _xlsxLoading;
}

/**
 * Export array of objects ke file .xlsx
 * @param {Array<Object>} rows - data dengan key sesuai `columns`
 * @param {Array<{key:string,label:string}>} columns
 * @param {string} filename
 * @param {string} sheetName
 */
async function exportRowsToExcel(rows, columns, filename, sheetName = "Sheet1") {
  try {
    await ensureSheetJS();
  } catch (err) {
    showToast(err.message, "err");
    return;
  }

  const header = columns.map((c) => c.label);
  const body = rows.map((r) =>
    columns.map((c) => {
      const v = r[c.key];
      if (NUMERIC_FIELDS.includes(c.key)) {
        const n = typeof v === "number" ? v : parseNumberSmart(v);
        return n; // simpan sebagai number asli (desimal penuh) di sel Excel
      }
      return v ?? "";
    })
  );

  const ws = XLSX.utils.aoa_to_sheet([header, ...body]);
  // lebar kolom agar rapi dibuka di Excel
  ws["!cols"] = columns.map((c) => ({ wch: Math.max(c.label.length + 2, 12) }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, filename);
  showToast("File Excel berhasil diunduh", "ok");
}

/* ---------------- JSON backup (Master Data) ---------------- */
function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function readJSONFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        resolve(JSON.parse(reader.result));
      } catch (e) {
        reject(new Error("File JSON tidak valid."));
      }
    };
    reader.onerror = () => reject(new Error("Gagal membaca file."));
    reader.readAsText(file);
  });
}

/* ---------------- Tema terang / gelap ---------------- */
const THEME_KEY = "fifo_theme";

function initThemeToggle() {
  let current = document.documentElement.getAttribute("data-theme") || "dark";
  const btn = document.getElementById("themeToggle");
  if (!btn) return;
  const updateIcon = () => { btn.textContent = current === "light" ? "🌙" : "☀️"; };
  updateIcon();
  btn.addEventListener("click", () => {
    current = current === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", current);
    localStorage.setItem(THEME_KEY, current);
    updateIcon();
  });
}
document.addEventListener("DOMContentLoaded", initThemeToggle);

/* ---------------- format tampilan (hanya untuk display, data asli tidak dibulatkan) ---------------- */
function fmtNum(v, decimals = 4) {
  const n = typeof v === "number" ? v : parseNumberSmart(v);
  if (v === "" || v === undefined || v === null) return "";
  return n.toLocaleString("id-ID", { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
}
