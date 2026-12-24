# Integrasi Konten noahis.me

Integrasi ini memungkinkan Tany.AI menarik proyek, layanan, dan artikel terbaru dari situs [noahis.me](https://noahis.me) secara otomatis. Konten yang berhasil disinkronkan akan muncul di basis pengetahuan serta dapat digunakan builder prompt saat merespons percakapan.

> **Status QA (v1.1.0):** Sinkronisasi CLI/UI, workflow terjadwal, prompt builder, dan chat AI telah divalidasi end-to-end. Laporan lengkapnya diarsipkan di [`archive/QA_RELEASE_V1.1.0.md`](archive/QA_RELEASE_V1.1.0.md).

## Alur singkat
1. **Sumber eksternal** disimpan di tabel `external_sources`.
2. **Ingestion service** mengambil sitemap dan halaman HTML, menghormati `robots.txt`, ETag, dan header `Last-Modified`.
3. **Konten ter-normalisasi** disimpan di `external_items` dan disatukan dengan proyek/layanan internal saat membangun blok prompt.
4. Admin dapat memicu sinkronisasi manual melalui UI maupun CLI. Request UI
   mengembalikan job ID agar pekerjaan crawling tidak terikat timeout HTTP.

## Variabel lingkungan
| Nama | Deskripsi | Contoh |
| ---- | --------- | ------ |
| `EXTERNAL_SOURCES_DEFAULT` | Daftar sumber bawaan dalam format JSON. Akan dibuat/diupdate ketika API dijalankan atau perintah sinkronisasi dipanggil. | `[{"name":"noahis.me","base_url":"https://noahis.me","type":"auto","enabled":true}]` |
| `HTTP_TIMEOUT_MS` | Timeout HTTP ingestion (ms). Default `8000`. | `12000` |
| `EXTERNAL_RATE_LIMIT_RPM` | Batas request per menit saat crawling. Default `30`. | `45` |
| `EXTERNAL_DOMAIN_ALLOWLIST` | Daftar domain yang diizinkan. Gunakan koma sebagai pemisah. | `noahis.me,www.noahis.me` |

> **Catatan:** Jika `EXTERNAL_SOURCES_DEFAULT` tidak di-set, aplikasi otomatis memakai konfigurasi default (`noahis.me`). Pastikan string JSON valid (gunakan kutip ganda) agar parsing tidak gagal saat start-up.

## Menjalankan sinkronisasi manual
### Via CLI
1. Pastikan database sudah dimigrasi dan berisi kredensial admin.
2. Eksekusi perintah berikut di akar repo:
   ```bash
   make external-sync
   ```
3. Output JSON berisi ringkasan status setiap sumber:
   ```json
   {
     "completedAt": "2024-12-12T12:00:00Z",
     "results": [
       {"id": "...", "name": "noahis.me", "status": "ok", "items": 12}
     ]
   }
   ```

Perintah ini menggunakan konfigurasi yang sama dengan aplikasi utama, termasuk env `POSTGRES_URL` dan `JWT_SECRET`. Pastikan variabel tersebut tersedia (gunakan `.env` backend bila perlu).

### Via UI Admin
1. Masuk ke `/admin/integrations` dengan akun admin.
2. Klik **"Sinkron sekarang"** pada sumber yang diinginkan.
3. Setelah sukses, tabel konten akan menampilkan item terbaru. Anda dapat mematikan visibilitas tiap item lewat toggle tanpa menghapus data.

Sinkronisasi berikutnya mempertahankan nilai `visible` yang sudah diubah
manual. Artinya, item yang telah disembunyikan tidak otomatis tampil kembali
ketika judul atau isi remote berubah.

## Penjadwalan otomatis
Workflow GitHub Actions `external-sync.yml` menjalankan `make external-sync` terjadwal. Set secret repository `EXTERNAL_SYNC_POSTGRES_URL`; tanpa secret itu workflow dilewati. Workflow akan gagal bila sinkronisasi error sehingga dapat dipantau lewat notifikasi GitHub.

Hasil sinkronisasi dijaga idempoten berkat validasi hash konten dan pemanfaatan ETag/Last-Modified.

### Resolusi Konflik & Pembaruan Konten
Ketika pipeline mendeteksi konten dengan URL yang sudah ada di database (`idx_external_items_source_url` unik berdasarkan `source_id` dan `LOWER(url)`):
1. Jika konten mengalami perubahan (nilai `hash` baru), database mendeteksi konflik pada URL tersebut dan melakukan `UPDATE` (upsert).
2. Data yang diperbarui mencakup `title`, `hash` (nilai hash baru), `summary`, `content`, `metadata`, `published_at`, dan `updated_at`. Nilai `visible` yang telah disimpan admin dipertahankan saat conflict upsert.
3. Skema ini mencegah terjadinya kegagalan duplikasi (`SQLSTATE 23505`) dan memastikan data disinkronkan secara mulus.

### Keamanan Redirect
Ingestion hanya mengikuti redirect yang divalidasi ulang. Setiap tujuan harus
tetap HTTPS, berada pada domain allowlist, dan resolve ke alamat publik; host
localhost, private, link-local, loopback, dan endpoint metadata cloud diblokir.
Menambahkan domain ke `EXTERNAL_DOMAIN_ALLOWLIST` berarti mempercayai seluruh
redirect HTTPS publik dari domain tersebut, jadi tinjau sumber sebelum
menambahkannya.

## Troubleshooting
- **Kegagalan Unique Constraint (SQLSTATE 23505):** Jika sinkronisasi memunculkan error duplikasi kunci pada `idx_external_items_source_url`, pastikan repositori menggunakan target `ON CONFLICT (source_id, LOWER(url))` alih-alih `(source_id, hash)`. Karena URL merupakan bagian dari parameter hash, perubahan konten akan mengubah hash tapi tidak mengubah URL, sehingga target konflik harus berada pada tingkat URL.
- **Sinkronisasi melewatkan konten baru:** pastikan server remote mengirim ETag/Last-Modified.
- **Permintaan diblokir:** cek `EXTERNAL_DOMAIN_ALLOWLIST` serta `robots.txt`. Ingestion tidak akan mengakses domain yang tidak ada di allowlist atau dilarang oleh robots.
- **Redirect diblokir:** pastikan URL akhir tetap HTTPS dan resolve ke alamat publik yang tidak termasuk localhost/private/link-local/metadata. Redirect ke alamat internal memang ditolak untuk mencegah SSRF.
- **HTML berformat kompleks:** Sanitizer berbasis [bluemonday](https://github.com/microcosm-cc/bluemonday) menghapus script/iframe. Jika informasi penting hilang, pertimbangkan untuk memperkaya metadata melalui `metadata` JSON.
- **Konten tidak muncul di chat:** Pastikan item `visible = true`. Prompt builder hanya mengambil item aktif dan menggabungkannya sebagai blok "Portofolio unggulan" serta "Update terbaru".

## Referensi tabel

Tabel `external_sources` dan `external_items` dijelaskan di [`DATA-MODEL.md`](DATA-MODEL.md).
