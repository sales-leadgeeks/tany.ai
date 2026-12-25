# Panduan Admin tany.ai

Untuk operator non-developer yang mengelola isi situs dan jawaban asisten AI
lewat panel admin (`/admin`).

## 1. Masuk

1. Buka `/login` di situs Anda, lalu masukkan email dan password yang diberikan
   saat instalasi. Tidak ada akun bawaan.
2. Ikon mata menampilkan password yang diketik.
3. Kalau Anda membuka halaman admin sebelum masuk, Anda dikembalikan ke halaman
   itu setelah berhasil masuk.

Sesi yang berakhir membawa Anda kembali ke halaman login. Akun tanpa peran admin
melihat halaman "Akses ditolak".

Ganti password sementara Anda di **Pengaturan**. Perangkat lain otomatis keluar
setelah password diganti. Kalau sebuah perangkat hilang, gunakan **Keluar dari
semua perangkat** di halaman yang sama.

Panel ini tersedia dalam bahasa Indonesia dan Inggris. Ganti bahasanya di halaman
login atau di **Pengaturan**. Pengunjung memilih bahasa sendiri di situs publik.
Isi yang Anda tulis tampil apa adanya di kedua bahasa.

## 2. Menu

| Menu | Isi |
| --- | --- |
| Dasbor | Percakapan dan lead terbaru, lalu bahan yang dipakai asisten untuk menjawab |
| Profil | Nama, jabatan, bio, kontak, dan foto |
| Keahlian | Daftar keahlian sesuai prioritas |
| Layanan | Nama, deskripsi, harga, durasi, dan status tayang |
| Proyek | Portofolio, termasuk proyek unggulan |
| Lead | Pesan dari formulir kontak |
| Percakapan | Pertanyaan pengunjung dan jawaban asisten AI |
| Integrasi | Konten yang diambil dari situs lain |
| Personalisasi | Seberapa kuat gaya bicara Anda dipakai dalam jawaban |
| Analitik | Jumlah chat, waktu respons, dan lead per hari |
| Situs | Pemilik lain di instalasi ini. Hanya untuk admin instalasi, dan hanya kalau fiturnya aktif |
| Pengaturan | Password, sesi, tema, dan bahasa |

## 3. Mengubah data

**Profil.** Ubah isian, lalu tekan **Simpan perubahan** di bilah bawah. Isian yang
salah ditandai dengan penjelasannya. Kalau Anda meninggalkan halaman sebelum
menyimpan, panel meminta konfirmasi. Email dan telepon tampil di situs publik;
nomor telepon dipakai untuk tombol WhatsApp.

**Keahlian, Layanan, dan Proyek** bekerja dengan cara yang sama:

- **Cari dan saring** dengan kotak di atas daftar.
- **Tambah** dengan tombol di kanan atas; ubah atau hapus dengan ikon di tiap baris.
- **Urutkan** dengan menyeret gagang di kiri atau dengan tombol panah. Urutan
  langsung disimpan. Kalau gagal, urutan lama kembali dan pesan kesalahan muncul.
  Kosongkan pencarian dulu, karena urutan tidak bisa diubah selama daftar disaring.
- **Pilih beberapa baris** dengan kotak centang untuk menghapus, menampilkan,
  menyembunyikan, atau mengunggulkan semuanya sekaligus. Kotak pencarian berganti
  menjadi bilah tindakan selama ada baris yang dipilih.
- **Sakelar** pada Layanan menentukan apakah layanan tampil di situs dan dipakai
  asisten AI. Sakelar pada Proyek menjadikannya proyek unggulan, yang tampil lebih
  dulu.

Perubahan langsung terlihat di situs dan dipakai dalam jawaban berikutnya.

## 4. Gambar

- Seret file ke area gambar atau tekan **Unggah**. Gambar baru dipakai setelah
  formulir disimpan.
- Format JPG, PNG, atau WebP, maksimal 5 MB (diatur lewat `UPLOAD_MAX_MB`).
- Anda juga bisa menempelkan URL HTTPS, asalkan host-nya diizinkan oleh pengelola
  server (`AVATAR_ALLOWED_HOSTS`).
- Tanpa foto, atau kalau foto gagal dimuat, situs menampilkan inisial nama Anda.

## 5. Lead dan percakapan

- Keduanya bisa dicari. **Unduh CSV** menyimpan semua hasil pencarian, bukan hanya
  halaman yang terlihat. File bisa dibuka di Excel atau Google Sheets; waktunya
  dalam UTC.
- Isinya data pribadi pengunjung. Simpan file CSV di tempat yang aman dan hapus
  setelah selesai dipakai.
- Beberapa lead atau percakapan bisa dipilih dan dihapus sekaligus. Yang sudah
  dihapus tidak bisa dikembalikan.
- Hapus lead atau percakapan kalau pengunjung memintanya. Data lama juga terhapus
  otomatis; lihat [`DATA-PRIVACY.md`](DATA-PRIVACY.md).

## 6. Integrasi dan personalisasi

- **Sinkron sekarang** berjalan di latar belakang dan menampilkan hasilnya setelah
  selesai. Sinkronisasi dan pembaruan data gaya bicara tidak bisa berjalan
  bersamaan.
- Konten yang disembunyikan tetap tersembunyi setelah sinkronisasi berikutnya.
- Setelah banyak mengubah profil, layanan, atau proyek, buka **Personalisasi** dan
  tekan **Perbarui data**. Rinciannya ada di
  [`AI_PERSONALIZATION_GUIDE.md`](AI_PERSONALIZATION_GUIDE.md).

## 7. Pengaturan AI

- Pilih penyedia dan model yang menjawab pengunjung. Hanya penyedia yang API key-nya
  sudah diisi pengelola server yang bisa dipilih.
- Tekan **Kirim uji coba** sebelum menyimpan. Uji coba memakai pengaturan yang
  sedang tampil dan menunjukkan pesan kesalahan dari penyedia.
- **Cadangan** menjawab kalau penyedia utama gagal. Pertanyaan pengunjung bisa
  terkirim ke sana, jadi sebutkan di kebijakan privasi Anda.
- Perubahan langsung berlaku untuk pertanyaan berikutnya. **Kembalikan ke bawaan**
  memakai lagi pengaturan dari server.
- Biaya per hari dan per model ada di **Analitik**. Angkanya perkiraan; tagihan dari
  penyedia yang berlaku.
- Penjelasan tiap pilihan ada di [`AI_PROVIDERS.md`](AI_PROVIDERS.md).

## 8. Situs

Menu ini hanya ada kalau instalasi melayani beberapa pemilik, dan hanya untuk admin
instalasi. Setiap situs punya domain, isi, pengunjung, dan admin sendiri; admin sebuah
situs tidak bisa melihat situs lain maupun **Pengaturan AI**.

- **Tambah situs** membutuhkan domain dan akun admin pertama. Berikan password
  sementaranya lewat jalur yang aman, dan minta pemilik menggantinya di **Pengaturan**.
- **Hapus** menghapus semua isi, pengunjung, dan akun situs itu untuk selamanya.
  Unduh lead dan percakapan sebagai CSV dulu kalau masih dibutuhkan.

## 9. Saran

- Pastikan minimal satu layanan aktif.
- Tulis deskripsi layanan dengan jelas: asisten AI menjawab hanya dari data ini.
- Baca **Percakapan** secara berkala. Pertanyaan yang tidak terjawab menunjukkan
  data yang perlu ditambahkan.

## 10. Kalau ada masalah

| Gejala | Penyebab | Solusi |
| --- | --- | --- |
| "Tipe file ini tidak didukung" | File bukan JPG, PNG, atau WebP | Ubah formatnya. SVG hanya diterima kalau server mengizinkannya. |
| "Terlalu banyak percobaan" | Password salah lima kali berturut-turut | Tunggu; jedanya 30 detik sampai 15 menit. |
| "Sesi Anda sudah berakhir" | Sesi kedaluwarsa | Masuk lagi. |
| "Host gambar ini tidak diizinkan" | URL gambar dari situs lain | Gunakan tombol **Unggah**. |
| Hasil sinkronisasi belum tampil di situs | Situs menyimpan salinan data selama 1 menit | Tunggu sebentar, lalu muat ulang. |
| Analitik menampilkan pemberitahuan nonaktif | Pencatatan dimatikan di server | Minta pengelola server mengatur `ENABLE_ANALYTICS=true`. |
| Jawaban chat ditandai "mungkin tidak lengkap" | Semua penyedia AI gagal | Buka **Pengaturan AI** dan tekan **Kirim uji coba** untuk melihat penyebabnya. |
| Jawaban terpotong | Batas token terlalu kecil | Naikkan **Batas token jawaban** di **Pengaturan AI**. |
| "Data gaya bicara perlu diperbarui" | Model embedding baru diganti | Buka **Personalisasi** dan tekan **Perbarui data**. |

Saat menghubungi pengelola, sertakan waktu kejadian dan kode kesalahan yang tampil.
