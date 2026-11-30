# TirtaWarga — Aplikasi Pencatatan Meteran Air Perumahan

Aplikasi web full-stack (**React + Vite + Tailwind CSS + Express + SQLite**) untuk pencatatan meteran air perumahan dengan 3 peran pengguna (**Warga**, **Ketua RT**, dan **Admin**), verifikasi foto bukti meteran, pengaturan tarif per kubik dinamis, serta analitik **Sankey Cost**.

## Fitur Utama

### 1. Warga
- **Foto & Upload Meteran Air**: Ambil foto langsung dari kamera atau unggah gambar bukti meteran, dilengkapi tombol **Pindai Angka Otomatis (OCR)** berbasis Tesseract.js (mengacu pada `Aybis/pdam`).
- **Perhitungan Tagihan Otomatis**: Membandingkan angka meteran bulan ini dengan bulan sebelumnya secara real-time beserta rincian tiap blok tarif.
- **Analitik Sankey Cost & Tren Bulanan**: Melihat aliran pemakaian air (`m³`) hingga biaya per komponen (`Rp`) dan status pembayaran.

### 2. Ketua RT
- **Verifikasi Foto & Tagihan**: Memeriksa foto meteran warga (zoom & putar gambar), membandingkan meter bulan lalu vs bulan ini, mendeteksi lonjakan pemakaian, melakukan koreksi angka meter bila perlu, lalu **Setujui** atau **Tolak** dengan catatan.
- **Pantau Semua Warga & Pilih Warga Tertentu**: Melihat analitik Sankey Cost agregat seluruh perumahan **atau** memilih satu warga tertentu untuk melihat riwayat, foto, dan Sankey Cost individu.
- **Update Tarif Per Kubik (`m³`)**: Mengubah skema tarif (*Paket Dasar + Blok Progresif*, *Progresif Penuh*, atau *Tarif Flat per m³*), biaya admin, dan menguji langsung lewat **Simulasi Tagihan**.

### 3. Admin
- **CRUD Manajemen Akun**: Tambah, ubah, aktifkan/nonaktifkan, reset kata sandi, dan hapus akun untuk semua peran (**Warga**, **Ketua RT**, **Admin**).
- **Analitik Sankey Cost & Pengaturan Tarif**: Akses analitik penuh seluruh warga maupun per warga.

## Menjalankan Aplikasi

```bash
cd pdam-perumahan
npm install
npm run dev
```

- Frontend (Vite): `http://127.0.0.1:5173`
- Backend API (Express + SQLite): `http://127.0.0.1:3001`

Atau jalankan dalam mode produksi:

```bash
npm run build
npm start
```

## Akun Demo Bawaan

| Peran | Username | Kata Sandi | Keterangan |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin` | `admin123` | Kelola semua akun (CRUD) |
| **Ketua RT** | `pakrt` | `rt123` | Verifikasi foto, pilih warga, atur tarif/m³ |
| **Warga** | `budi` | `warga123` | Blok A-01 (ada data pending verifikasi RT) |
| **Warga** | `rina` | `warga123` | Blok C-05 (siap uji upload foto bulan ini) |
| **Warga** | `agus` | `warga123` | Blok C-02 (contoh data ditolak untuk revisi) |
| **Warga** | `siti`, `zenith`, `dewi` | `warga123` | Data histori warga lainnya |

## Menyesuaikan Rumus Perhitungan Tagihan

Seluruh logika perhitungan tagihan terpusat di satu file bersama untuk frontend dan backend:
- [`shared/billing.js`](shared/billing.js) — fungsi `calculateBill(currentReading, previousReading, tariffConfig)`
