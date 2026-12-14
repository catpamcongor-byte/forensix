/* Teks & angka: tokenisasi angka multi-format, CSV, ZIP (DecompressionStream),
   XLSX, DOCX, tanggal Indonesia, dan pembentukan tabel dari teks. */
(function (FX) {
  'use strict';
  var T = {};

  var CUR_SRC = '(?:Rp\\.?|IDR|USD|Rupiah|S\\$|\\$|€|£|¥)';
  var NUM_SRC = '\\d{1,3}(?:[.,\\u00A0\\u202F]\\d{3})+(?:[.,]\\d{1,6})?|\\d+(?:[.,]\\d{1,6})?';
  // angka boleh diikuti koma/titik bila setelahnya bukan digit ("1.500.000." di akhir kalimat), tetapi
  // tidak boleh terpotong: "1.500.000,00" dan "3.11.174" tetap utuh
  var RE_NUM = new RegExp('([-−+])?' + CUR_SRC + '?\\s*([-−+])?(' + NUM_SRC + ')(%)?(?![A-Za-z0-9_:/\\-−+%°]|[.,]\\d)', 'g');
  var RE_CELL = new RegExp('^\\(?\\s*([-−+])?' + CUR_SRC + '?\\s*([-−+])?(' + NUM_SRC + ')\\s*(%)?\\s?\\)?' + CUR_SRC + '?\\s*$');
  var RE_CUR = new RegExp(CUR_SRC);
  var strip = function (s) { return s.replace(/[.,\u00A0\u202F]/g, ''); };

  /* ---------- nilai numerik dari teks angka ---------- */
  function parseNum(s, style) {
    var hasD = s.indexOf('.') >= 0, hasC = s.indexOf(',') >= 0, i, parts, tail, head, thousands;
    if (hasD && hasC) {
      i = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
      return Number(strip(s.slice(0, i)) + '.' + s.slice(i + 1));
    }
    if (!hasD && !hasC) return Number(s);
    parts = s.split(hasD ? '.' : ',');
    if (parts.length === 2) {
      head = parts[0]; tail = parts[1];
      if (tail.length === 3 && head.length <= 3) {
        // ambigu ("1.234" / "1,234"): ikut gaya penulis angka pada dokumen
        thousands = (style === 'en') ? !hasD : hasD;
        return thousands ? Number(head + tail) : Number(head + '.' + tail);
      }
      return Number(head + '.' + tail);
    }
    head = parts.slice(0, -1); tail = parts[parts.length - 1];
    for (i = 1; i < head.length; i++) if (head[i].length !== 3) return NaN;
    if (!/^[1-9]\d{0,2}$/.test(head[0])) return NaN;
    return tail.length === 3 ? Number(head.join('') + tail) : Number(head.join('') + '.' + tail);
  }

  /* gaya penulis angka: 'id' (1.234,56) atau 'en' (1,234.56) dari bukti tak ambigu */
  function detectStyle(text) {
    var cDec = (text.match(/\d,\d{1,2}(?!\d)/g) || []).length;
    var dDec = (text.match(/\d\.\d{1,2}(?!\d)/g) || []).length;
    var dGrp = (text.match(/\d{1,3}(?:\.\d{3})+(?!\d)/g) || []).length;
    var cGrp = (text.match(/\d{1,3}(?:,\d{3})+(?!\d)/g) || []).length;
    return cDec + 2 * dGrp >= dDec + 2 * cGrp ? 'id' : 'en';
  }

  function badPrev(ch) {
    if (!ch) return false;
    return /[A-Za-z0-9_/.:]/.test(ch) || /[+−-]/.test(ch);
  }
  function kindOf(v, raw, pct, cur, groups) {
    var a = Math.abs(v);
    if (pct) return 'pct';
    if (!cur && !groups && isFinite(a) && a >= 1900 && a <= 2099 && Math.floor(a) === a) return 'year';
    if (cur || groups || a >= 100) return 'amount';
    return 'small';
  }

  /* semua angka dalam satu teks; setiap hasil: {v, raw, kind, index, len} */
  function findNumbers(text, style) {
    var out = [], m, re = new RegExp(RE_NUM.source, 'g');
    text = String(text == null ? '' : text);
    while ((m = re.exec(text)) !== null) {
      var idx = m.index;
      if (badPrev(idx > 0 ? text[idx - 1] : '')) { re.lastIndex = idx + 1; continue; }
      var v = parseNum(m[3], style);
      if (!isFinite(v)) continue;
      if (m[1] === '-' || m[1] === '−' || m[2] === '-' || m[2] === '−') v = -v;
      var groups = /[.,\u00A0\u202F]/.test(m[3]);
      out.push({
        v: v, raw: m[0].trim(), kind: kindOf(v, m[0], !!m[4], RE_CUR.test(m[0].trim()), groups),
        index: idx, len: m[0].length
      });
    }
    return out;
  }

  /* sel tabel: seluruh isi sel harus angka, jika tidak bukan sel numerik */
  function cellNumber(raw, style) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return null;
    var neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); } // (1.500) = negatif (akuntansi)
    var m = s.match(RE_CELL);
    if (!m) return null;
    var v = parseNum(m[3], style);
    if (!isFinite(v)) return null;
    if (m[1] === '-' || m[1] === '−' || m[2] === '-' || m[2] === '−') v = -v;
    return { v: neg ? -v : v, raw: raw, pct: !!m[4] };
  }

  /* ---------- tanggal ---------- */
  /* ekspresi tanggal ditutup dengan spasi sepanjang teks asli, agar komponen tanggal
     (mis. "12/11/2026", "12 November 2026") tidak ikut dihitung sebagai nominal */
  var RE_DATE_MASK = new RegExp([
    '\\b\\d{1,2}[/\\-.]\\d{1,2}[/\\-.]\\d{2,4}\\b',
    '\\b\\d{4}[/\\-.]\\d{1,2}[/\\-.]\\d{1,2}\\b',
    '\\b\\d{1,2}\\s+(?:januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|jan|feb|mar|apr|jun|jul|aug|sep|sept|okt|nov|des)\\.?[\\s,\\-/]+\\d{4}\\b',
    '\\b(?:jan|feb|mar|apr|jun|jul|aug|sep|sept|okt|nov|des)[a-z]*\\.?\\s+\\d{1,2},?\\s+\\d{4}\\b'
  ].join('|'), 'gi');
  function maskDates(text) {
    return String(text == null ? '' : text).replace(RE_DATE_MASK, function (m) { return ' '.repeat(m.length); });
  }
  var MONTHS = { jan: 0, feb: 1, mar: 2, maret: 2, apr: 3, mei: 4, may: 4, jun: 5, juni: 5, jul: 6, juli: 6, agu: 7, agt: 7, ags: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
  function parseDate(s) {
    s = String(s == null ? '' : s).trim();
    if (!s) return null;
    var m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?)?/);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:[ T](\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?)?/);
    if (m) {
      var d = +m[1], mo = +m[2], y = +m[3];
      if (y < 100) y += 2000;
      if (mo > 12 && d <= 12) { var t = d; d = mo; mo = t; }
      if (mo >= 1 && mo <= 12) return Date.UTC(y, mo - 1, d, +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    }
    m = s.match(/^(\d{1,2})\s*[-,./\s]?\s*([A-Za-z]{3,10})\.?\s*[-,./\s]\s*(\d{4})(?:\s+(\d{1,2})[.:](\d{2}))?/);
    if (m) { var mo2 = MONTHS[m[2].slice(0, 3).toLowerCase()]; if (mo2 != null) return Date.UTC(+m[3], mo2, +m[1], +(m[4] || 0), +(m[5] || 0)); }
    m = s.match(/^([A-Za-z]{3,10})\.?\s+(\d{1,2}),?\s+(\d{4})/);
    if (m) { var mo3 = MONTHS[m[1].slice(0, 3).toLowerCase()]; if (mo3 != null) return Date.UTC(+m[3], mo3, +m[2]); }
    return null;
  }
  var excelSerial = function (v) { return Math.round((v - 25569) * 86400000); };

  /* ---------- CSV / teks ---------- */
  function decode(buf) {
    var b = new Uint8Array(buf), i, zeros = 0, odd = 0, n = Math.min(b.length, 4096);
    if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return { text: new TextDecoder('utf-8').decode(buf), enc: 'utf-8' };
    if (b[0] === 0xFF && b[1] === 0xFE) return { text: new TextDecoder('utf-16le').decode(buf), enc: 'utf-16le' };
    if (b[0] === 0xFE && b[1] === 0xFF) return { text: new TextDecoder('utf-16be').decode(buf), enc: 'utf-16be' };
    for (i = 0; i < n; i++) if (b[i] === 0) { zeros++; if (i % 2 === 1) odd++; }
    if (zeros > n * 0.2) { var le = odd >= zeros - odd; return { text: new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(buf), enc: le ? 'utf-16le' : 'utf-16be' }; }
    try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), enc: 'utf-8' }; }
    catch (e) { return { text: new TextDecoder('windows-1252').decode(buf), enc: 'windows-1252' }; }
  }

  function detectDelim(text) {
    var lines = text.split(/\r?\n/, 30).filter(function (l) { return l.trim(); }), best = ',', bestN = 0, i, j;
    var cands = [',', ';', '\t', '|'];
    for (j = 0; j < cands.length; j++) {
      var n = 0;
      for (i = 0; i < lines.length; i++) n += lines[i].split(cands[j]).length - 1;
      n /= Math.max(1, lines.length);
      if (n > bestN) { bestN = n; best = cands[j]; }
    }
    return bestN > 0 ? best : ',';
  }

  function parseCsv(text, delim) {
    var rows = [], row = [], field = '', q = false, i, ch, n = text.length;
    for (i = 0; i < n; i++) {
      ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += ch;
      } else if (ch === '"' && field === '') q = true;
      else if (ch === delim) { row.push(field); field = ''; }
      else if (ch === '\n') { row.push(field); field = ''; rows.push(row); row = []; }
      else if (ch !== '\r') field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
  }

  function cleanName(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 60); }

  /* ---------- ZIP ---------- */
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Browser tidak mendukung DecompressionStream (perlu Chrome/Edge/Safari/Firefox terbaru)');
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function zipRead(buf) {
    var u8 = new Uint8Array(buf), v = new DataView(buf), n = u8.length, i, eocd = -1;
    for (i = n - 22; i >= Math.max(0, n - 22 - 65535); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Berkas bukan arsip ZIP/OOXML yang valid');
    var count = v.getUint16(eocd + 10, true), p = v.getUint32(eocd + 16, true), entries = {};
    for (i = 0; i < count; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      var nlen = v.getUint16(p + 28, true), elen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
      var name = new TextDecoder('utf-8').decode(u8.subarray(p + 46, p + 46 + nlen));
      entries[name] = { method: v.getUint16(p + 10, true), csize: v.getUint32(p + 20, true), lho: v.getUint32(p + 42, true) };
      p += 46 + nlen + elen + clen;
    }
    var read = async function (name) {
      var e = entries[name];
      if (!e) return null;
      var ln = v.getUint16(e.lho + 26, true), le = v.getUint16(e.lho + 28, true);
      var start = e.lho + 30 + ln + le, data = u8.subarray(start, start + e.csize);
      if (e.method === 0) return data;
      if (e.method === 8) return inflateRaw(data);
      throw new Error('Metode kompresi ZIP tidak didukung (' + e.method + ')');
    };
    return { names: Object.keys(entries), read: read };
  }
  var xml = function (bytes) { return new DOMParser().parseFromString(new TextDecoder('utf-8').decode(bytes), 'application/xml'); };
  var all = function (el, name) { return Array.from(el.getElementsByTagNameNS('*', name)); };
  var first = function (el, name) { var a = all(el, name); return a.length ? a[0] : null; };
  var val = function (el, name) { var c = first(el, name); return c ? c.textContent : ''; };

  /* ---------- XLSX ---------- */
  function colIndex(ref) { // "BC12" -> indeks kolom (0-based)
    var n = 0, ch;
    for (var i = 0; i < ref.length; i++) {
      ch = ref.charCodeAt(i);
      if (ch < 65) break;
      n = n * 26 + (ch - 64);
    }
    return n - 1;
  }
  function isDateFmt(code) {
    var c = String(code).replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').toLowerCase();
    var toks = c.match(/[dmyhs]+/g);
    if (!toks) return false;
    return toks.every(function (t) { return /^(d+|m+|y+|h+|s+)$/.test(t); }) && /d+|y+|m+/.test(c);
  }
  async function parseXlsx(buf) {
    var zip = await zipRead(buf), warn = [];
    if (!zip.names.some(function (n) { return /^xl\/workbook\.xml$/.test(n); })) throw new Error('Bukan berkas .xlsx yang valid (xl/workbook.xml tidak ditemukan). Berkas .xls lama tidak didukung — simpan sebagai .xlsx.');
    var wb = xml(await zip.read('xl/workbook.xml')), rels = xml(await zip.read('xl/_rels/workbook.xml.rels'));
    var relMap = {};
    all(rels, 'Relationship').forEach(function (r) { relMap[r.getAttribute('Id')] = r.getAttribute('Target'); });
    var shared = [], ss = await zip.read('xl/sharedStrings.xml');
    if (ss) all(xml(ss), 'si').forEach(function (si) { shared.push(all(si, 't').map(function (t) { return t.textContent; }).join('')); });
    var fmts = {}, xfDate = [], st = await zip.read('xl/styles.xml');
    if (st) {
      var sd = xml(st);
      all(sd, 'numFmt').forEach(function (f) { fmts[+f.getAttribute('numFmtId')] = f.getAttribute('formatCode'); });
      all(first(sd, 'cellXfs') || sd, 'xf').forEach(function (xf, i) {
        var id = +(xf.getAttribute('numFmtId') || 0);
        xfDate[i] = (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) || !!(fmts[id] && isDateFmt(fmts[id]));
      });
    }
    var sheetEls = all(first(wb, 'sheets') || wb, 'sheet'), best = null, sheets = [];
    for (var i = 0; i < sheetEls.length; i++) {
      var sh = sheetEls[i];
      var target = relMap[sh.getAttribute('r:id') || sh.getAttributeNS('*', 'id')] || '';
      var path = target ? (target.charAt(0) === '/' ? target.slice(1) : 'xl/' + target.replace(/^\.\.\//, '')) : '';
      var bytes = await zip.read(path);
      if (!bytes) continue;
      var grid = [], filled = 0, sx = xml(bytes), rows = all(sx, 'row');
      for (var r = 0; r < rows.length; r++) {
        var line = [], cells = all(rows[r], 'c');
        for (var c = 0; c < cells.length; c++) {
          var cell = cells[c], ci = colIndex(cell.getAttribute('r') || ''), t = cell.getAttribute('t') || '';
          var vEl = first(cell, 'v'), raw = vEl ? vEl.textContent : '', out = '';
          if (t === 's') out = shared[+raw] != null ? shared[+raw] : '';
          else if (t === 'inlineStr') out = val(first(cell, 'is') || cell, 't');
          else if (t === 'b') out = raw === '1' ? 'TRUE' : 'FALSE';
          else if (t === 'e') out = raw;
          else out = raw;
          if (out !== '') { filled++; line[ci] = out; }
          var xfi = +(cell.getAttribute('s') || -1);
          if (xfi >= 0 && xfDate[xfi] && t !== 's' && t !== 'inlineStr' && t !== 'str' && t !== 'b' && raw !== '') {
            var ts = excelSerial(+raw);
            if (isFinite(ts) && +raw > 0 && +raw < 80000) line[ci] = out + '|' + ts; // penanda kolom tanggal
          }
        }
        for (var k = 0; k < line.length; k++) if (line[k] == null) line[k] = '';
        if (line.length) grid.push({ n: +(rows[r].getAttribute('r') || grid.length + 1), cells: line });
      }
      sheets.push({ name: sh.getAttribute('name') || ('Sheet' + (i + 1)), grid: grid });
      if (!best || filled > best.filled) best = { filled: filled, idx: i };
    }
    if (!sheets.length) throw new Error('Tidak ada lembar data yang terbaca dari berkas .xlsx');
    return sheets[best.idx];
  }

  /* ---------- DOCX ---------- */
  async function parseDocx(buf) {
    var zip = await zipRead(buf), bytes = await zip.read('word/document.xml');
    if (!bytes) throw new Error('Bukan berkas .docx yang valid (word/document.xml tidak ditemukan). Berkas .doc lama tidak didukung — simpan sebagai .docx.');
    var doc = xml(bytes), body = first(doc, 'body') || doc, blocks = [];
    function paraText(p) {
      return all(p, 't').map(function (t) { return t.textContent; }).join('').replace(/\s+/g, ' ').trim();
    }
    function walk(node) {
      Array.from(node.children || []).forEach(function (el) {
        var ln = el.localName;
        if (ln === 'p') { var t = paraText(el); if (t) blocks.push({ type: 'p', text: t }); }
        else if (ln === 'tbl') {
          var rows = all(el, 'tr').map(function (tr) {
            return all(tr, 'tc').map(function (tc) { return all(tc, 'p').map(paraText).join(' ').trim(); });
          });
          blocks.push({ type: 'tbl', rows: rows });
        }
        else if (ln === 'sdt') { var c = first(el, 'sdtContent'); if (c) walk(c); }
      });
    }
    walk(body);
    return blocks;
  }

  /* ---------- tabel: peran kolom & tipe sel ---------- */
  var NUM_OK = function (cells) { return cells.filter(function (c) { return c; }).length; };
  function colRole(name, isNum) {
    var n = ' ' + String(name || '').toLowerCase() + ' ';
    if (/(^|[^a-z])(no|nomor|kode|id|invoice|faktur|nota|ref|referensi|bukti|code)($|[^a-z])|invoice|faktur|nomor|kode|referensi|no\.\s?(trx|nota|faktur|inv|dok|bpk|kwitansi|bukti)/.test(n)) return 'id';
    if (/tanggal|tgl|\bdate|waktu|bulan|periode|\bmasa|tahun|\byear|\bmonth|quarter|kuartal|\bday\b/.test(n)) return 'date';
    if (/%|persen|\brate|tarif|rasio|ratio|margin|porsi|\bshare\b/.test(n)) return 'pct';
    return isNum ? 'amount' : 'text';
  }
  function voteStyle(vals) {
    var id = 0, en = 0;
    vals.forEach(function (s) {
      if (/\d{1,3}(\.\d{3})+(?!\d)/.test(s)) id++;
      if (/\d,\d{1,2}(?!\d)/.test(s)) id++;
      if (/\d{1,3}(,\d{3})+(?!\d)/.test(s)) en++;
      if (/\d\.\d{1,2}(?!\d)/.test(s)) en++;
    });
    return id >= en ? 'id' : 'en';
  }

  /* grid: array baris berupa array string. meta: {header, sheet, delimiter, encoding} */
  function buildTable(grid, meta) {
    meta = meta || {};
    var rows0 = grid.map(function (r) { return Array.isArray(r) ? r : r.cells; });
    if (!rows0.length) return null;
    var ncol = rows0.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    var firstRow = rows0[0].map(function (c) { return String(c == null ? '' : c).trim(); });
    var hasHeader = meta.header != null ? meta.header : rows0.length > 1 && firstRow.filter(function (c) { return c && !cellNumber(c.split('|')[0], 'id'); }).length >= Math.ceil(ncol * 0.5);
    var names = hasHeader ? firstRow.map(function (c, i) { return cleanName(c) || ('Kolom ' + (i + 1)); }) : null;
    var start = hasHeader ? 1 : 0;
    var rawRows = [], i, j, r;
    for (i = start; i < rows0.length; i++) {
      r = { n: (grid[i].n != null ? grid[i].n : i + 1), cells: [] };
      for (j = 0; j < ncol; j++) r.cells.push(rows0[i][j] == null ? '' : String(rows0[i][j]).trim());
      if (r.cells.some(function (c) { return c !== ''; })) rawRows.push(r);
    }
    if (!rawRows.length) return null;
    var styles = [], numeric = [], marker = [];
    for (j = 0; j < ncol; j++) {
      var vals = [];
      marker[j] = false;
      for (i = 0; i < rawRows.length; i++) {
        var cell = rawRows[i].cells[j], cut = cell.indexOf('|');
        if (cut > 0 && /^\d+(\.\d+)?\|\d+$/.test(cell)) { marker[j] = true; cell = cell.slice(0, cut); }
        if (cell !== '') vals.push(cell);
      }
      styles[j] = voteStyle(vals);
      numeric[j] = vals.length ? NUM_OK(vals.map(function (c) { return cellNumber(c, styles[j]); })) / vals.length >= 0.6 : false;
    }
    var columns = [], roles = [];
    for (j = 0; j < ncol; j++) {
      var nm = names ? names[j] : ('Kolom ' + (j + 1));
      var role = marker[j] ? 'date' : colRole(nm, numeric[j]);
      if (!names && role === 'amount' && numeric[j]) {
        var vs = rawRows.map(function (r2) { var c = cellNumber(r2.cells[j], styles[j]); return c && c.v; });
        var uniq = {}; vs.forEach(function (v) { if (v != null && isFinite(v)) uniq[v] = 1; });
        var ints = vs.every(function (v) { return v == null || Math.floor(v) === v; });
        var rising = true;
        for (i = 1; i < vs.length; i++) if (vs[i] != null && vs[i - 1] != null && vs[i] <= vs[i - 1]) rising = false;
        if (ints && Object.keys(uniq).length >= vs.length * 0.9 && rising) role = 'id';
      }
      roles[j] = role;
      columns.push({ name: nm, role: role, numeric: numeric[j] || role === 'date' });
    }
    var rows = [];
    for (i = 0; i < rawRows.length; i++) {
      var src = rawRows[i], cells = [], any = false;
      for (j = 0; j < ncol; j++) {
        var raw = src.cells[j], cut = raw.indexOf('|'), ts = null, v = null, pct = false;
        if (cut > 0 && /^\d+(\.\d+)?\|\d+$/.test(raw)) { ts = +raw.slice(cut + 1); raw = raw.slice(0, cut); v = +raw; any = true; }
        else if (raw !== '') {
          var cn = cellNumber(raw, styles[j]);
          if (cn) { v = cn.v; pct = cn.pct; any = true; }
          if (roles[j] === 'date') { ts = parseDate(raw); if (ts == null && cn && cn.v > 0 && cn.v < 80000) ts = excelSerial(cn.v); if (ts != null) any = true; }
        }
        cells.push(raw === '' && ts == null ? null : { raw: raw, v: v, ts: ts, pct: pct });
      }
      if (any) rows.push({ n: src.n, c: cells });
    }
    return { columns: columns, rows: rows, hasHeader: hasHeader, style: styles, meta: meta };
  }

  /* ---------- dokumen: baris teks -> tabel tersirat ---------- */
  function lineNumbers(lines, style) {
    return lines.map(function (ln) {
      var text = typeof ln === 'string' ? ln : ln.text;
      return findNumbers(text, style).map(function (n) {
        n.page = ln.page || null; return n;
      });
    });
  }
  function inferLines(lines, style) {
    var cand = [], counts = {}, bestLen = 0, bestN = 0, i;
    var nums = lineNumbers(lines, style);
    for (i = 0; i < nums.length; i++) {
      var keep = nums[i].filter(function (n) { return n.kind === 'amount' && n.v !== 0; });
      if (keep.length >= 2) { cand.push({ i: i, nums: keep, len: keep.length }); counts[keep.length] = (counts[keep.length] || 0) + 1; }
    }
    Object.keys(counts).forEach(function (k) { if (counts[k] > bestN) { bestN = counts[k]; bestLen = +k; } });
    if (!bestN || bestN < 4) return null;
    var cols = [], j;
    for (j = 0; j < bestLen; j++) cols.push({ name: 'Nilai ' + (j + 1), role: 'amount', numeric: true });
    var rows = [];
    for (i = 0; i < cand.length; i++) {
      if (cand[i].len !== bestLen) continue;
      rows.push({ n: cand[i].i + 1, c: cand[i].nums.map(function (n) { return { raw: n.raw, v: n.v, ts: null, pct: false }; }), line: lines[cand[i].i] });
    }
    return { columns: cols, rows: rows, hasHeader: false, style: style, inferred: true, meta: {} };
  }

  T.parseNum = parseNum; T.detectStyle = detectStyle; T.findNumbers = findNumbers; T.cellNumber = cellNumber;
  T.parseDate = parseDate; T.maskDates = maskDates; T.excelSerial = excelSerial; T.decode = decode; T.detectDelim = detectDelim;
  T.parseCsv = parseCsv; T.cleanName = cleanName; T.zipRead = zipRead; T.xml = xml; T.all = all; T.first = first;
  T.parseXlsx = parseXlsx; T.parseDocx = parseDocx; T.buildTable = buildTable; T.lineNumbers = lineNumbers; T.inferLines = inferLines;
  FX.T = T;
})(window.FX);
