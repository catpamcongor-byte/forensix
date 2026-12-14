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

## Deploy

1. **Render** (situs statis): sudah ada `render.yaml` di akar repositori ini.
   Di dashboard.render.com pilih **New -> Blueprint**, hubungkan repositori ini,
   lalu **Deploy Blueprint**. Alamat: `https://forensix.onrender.com`
   (ubah `name:` di render.yaml bila nama sudah diambil orang).
2. **GitHub Pages**: **Settings -> Pages -> Deploy from a branch -> main -> / (root)**.
   Alamat: `https://<nama-akun>.github.io/<nama-repo>/`
3. **Cloudflare Pages**: seret isi repositori ini (atau zip dari folder ini)
   ke Workers & Pages -> Create -> Pages -> Upload assets.

Batas paket gratis (diverifikasi 14 Des 2026 dari dokumentasi resmi masing-masing):

| Batas | GitHub Pages | Render (Hobby) |
| --- | --- | --- |
| Ukuran / lebar jalur | situs maks 1 GB; 100 GB/bulan (batas lunak) | 5 GB/bulan |
| Bangun / pipeline | 10 build/jam (batas lunak) | 500 menit/bulan |
| Unggah web GitHub | 100 berkas sekaligus; 25 MiB per berkas | - |

## Lisensi pustaka pihak ketiga

`vendor/` memuat Tesseract.js (Apache-2.0), pdf.js (Apache-2.0), dan fonta Noto
(OFL) beserta salinan lisensinya. Aplikasi ini (css/, js/, index.html) adalah
karya milik pembuat repositori.
