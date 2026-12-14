# Forensix AI Scanner (v3.0)

Pemindai forensik data yang berjalan **100% di peramban** — tanpa server, tanpa
pengunggahan berkas. Analisis yang tersedia:

- Uji **Benford** pada angka penting (jumlah, harga, qty)
- **Relasi antar-akun**: qty x harga vs jumlah, PPN vs tarif, nomor nota ganda
- Model AI **Isolation Forest** + skor risiko 0-100 dengan temuan terprioritas
- Riwayat audit tersimpan di **IndexedDB** peramban; ekspor laporan **PDF / TXT / CSV**

Berkas yang dibaca: JPG/PNG/WEBP (OCR), PDF (lapisan teks + halaman pindai via OCR),
DOCX (+ gambar di dalamnya), XLSX/XLSM, CSV/TSV/TXT. Maks 20 MB per berkas; OCR
maks 30 halaman PDF dan 4 gambar Word. Pustaka lokal: tesseract.js 5.1.1 · tesseract.js-core 5.1.0 · pdf.js 3.11.174.

## Privasi

Seluruh analisis berjalan di peramban pengguna. **Tidak ada berkas yang diunggah
ke server mana pun** — bukti: repositori ini hanya berisi berkas statis, tanpa
kode sisi-server dan tanpa endpoint penerima data.

## Menjalankan di komputer sendiri

Pustaka OCR dan pdf.js memuat worker/WASM yang ditolak lewat file://, jadi gunakan
server lokal:

    python3 -m http.server 8080

lalu buka http://localhost:8080.

## Deploy — hosting statis gratis, tanpa kartu kredit

**GitHub Pages adalah tuan rumah utama repositori ini.** Situs tayang di:
<https://catpamcongor-byte.github.io/forensix/>

Untuk repo lain, nyalakan lewat **Settings → Pages → Deploy from a branch →
main → / (root)**. Setiap `git push` ke `main` otomatis membangun ulang situs.

> Render dikeluarkan dari daftar: paket gratisnya meminta kartu kredit.
> Semua angka di bawah diverifikasi 14 Des 2026 dari dokumentasi resmi
> masing-masing platform.

| | GitHub Pages | Cloudflare Pages | Netlify Free | Vercel Hobby |
| --- | --- | --- | --- | --- |
| Bandwidth / bulan | 100 GB (batas lunak) | tanpa batas yang dipublikasikan | pool 300 kredit: 20 kredit/GB, deploy 15 kredit, 2 kredit/10rb request | 100 GB data transfer |
| Build | 10/jam (lunak); maks 10 menit | 500/bulan; 1 bersamaan | dari pool kredit | 100 deploy/hari; maks 45 menit |
| Ukuran | situs maks 1 GB | 20.000 berkas; 25 MiB/aset | — | unggah sumber 100 MB |
| Kartu kredit | tidak perlu | tidak perlu | tidak perlu | tidak perlu |
| Catatan | tidak pernah tidur | — | lewat batas = dijeda, tidak ditagih | non-komersial (fair use) |

**Cloudflare Pages** (cadangan bila butuh bandwidth sangat besar): Workers & Pages
→ Create → Pages → **Upload assets** → seret isi repositori ini.
Alamat: `https://<nama-proyek>.pages.dev`.

## Lisensi pustaka pihak ketiga

`vendor/` memuat Tesseract.js (Apache-2.0), pdf.js (Apache-2.0), dan fonta Noto
(OFL) beserta salinan lisensinya. Aplikasi ini (css/, js/, index.html) adalah
karya milik pembuat repositori.
