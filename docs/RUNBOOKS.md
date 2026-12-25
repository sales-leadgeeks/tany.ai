# Runbook tany.ai

Langkah untuk insiden dan perawatan. Cara deploy, rollback aplikasi, dan arti
setiap metrik ada di [`DEPLOYMENT.md`](DEPLOYMENT.md); dokumen ini tidak
mengulanginya.

Contoh perintah memakai stack di [`deploy/compose.yml`](../deploy/compose.yml),
dijalankan dari foldernya di server. Di platform lain, pakai padanannya. Aturan
alert untuk Prometheus ada di [`deploy/alerts.yml`](../deploy/alerts.yml).

## Langkah pertama

1. Lihat dampaknya dari luar:

   ```bash
   scripts/smoke-test.sh https://example.com https://api.example.com
   ```

2. Tanyakan apa yang berubah. Kalau baru ada deployment, kembalikan dulu versi
   sebelumnya, lalu cari penyebabnya.
3. Lihat keadaan container dan log terakhir:

   ```bash
   docker compose ps -a
   docker compose logs --since 15m api | grep -E '"level":"(ERROR|WARN)"'
   ```

4. Punya `X-Request-ID` atau kode kesalahan dari pengguna? Cari nilainya di log
   frontend dan API. Satu `request_id` menghubungkan keduanya.
5. Catat waktu mulai, dampak, dan setiap tindakan. Catatan itu menjadi bahan
   evaluasi setelah insiden.

## Insiden

### API tidak menjawab

| Yang terlihat | Penyebab | Tindakan |
| --- | --- | --- |
| Container `api` terus restart, log `api_failed` | Konfigurasi salah atau database tidak bisa dijangkau. Pesannya menyebut variabel yang bermasalah | Perbaiki `.env` atau `api.env`, lalu `docker compose up -d --wait` |
| `/livez` `200`, `/readyz` `503` | Database tidak bisa dijangkau | Bagian berikutnya |
| `/readyz` menjawab `stopping` | Instance sedang dihentikan | Tunggu; normal saat deployment |
| Container sehat, tetapi dari luar tidak bisa | DNS, firewall, atau sertifikat | `docker compose logs caddy`; pastikan port 80 dan 443 terbuka |

Kalau database yang bermasalah:

```bash
docker compose logs --tail 50 postgres
df -h                      # disk penuh adalah penyebab paling umum
docker compose restart postgres
```

Kosongkan disk sebelum me-restart PostgreSQL yang kehabisan ruang. Mulai dari image
lama: `docker image prune -a --filter until=168h`. Jangan menghapus file di volume
`postgres`. Kalau datanya rusak, pulihkan backup seperti di
[DEPLOYMENT.md, bagian 6.4](DEPLOYMENT.md#64-restore-dari-backup).

### Banyak kesalahan 5xx

1. Rute mana yang gagal?

   ```bash
   docker compose logs --since 15m api | grep '"msg":"request"' | grep '"status":5' |
     grep -o '"route":"[^"]*"' | sort | uniq -c
   ```

2. Satu rute: cari baris `ERROR` lain dengan `request_id` yang sama. Itu biasanya
   bug; kembalikan versi sebelumnya.
3. Semua rute dan lambat: periksa `go_sql_in_use_connections`. Kalau koneksi habis,
   cari query yang lama:

   ```bash
   docker compose exec postgres psql -U tanyai -c "SELECT pid, now() - query_start AS lama, state, left(query, 80)
     FROM pg_stat_activity WHERE state <> 'idle' ORDER BY 2 DESC LIMIT 10"
   ```

   Hentikan satu query dengan `SELECT pg_cancel_backend(<pid>)`. Naikkan
   `DB_MAX_OPEN_CONNS` hanya kalau `max_connections` di PostgreSQL masih cukup untuk
   semua instance.

### Asisten AI tidak tersedia

Pengunjung tetap mendapat jawaban yang disusun dari basis pengetahuan, jadi ini
jarang mendesak.

1. Buka **Pengaturan AI** di panel admin dan kirim uji coba. Pesannya menjelaskan
   penyebabnya: key ditolak, kuota habis, model tidak ada, atau penyedia
   bermasalah.
2. Pilih penyedia lain di halaman yang sama. Perubahannya langsung berlaku tanpa
   restart.
3. Kalau key-nya yang bermasalah, ikuti [rotasi rahasia](#rotasi-rahasia).
4. Kalau hanya sebagian yang gagal, lihat `ai_call` dengan `"status":"error"` di
   log. `chat_busy` berarti `CHAT_MAX_CONCURRENT` tercapai.

`storage` yang gagal hanya memengaruhi upload gambar. Periksa kredensial dan nama
bucket di `api.env`.

### Biaya AI melonjak

1. Lihat **Analitik → Token dan biaya AI**: model mana, dan sejak kapan?
2. Banyak pertanyaan dari satu jaringan? Bandingkan `client_net` di log:

   ```bash
   docker compose logs --since 1h api | grep '"route":"/api/v1/chat' |
     grep -o '"client_net":"[^"]*"' | sort | uniq -c | sort -rn | head
   ```

3. Turunkan `CHAT_RATE_LIMIT_PER_5MIN` dan `CHAT_VISITOR_RATE_LIMIT_PER_5MIN` di
   `api.env`, lalu `docker compose up -d`. Blokir jaringannya di firewall kalau
   perlu.
4. Untuk menghentikan biaya sekarang juga, hapus API key penyedia dari `api.env`
   dan jalankan `docker compose up -d`. Chat tetap menjawab tanpa AI.
5. Pasang batas pengeluaran di dasbor penyedia. Itu satu-satunya batas yang pasti.

### Job gagal

`external_sync` dan `reindex` bisa diulang dari panel admin; pesannya ada di halaman
yang sama. `retention` menghapus data lama dan dicoba lagi otomatis setiap jam.
Kalau terus gagal, cari `job_failed` di log. Kalau masa simpan data
diatur, janji di kebijakan privasi bergantung pada job ini, jadi jangan dibiarkan lebih
dari beberapa hari.

### Dugaan akun admin diambil alih

1. Ganti password akun itu. Semua sesinya langsung berakhir:

   ```bash
   read -rs PASSWORD && printf '%s\n' "$PASSWORD" |
     docker compose run --rm -T --no-deps api reset-password admin@example.com
   ```

2. Cari `security_event` di log: `login_failed`, `login_locked`, dan
   `refresh_token_reused`, beserta `client_net`-nya.
3. Periksa perubahan pada profil, layanan, proyek, dan pengaturan AI. Pulihkan dari
   backup kalau perlu.
4. Kalau server atau `.env` mungkin bocor, putar **semua** rahasia di bawah.
5. Lead dan percakapan berisi data pribadi. Kalau mungkin sudah dibaca orang lain,
   ikuti [kebocoran data](#kebocoran-data-pribadi).

### Kebocoran data pribadi

1. Tutup aksesnya: ganti password, putar rahasia, atau hentikan API.
2. Simpan log sebelum terhapus: `docker compose logs --no-color > insiden.log`.
3. Tentukan data siapa yang terdampak. Isi setiap tabel ada di
   [`DATA-PRIVACY.md`](DATA-PRIVACY.md).
4. Beri tahu pemilik situs segera. UU PDP mewajibkan pemberitahuan tertulis kepada
   orang yang terdampak dan lembaga berwenang paling lambat 3 × 24 jam; GDPR
   mewajibkan 72 jam kepada otoritas. Mintalah nasihat hukum.

## Perawatan

### Rotasi rahasia

Ubah nilainya di `.env` atau `api.env`, lalu jalankan `docker compose up -d --wait`.
Buat nilai acak dengan `openssl rand -hex 32`.

| Rahasia | Cara | Akibat |
| --- | --- | --- |
| `JWT_SECRET` | Ganti di API dan frontend **bersamaan** | Semua admin harus masuk lagi. Hitungan rate limit mulai dari nol. Percakapan pengunjung tidak terpengaruh |
| API key penyedia AI | Buat key baru, ganti, uji di **Pengaturan AI**, baru cabut key lama | Tidak ada |
| Kredensial storage | Buat yang baru, ganti, tunggu `/readyz` melaporkan `storage: ok`, baru cabut yang lama | Tidak ada |
| `POSTGRES_PASSWORD` | Lihat di bawah | Jeda beberapa detik |
| `METRICS_TOKEN` | Ganti di API dan Prometheus | Celah kecil di grafik |
| `DEPLOY_SSH_KEY`, `VERCEL_TOKEN` | Ganti di GitHub, cabut yang lama | Tidak ada |
| Password admin | **Pengaturan → Ganti password** | Perangkat lain keluar |

Password PostgreSQL tersimpan di dalam database, jadi mengubah `.env` saja tidak
cukup:

```bash
docker compose exec postgres psql -U tanyai -c '\password tanyai'
# Tulis password yang sama ke POSTGRES_PASSWORD di .env, lalu:
docker compose up -d --wait
```

Jadwal: setahun sekali, dan segera setelah seseorang yang tahu nilainya keluar dari
tim.

### Password admin hilang

Pakai `reset-password` seperti di [bagian sebelumnya](#dugaan-akun-admin-diambil-alih).
Perintah itu juga membuka akun yang terkunci karena terlalu banyak percobaan.

### Migrasi gagal atau harus dibatalkan

Migrasi berjalan sebelum API yang baru. Kalau gagal, versi lama tetap berjalan dan
tidak ada yang perlu diburu-buru.

1. Baca pesannya: `docker compose logs migrate`.
2. Periksa keadaannya:

   ```bash
   docker compose run --rm --no-deps --entrypoint /app/migrate api version
   ```

3. `dirty=false`: perbaiki penyebabnya dan ulangi `docker compose up -d --wait`.
4. `dirty=true`: ikuti [DEPLOYMENT.md, bagian 6.3](DEPLOYMENT.md#63-skema-database).
   Bagian itu juga menjelaskan cara membatalkan migrasi yang berhasil.

### Latihan pemulihan

Backup yang belum pernah dipulihkan belum terbukti. Lakukan setiap tiga bulan dan
setelah setiap migrasi besar:

```bash
POSTGRES_URL='postgres://tanyai:<password>@127.0.0.1:5432/tanyai' scripts/restore-drill.sh
```

Script itu membuat backup, memulihkannya ke database sementara di server yang sama,
membandingkan isi setiap tabel, lalu menghapusnya lagi. Database asli hanya dibaca.
Catat tanggal dan lamanya:

| Tanggal | Isi | Hasil |
| --- | --- | --- |
| 2026-12-24 | Data contoh, 23 tabel, 55 kB | Identik, 1 detik |

Setahun sekali, pulihkan juga salinan yang disimpan di luar server ke server lain,
supaya terbukti bahwa Anda tidak bergantung pada server yang hilang.

### Permintaan hapus data

Pengunjung bisa menghapus percakapannya sendiri di halaman chat. Untuk lead, cari
emailnya di **Lead** lalu hapus. Data di backup lama hilang sendiri setelah masa
simpan backup; sampaikan itu dalam jawaban Anda.
