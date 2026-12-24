# Panduan Admin tany.ai

Panduan ini ditujukan untuk operator non-developer yang mengelola knowledge base tany.ai sebelum rilis v1.0.0. Semua langkah mengacu pada panel admin bawaan (`/admin`).

## 1. Masuk ke Panel Admin
1. Buka `https://tanyai.app/login` (atau URL staging Anda).
2. Masukkan email dan password yang diberikan saat provisioning. Seeder tidak menyediakan kredensial default.
3. Setelah berhasil login, Anda akan diarahkan ke dashboard admin. Middleware akan mengarahkan ulang ke halaman login jika token hilang atau kadaluarsa, dan ke halaman 403 bila akun tidak memiliki role `admin`.

## 2. Ringkasan Dashboard
- Halaman `/admin` menampilkan status singkat knowledge base (profil terkahir diperbarui, jumlah layanan aktif, proyek featured, dsb.). Komponen sidebar mengingatkan bahwa seluruh data di panel menjadi sumber jawaban AI.
- Setiap modul (Profil, Skills, Services, Projects) dapat diakses melalui menu di sisi kiri.

## 3. Mengelola Profil & Kontak
1. Masuk ke `/admin/profile`.
2. Lengkapi nama, jabatan, bio singkat, email, telepon, lokasi, dan URL avatar.
3. Klik **Simpan perubahan**. Form memvalidasi input menggunakan skema Zod dan menampilkan pesan sukses atau error per-field jika ada kendala.
4. Avatar dapat diisi dengan menempelkan URL HTTPS dari storage/CDN yang diizinkan atau melalui uploader bawaan (lihat bagian Upload di bawah). URL ke host lain akan ditolak backend.

## 4. Mengelola Skills
1. Masuk ke `/admin/skills`.
2. Tambahkan skill baru via field input lalu tekan **Tambah**.
3. Gunakan tombol panah/drag & drop untuk mengatur urutan prioritas. Urutan paling atas akan muncul lebih dulu di prompt AI.
4. Tekan ikon hapus untuk menghilangkan skill. Konfirmasi dialog akan muncul sebelum data dihapus.

## 5. Mengelola Services
1. Masuk ke `/admin/services` lalu klik **Tambah Layanan**.
2. Isi nama, durasi, deskripsi singkat, harga minimum/maksimum, dan mata uang. Toggle **Aktif** menentukan apakah layanan tampil di knowledge base publik.
3. Setelah tersimpan, layanan baru muncul di tabel. Gunakan tombol drag untuk mengatur urutan; perubahan akan tersimpan otomatis ke backend dan memicu invalidasi cache knowledge base.
4. Toggle status layanan untuk menyembunyikan/menampilkan di chat publik. Endpoint backend hanya mengembalikan layanan `is_active = TRUE`, jadi pastikan minimal satu layanan aktif agar snippet chat tetap informatif.

Jika request reorder gagal, UI mengembalikan daftar ke urutan sebelumnya dan
menampilkan error. Jangan menganggap urutan optimistis sudah tersimpan sampai
request berhasil.

## 6. Mengelola Projects
1. Masuk ke `/admin/projects`.
2. Klik **Tambah Proyek** untuk membuka editor baru, lengkapi judul, deskripsi, kategori, URL, serta tech stack (bisa menambah banyak item).
3. Gunakan toggle **Featured** agar proyek muncul di highlight chat & landing page terlebih dahulu.
4. Seret baris tabel untuk mengatur urutan tampilan; gunakan tombol **Edit** atau **Hapus** sesuai kebutuhan.

## 7. Upload Avatar & Gambar Proyek
- Komponen **ImageUploader** menerima file drag & drop atau klik untuk memilih file. Setelah upload berhasil, field otomatis terisi dengan URL publik storage.
- Backend membatasi ukuran file (`UPLOAD_MAX_MB`, default 5MB), memverifikasi MIME dan mendukung JPEG/PNG/WebP/SVG (SVG harus diaktifkan eksplisit). Payload disanitasi agar bebas script sebelum disimpan.
- Untuk CDN avatar custom, operator deployment harus menambahkan hostname ke `AVATAR_ALLOWED_HOSTS` backend dan environment build Next.js. Allowlist membandingkan scheme/host/port secara exact; gunakan HTTPS dan jangan masukkan endpoint storage internal.
- Jika upload gagal, periksa pesan error pada panel. Log API juga menuliskan metadata (mime, size, key, latency) untuk debugging.

## 8. Best Practice Operasional
- **Jangan menonaktifkan semua layanan**: chat snippet hanya menampilkan layanan aktif. Minimal satu layanan harus aktif agar calon klien mendapat konteks.
- **Gunakan urutan untuk prioritas**: layanan & proyek dengan urutan lebih rendah muncul lebih awal di prompt. Manfaatkan drag & drop setelah mengisi data baru.
- **Perhatikan rate limit**: login dan upload dibatasi per menit. Jika menemukan pesan error `too many requests`, tunggu beberapa detik sebelum mencoba lagi.
- **Gunakan bahasa profesional**: semua teks yang diisikan akan muncul dalam jawaban AI tanpa modifikasi tambahan.
- **Hormati preferensi reduced motion**: animasi berat pada kartu, cursor spotlight, tilt, dan efek magnetik otomatis dikurangi atau dinonaktifkan pada perangkat mobile/pointer kasar serta ketika pengguna memilih reduced motion.
- **Visibilitas item eksternal**: toggle hide bersifat manual. Sync berikutnya mempertahankan nilai visibility tersebut, sehingga item yang disembunyikan tidak muncul kembali hanya karena konten disinkronkan.

## 9. Troubleshooting Umum
| Gejala | Penyebab | Solusi |
| --- | --- | --- |
| Upload gagal dengan pesan `unsupported media type` | Tipe file tidak ada di whitelist atau SVG belum diizinkan | Pastikan file JPEG/PNG/WebP, atau aktifkan `ALLOW_SVG=true` di environment backend jika perlu. |
| Mendapat `Sesi berakhir` saat berpindah halaman admin | JWT access token kadaluarsa atau tidak valid | Login ulang. Middleware otomatis menghapus cookie dan mengarahkan ke halaman login ketika token invalid. |
| Chat publik belum menampilkan perubahan terbaru | Cache knowledge base masih dalam TTL | Tunggu ±1 menit atau lakukan perubahan tambahan (misal update layanan) untuk memicu invalidasi manual. |
| Login ditolak meski kredensial benar | Rate limit login tercapai (5/min default) | Tunggu 1-2 menit sebelum mencoba kembali atau tingkatkan nilai `LOGIN_RATE_LIMIT_PER_MIN` jika diperlukan di lingkungan staging. |
| Reorder kembali ke urutan lama | Request reorder gagal atau ditolak | Periksa error API dan coba lagi. UI sengaja melakukan rollback agar tampilan tidak mengklaim perubahan yang belum tersimpan. |
| Avatar ditolak | Host bukan allowlist HTTPS | Gunakan uploader atau tambahkan hostname CDN publik ke `AVATAR_ALLOWED_HOSTS` dan konfigurasi build frontend, lalu deploy ulang. |
| Sync/reindex menampilkan job berjalan | Operasi panjang diproses di background | Buka status job melalui `GET /api/admin/jobs/{id}`. Tunggu hingga `succeeded`/`failed`; sync dan reindex tidak dapat berjalan bersamaan. |

Jika kendala berlanjut, hubungi tim developer dengan menyertakan timestamp, endpoint, dan payload yang digunakan agar dapat ditelusuri melalui log JSON backend.
