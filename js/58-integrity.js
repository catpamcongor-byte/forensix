/* Integritas data: urutan nomor (celah & ganda), baris ganda, angka bulat, sel kosong, halaman tanpa teks. */
(function (FX) {
  'use strict';
  var I = {};

  function norm(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function rowText(row, skip) {
    var out = [], i;
    for (i = 0; i < row.c.length && out.length < 4; i++) if (!skip[i] && row.c[i] && row.c[i].raw !== '') out.push(row.c[i].raw);
    return out.join(' · ');
  }
  function idValue(cell) {
    if (!cell || cell.raw === '') return null;
    if (cell.v != null && Math.floor(cell.v) === cell.v && !/[^\d.,\s\-/]/.test(cell.raw)) return cell.v;
    var m = String(cell.raw).match(/(\d+)\D*$/);
    return m ? parseInt(m[1], 10) : null;
  }
  function idPrefix(cell) { return String(cell && cell.raw != null ? cell.raw : '').replace(/\d+\D*$/, '').trim(); }

  I.run = function (ds, all) {
    var findings = [], score = 0, parts = [], ev = [], i;
    var amts = all.filter(function (x) { return Math.abs(x.v) >= 1000; });
    if (amts.length >= 20) {
      var round = amts.filter(function (x) { return Math.round(Math.abs(x.v)) % 1000 === 0; }), share = round.length / amts.length;
      if (share > 0.25) {
        var rs = Math.min(40, Math.round((share - 0.25) * 80));
        score += rs;
        parts.push('angka bulat ' + FX.pct(share, 0));
        findings.push({
          id: 'round', sev: share > 0.6 && amts.length >= 50 ? 'low' : 'info', title: FX.num(round.length) + ' dari ' + FX.num(amts.length) + ' angka adalah kelipatan Rp 1.000 (' + FX.pct(share, 1) + ')',
          detail: 'Banyaknya angka bulat bisa berarti nilai ditaksir atau dibulatkan saat entri. Pada daftar harga resmi hal ini wajar; pada bukti transaksi rupiah biasanya tidak selalu bulat.',
          evidence: [{ label: 'Angka ≥ Rp 1.000', value: FX.num(amts.length) }, { label: 'Kelipatan 1.000', value: FX.num(round.length) + ' (' + FX.pct(share, 1) + ')' }],
          rows: round.slice(0, 10).map(function (x) { return { row: x.row, page: x.page, text: x.raw, amount: x.v }; }),
          rec: 'Telusuri asal angka bulat: apakah berasal dari taksiran, kontrak, atau entri manual.'
        });
      }
    }
    if (ds.kind === 'table' && ds.rows.length >= 10) {
      var roles = ds.columns.map(function (c) { return c.role; }), j, k;
      // --- urutan nomor ---
      var idj = -1;
      for (j = 0; j < roles.length; j++) if (roles[j] === 'id') { idj = j; break; }
      if (idj >= 0) {
        var groups = {};
        ds.rows.forEach(function (r) {
          var c = r.c[idj], v = idValue(c);
          if (v == null) return;
          var p = idPrefix(c);
          (groups[p] = groups[p] || []).push({ v: v, row: r.n });
        });
        var gaps = 0, ranges = [], dups = [], total = 0;
        Object.keys(groups).forEach(function (p) {
          var g = groups[p].sort(function (a, b) { return a.v - b.v; });
          var diffs = {}, prev = null, seen = {};
          g.forEach(function (x) {
            if (prev != null && x.v > prev.v) { var d = x.v - prev.v; diffs[d] = (diffs[d] || 0) + 1; }
            if (seen[x.v]) dups.push(x); else seen[x.v] = 1;
            prev = x;
          });
          var bestD = 0, bestN = 0, nd = 0;
          for (var key in diffs) { nd += diffs[key]; if (diffs[key] > bestN) { bestN = diffs[key]; bestD = +key; } }
          if (bestD <= 0 || nd < 5 || bestN / nd < 0.7) return; // bukan urutan beraturan
          total += g.length;
          prev = null;
          g.forEach(function (x) {
            if (prev != null && x.v > prev.v) {
              var d2 = x.v - prev.v;
              if (d2 > bestD) {
                var missing = Math.round(d2 / bestD) - 1;
                if (d2 % bestD !== 0) missing = Math.max(1, Math.floor(d2 / bestD) - 1);
                gaps += missing;
                if (ranges.length < 8) ranges.push((p || '') + (prev.v + bestD) + '–' + (x.v - bestD));
              }
            }
            prev = x;
          });
        });
        if (gaps > 0) {
          score += Math.min(35, 3 * gaps);
          parts.push(gaps + ' nomor hilang');
          findings.push({
            id: 'seq-gap', sev: gaps >= 10 ? 'medium' : 'low', title: gaps + ' nomor tidak ditemukan dalam urutan "' + ds.columns[idj].name + '"',
            detail: 'Dari ' + FX.num(total) + ' nomor beraturan, terdapat ' + gaps + ' celah. Celah bisa wajar (nota dibatalkan, berkas tidak disertakan); pola celah berkala perlu dicek.',
            evidence: [{ label: 'Nomor diperiksa', value: FX.num(total) }, { label: 'Celah', value: FX.num(gaps) }],
            rows: ranges.map(function (r) { return { text: 'hilang: ' + r }; }),
            rec: 'Minta daftar lengkap nomor dari unit terkait dan cocokkan nomor yang hilang.'
          });
        }
        if (dups.length) {
          score += Math.min(30, 15 * dups.length);
          parts.push(dups.length + ' nomor ganda');
          findings.push({
            id: 'seq-dup', sev: dups.length >= 2 ? 'medium' : 'low', title: dups.length + ' nomor ganda pada kolom "' + ds.columns[idj].name + '"',
            detail: 'Nomor yang sama dipakai lebih dari sekali — penanda kuat dokumen diganda atau dibuat ulang.',
            evidence: [{ label: 'Nomor ganda', value: FX.num(dups.length) }],
            rows: dups.slice(0, 10).map(function (x) { return { row: x.row, text: 'nomor ' + x.v }; }),
            rec: 'Ambil dokumen fisik/digital untuk setiap nomor ganda dan bandingkan isinya.'
          });
        }
      }
      // --- baris ganda (di luar kolom nomor) ---
      var skip = roles.map(function (r) { return r === 'id'; }), map = {}, order = [];
      ds.rows.forEach(function (r) {
        var parts = [];
        for (j = 0; j < r.c.length; j++) if (!skip[j] && r.c[j] && norm(r.c[j].raw) !== '') parts.push(norm(r.c[j].raw));
        if (parts.length < 2) return;
        var key = parts.join('|');
        if (!map[key]) { map[key] = []; order.push(key); }
        map[key].push(r);
      });
      var dupGroups = order.filter(function (key) { return map[key].length > 1; });
      var dupCount = dupGroups.reduce(function (s, key) { return s + map[key].length - 1; }, 0);
      if (dupCount > 0) {
        score += Math.min(60, 20 * dupGroups.length);
        parts.push(dupCount + ' baris ganda');
        findings.push({
          id: 'dup', sev: dupGroups.length >= 2 || dupCount >= 3 ? 'medium' : 'low', title: dupCount + ' baris ganda (' + dupGroups.length + ' kelompok transaksi identik)',
          detail: 'Baris dengan isi sama persis (tanggal, keterangan, jumlah) muncul lebih dari sekali. Bisa pembayaran dicatat dua kali, bisa juga transaksi sah yang kebetulan sama.',
          evidence: [{ label: 'Kelompok', value: FX.num(dupGroups.length) }, { label: 'Baris berlebih', value: FX.num(dupCount) }],
          rows: dupGroups.slice(0, 6).map(function (key) { var rr = map[key]; return { row: rr[1].n, text: 'baris ' + rr.map(function (x) { return '#' + x.n; }).join(', ') + ' · ' + rowText(rr[0], skip) }; }),
          rec: 'Periksa bukti bayar untuk setiap kelompok ganda; tandai yang sah di sistem asal.'
        });
      }
      // --- sel kosong pada kolom numerik ---
      var blanks = 0, cells = 0;
      for (j = 0; j < ds.columns.length; j++) {
        if (!ds.columns[j].numeric || roles[j] === 'id') continue;
        for (i = 0; i < ds.rows.length; i++) { cells++; var c = ds.rows[i].c[j]; if (!c || c.raw === '') blanks++; }
      }
      if (cells) {
        var bs = blanks / cells;
        if (bs > 0.2) {
          score += Math.min(30, Math.round(bs * 50));
          parts.push('sel kosong ' + FX.pct(bs, 0));
          findings.push({ id: 'blank', sev: 'info', title: 'Kolom numerik memiliki sel kosong (' + FX.pct(bs, 1) + ')', detail: blanks + ' dari ' + cells + ' sel kolom numerik kosong. Nilai kosong dilewati pemeriksaan; pastikan itu memang tidak ada, bukan gagal terbaca.', evidence: [{ label: 'Sel kosong', value: FX.num(blanks) + ' / ' + FX.num(cells) }], rows: [], rec: 'Cek format berkas asal; kolom yang seharusnya terisi perlu dilengkapi.' });
        }
      }
    } else if (ds.kind === 'doc' && ds.pages) {
      var blank = ds.pages.filter(function (p) { return p.source === 'kosong'; });
      if (blank.length) {
        score += Math.min(30, 10 * blank.length);
        parts.push(blank.length + ' halaman tanpa teks');
        findings.push({ id: 'blank-page', sev: 'info', title: blank.length + ' halaman tanpa teks yang terbaca', detail: 'Halaman ' + blank.slice(0, 12).map(function (p) { return p.n; }).join(', ') + (blank.length > 12 ? '…' : '') + ' tidak punya lapisan teks' + (ds.stats && ds.stats.ocrPages ? '' : ' dan tidak di-OCR') + '. Gambar/hasil pindai di dalamnya perlu OCR yang aktif dan koneksi pustaka yang berhasil.', evidence: [], rows: [], rec: 'Periksa halaman tersebut secara manual atau aktifkan OCR lalu analisis ulang.' });
      }
    }
    score = Math.min(100, score);
    return { score: score, findings: findings, notes: [], note: parts.length ? parts.join(' · ') : 'bersih' };
  };
  FX.I = I;
})(window.FX);
