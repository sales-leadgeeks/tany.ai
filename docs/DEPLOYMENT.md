# Panduan Deployment tany.ai

Panduan ini menjelaskan cara men-deploy, memverifikasi, dan mengembalikan versi
API (Go) dan frontend (Next.js). Checklist singkat ada di
[`DEPLOYMENT_CHECKLIST.md`](DEPLOYMENT_CHECKLIST.md).

## 1. Konfigurasi environment

Daftar lengkap dan nilai default ada di file contoh. File itu satu-satunya
acuan:

- Backend: [`backend/.env.example`](../backend/.env.example)
- Frontend: [`frontend/.env.example`](../frontend/.env.example)

Nilai yang wajib diisi:

| Komponen | Variabel | Keterangan |
| --- | --- | --- |
| API | `APP_ENV=production` | Mengaktifkan log JSON ke stdout |
| API | `POSTGRES_URL` | PostgreSQL 16 atau lebih baru dengan ekstensi `pgvector`. Container di repository ini memakai 18 |
| API | `JWT_SECRET` | Minimal 32 karakter; harus sama dengan frontend |
| API | `FRONTEND_ORIGIN` | Origin frontend, dipisah koma, tanpa garis miring di akhir |
| API | `TRUSTED_PROXIES` | Jaringan proxy di depan API, misalnya `private`. Kosongkan kalau klien terhubung langsung |
| API | `STORAGE_DRIVER` dan kredensialnya | `supabase` atau `s3` |
| API | `AI_PROVIDER` dan API key-nya | Tanpa key, jawaban disusun dari basis pengetahuan tanpa AI. Lihat [AI_PROVIDERS.md](AI_PROVIDERS.md) |
| Frontend | `NEXT_PUBLIC_API_URL` | URL publik API; dibaca saat build |
| Frontend | `NEXT_PUBLIC_SITE_URL` | URL publik situs untuk sitemap dan pratinjau tautan; dibaca saat build. Di Vercel boleh kosong |
| Frontend | `JWT_SECRET` | Sama dengan API |

Simpan semua rahasia di secret manager platform, bukan di repository.

## 2. Migrasi dan seed

1. Buat backup database (lihat [`scripts/README.md`](../scripts/README.md)).
2. Jalankan migrasi sebelum instance API baru menerima traffic:

   ```bash
   make migrate
   ```

   Di container: jalankan `/app/migrate`. Periksa versinya dengan
   `/app/migrate version`.
3. Pada database baru saja, buat akun admin pertama. Seeder tidak pernah
   mengganti password akun yang sudah ada:

   ```bash
   ADMIN_BOOTSTRAP_PASSWORD='<password-kuat>' make seed
   ```

   Seed juga mengisi data contoh (profil "John Doe"). Ganti isinya dari panel admin.

**Pengecualian urutan.** Dua migrasi menghapus data turunan IP. Jalankan ulang
SQL-nya secara manual kalau instance versi lama sempat menulis setelah migrasi
tercatat. Keduanya aman diulang:

- `202611170000_fix_chat_sessions_ip_hash`
- `202612240000_strip_analytics_ip`

## 3. Deploy API

Ada dua cara:

- **Satu server dengan Docker** (disarankan): bagian 5.
- **Platform container lain:** build image dari `backend/Dockerfile`, jalankan
  `/app/migrate up` sekali, lalu jalankan image-nya. API mendengarkan di `PORT`
  (default 8080). Image tidak berisi shell dan berjalan sebagai pengguna 65532.
  Program lain di dalamnya: `/app/migrate`, `/app/seed`, `/app/external-sync`.

| Probe | Arti | Pakai untuk |
| --- | --- | --- |
| `GET /livez` | Proses hidup; tidak menyentuh database | Restart otomatis |
| `GET /readyz` | `503` kalau database tidak bisa dijangkau. `degraded` (tetap `200`) kalau storage atau penyedia AI bermasalah | Menerima traffic |
| `GET /healthz` | Usang sejak v2.0.0; pakai dua yang di atas | - |

**Alamat klien.** Rate limit berlaku per alamat klien. API hanya mempercayai
`X-Forwarded-For` dari jaringan yang terdaftar di `TRUSTED_PROXIES`:

- Di belakang load balancer platform container, isi `private` (rentang alamat
  privat) atau CIDR proxy-nya. Tanpa ini semua pengunjung berbagi satu batas.
- Kalau API bisa diakses langsung dari internet, biarkan kosong. Kalau diisi,
  klien bisa memalsukan alamatnya.

Dengan lebih dari satu instance API, set `RATE_LIMIT_STORE=postgres` supaya
hitungannya dipakai bersama.

## 4. Deploy frontend

```bash
cd frontend
npm ci
npm run build
npm run start
```

`NEXT_PUBLIC_*` dan host gambar (`AVATAR_ALLOWED_HOSTS`, `SUPABASE_*`, `S3_*`)
dibaca saat build. Build ulang setelah mengubahnya.

Di production, request HTTP dialihkan ke HTTPS berdasarkan `X-Forwarded-Proto`.
`localhost` dikecualikan supaya build production bisa diuji secara lokal.

Di **Vercel**, pilih `frontend` sebagai root directory dan isi variabel dari
`frontend/.env.example`. Pilih region fungsi yang dekat dengan API. Di host lain,
pakai image dari `Dockerfile` di root repository, atau profil `web` di bagian 5.
Health check: `GET /api/health`.

## 5. Production di satu server

[`deploy/compose.yml`](../deploy/compose.yml) menjalankan PostgreSQL, migrasi, API,
dan Caddy, yang mengurus sertifikat TLS. Dengan `COMPOSE_PROFILES=web`, frontend
ikut berjalan di sana.

Kebutuhan: server Linux dengan Docker Engine dan plugin Compose, port 80 dan 443
terbuka, dan DNS kedua domain mengarah ke server.

```bash
# Di salinan repository pada server:
cp deploy/.env.example deploy/.env
cp deploy/api.env.example deploy/api.env
chmod 600 deploy/.env deploy/api.env
# Isi keduanya, lalu build image dengan domain Anda:
docker build -t tanyai-api backend
docker build -t tanyai-web --build-arg NEXT_PUBLIC_API_URL=https://api.example.com \
  --build-arg NEXT_PUBLIC_SITE_URL=https://example.com .
docker compose -f deploy/compose.yml up -d --wait
# Sekali saja: akun admin pertama dan data contoh.
docker compose -f deploy/compose.yml run --rm --no-deps \
  -e ADMIN_BOOTSTRAP_PASSWORD='<password-kuat>' --entrypoint /app/seed api
scripts/smoke-test.sh https://example.com https://api.example.com
```

- **Update:** build atau tarik image baru, lalu ulangi `up -d --wait`. Migrasi
  berjalan sebelum API yang baru.
- **Lebih dari satu instance API:** `up -d --scale api=2`. Update setelah itu
  berjalan tanpa request yang gagal; sebagian menunggu sekitar satu detik.
- **Backup:** PostgreSQL hanya bisa diakses dari server itu sendiri di
  `127.0.0.1:5432`. Jadwalkan [`backup-db.sh`](../scripts/README.md), simpan
  salinannya di luar server, dan jalankan `scripts/restore-drill.sh` berkala.
- **Metrik:** `/metrics` dan `/healthz` tidak diteruskan ke internet. Prometheus
  mengaksesnya lewat jaringan `public` di Compose.

`scripts/stack-test.sh` menjalankan semua ini di komputer lokal, termasuk update
dengan dua instance dan pemulihan backup. CI juga menjalankannya.

Untuk pengembangan ada `docker-compose.yml` di root repository:

```bash
cp backend/.env.example .env
# Isi POSTGRES_PASSWORD, JWT_SECRET, dan kredensial storage. Hapus POSTGRES_URL
# supaya compose memakai service postgres.
docker compose up --build
```

## 6. Rollback

Kembalikan aplikasi dulu. Migrasi dibuat aditif, jadi versi API sebelumnya tetap
jalan dengan skema baru. Rollback skema jarang diperlukan.

> **Jangan kembali ke v1.x kalau sudah ada lebih dari satu situs.** Versi itu tidak
> mengenal pemilik data: isi, lead, dan percakapan semua situs akan tercampur dan bisa
> dilihat publik atau admin pertama. Perbaiki dengan versi baru. Kalau memang harus
> kembali, hentikan API, buat backup, lalu jalankan rollback skema (6.3) sampai sebelum
> migrasi `202612240050_tenants`. Itu **menghapus** semua situs selain yang pertama.

### 6.1 Frontend

Di Vercel: **Deployments → pilih deployment sebelumnya → Promote to Production**.
Di host container: deploy ulang tag image sebelumnya.

### 6.2 API

Deploy ulang commit atau tag image sebelumnya, lalu pastikan `/readyz`
mengembalikan `200`. Kalau `JWT_SECRET` ikut dikembalikan, kembalikan juga di
frontend.

### 6.3 Skema database

Lakukan hanya kalau migrasi itu sendiri bermasalah.

1. Hentikan API atau alihkan traffic.
2. Buat backup.
3. Baca file `.down.sql` yang akan jalan. Beberapa menghapus tabel atau kolom
   **beserta datanya**.
4. Kembalikan migrasi terakhir, atau beberapa sekaligus:

   ```bash
   make migrate-down
   make migrate-down STEPS=2
   ```

   Di container: `/app/migrate down 2`.
5. Deploy versi API yang cocok dengan skema itu.

Kalau migrasi gagal di tengah jalan, `migrate version` menampilkan `dirty=true`
dan perintah berikutnya ditolak. Perbaiki skema secara manual sesuai file SQL,
lalu tandai versi terakhir yang benar-benar selesai:

```bash
cd backend && go run ./cmd/migrate force <versi>
```

### 6.4 Restore dari backup

Pilihan terakhir: data setelah waktu backup hilang. Pulihkan ke database baru
supaya database lama tetap bisa diperiksa:

```bash
createdb --maintenance-db="$ADMIN_POSTGRES_URL" tanyai_restore
RESTORE_POSTGRES_URL='postgres://.../tanyai_restore' scripts/restore-db.sh /var/backups/tany-ai/<file>.dump
```

Script itu menolak database yang sudah berisi tabel, dan membatalkan semuanya kalau
ada kesalahan.

Arahkan `POSTGRES_URL` ke database hasil restore, jalankan `make migrate`, lalu
restart API.

## 7. CI/CD

Workflow `CI` menjalankan semua gate kualitas untuk setiap push ke `main` dan
setiap pull request. Jalankan gate yang sama secara lokal dengan `make verify`.

Workflow `Deploy` berjalan setelah `CI` berhasil di `main`. Tanpa konfigurasi di
bawah ini, workflow itu selesai tanpa melakukan apa pun.

| Jenis | Nama | Isi |
| --- | --- | --- |
| Variable | `SITE_URL`, `API_URL` | Alamat publik, tanpa garis miring di akhir |
| Variable | `DEPLOY_PATH` | Folder di server, default `/opt/tanyai` |
| Variable | `AVATAR_ALLOWED_HOSTS` | Host gambar untuk image frontend, opsional |
| Secret | `DEPLOY_SSH_HOST`, `DEPLOY_SSH_USER`, `DEPLOY_SSH_KEY` | Pengguna di server yang boleh menjalankan Docker |
| Secret | `DEPLOY_KNOWN_HOSTS` | Hasil `ssh-keyscan <host>`, dicocokkan dulu dengan sidik jari server |
| Secret | `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | Kalau frontend di Vercel |

- Folder di server berisi `.env` dan `api.env` dari bagian 5. Workflow menyalin
  `compose.yml` dan konfigurasi Caddy, tetapi tidak menyentuh kedua file itu.
- Tanpa secret `VERCEL_*`, frontend di-deploy ke server yang sama; isi
  `COMPOSE_PROFILES=web` di `.env`. Dengan secret itu, matikan deployment otomatis
  dari integrasi Git Vercel supaya tidak ada dua deployment.
- Kembali ke versi lama: jalankan workflow secara manual dengan commit yang
  diinginkan.
- Tambahkan reviewer di environment `production` pada GitHub kalau setiap
  deployment harus disetujui dulu.

Workflow `External Content Sync` berjalan setiap hari dan membutuhkan secret
`EXTERNAL_SYNC_POSTGRES_URL`.

## 8. Monitoring

### Log

API dan frontend menulis satu objek JSON per baris ke stdout. `LOG_LEVEL`
mengatur banyaknya log API; `debug` juga mencatat health check.

- Setiap request ke API menghasilkan satu baris `request` berisi `method`,
  `route` (pola rute, bukan alamat lengkap), `status`, `latency_ms`, `bytes`, dan
  `client_net` (jaringan klien, bukan alamat IP lengkap).
- `request_id` menghubungkan semua baris dari satu request, dari frontend sampai
  job di API. Header `X-Request-ID` dari klien atau CDN dipakai kalau ada, dan
  selalu dikembalikan di respons.
- Email, nomor telepon, token, dan password di pesan kesalahan disamarkan. Isi
  pertanyaan pengunjung tidak pernah dicatat.
- Error yang tidak tertangani di frontend muncul sebagai `request_failed` dengan
  `digest`. Itu kode kesalahan yang dilihat pengguna.

### Metrik

Set `METRICS_TOKEN` (minimal 16 karakter) supaya `GET /metrics` tersedia untuk
Prometheus. Tanpa variabel itu, rutenya menjawab `404`.

```yaml
scrape_configs:
  - job_name: tanyai-api
    authorization: { credentials_file: /etc/prometheus/tanyai-token }
    static_configs: [{ targets: ["api:8080"] }]
```

| Metrik | Isi |
| --- | --- |
| `tanyai_http_requests_total`, `tanyai_http_request_duration_seconds` | Request per rute dan status |
| `tanyai_chat_answers_total` | Jawaban menurut hasil: `answered`, `fallback`, `interrupted`, `abandoned`, `refused` |
| `tanyai_chats_in_progress` | Jawaban yang sedang dibuat di instance ini |
| `tanyai_ai_calls_total`, `tanyai_ai_call_duration_seconds` | Panggilan ke penyedia AI |
| `tanyai_ai_tokens_total`, `tanyai_ai_cost_usd_total` | Token dan perkiraan biaya per model |
| `tanyai_dependency_up` | `0` kalau pemeriksaan terakhir ke `storage` atau `ai` gagal |
| `tanyai_job_duration_seconds`, `tanyai_job_last_success_timestamp_seconds` | Job sinkronisasi, reindex, dan retensi |
| `go_sql_*`, `go_*`, `process_*` | Koneksi database, runtime, dan proses |

### Trace

Tracing nonaktif secara bawaan. Set `OTEL_EXPORTER_OTLP_ENDPOINT` ke collector
OpenTelemetry (OTLP lewat HTTP) untuk melihat durasi setiap request, query,
panggilan AI, dan job. Atur jumlah sampel dengan variabel standar, misalnya
`OTEL_TRACES_SAMPLER=parentbased_traceidratio` dan `OTEL_TRACES_SAMPLER_ARG=0.1`.
Nilai parameter query, pertanyaan, dan alamat klien tidak ikut dikirim. Baris log
berisi `trace_id` kalau request-nya direkam.

## 9. Skala

### Beberapa instance API

API tidak menyimpan data sendiri, jadi instance bisa ditambah dan dihentikan kapan
saja. Semuanya memakai database dan `JWT_SECRET` yang sama, tanpa sticky session.

| Yang ada di memori | Dengan beberapa instance |
| --- | --- |
| Cache basis pengetahuan | Versinya diperiksa di database setiap kali dibaca, jadi perubahan langsung terlihat di semua instance |
| Hitungan rate limit | Set `RATE_LIMIT_STORE=postgres`. Tanpa itu, setiap instance menghitung sendiri |
| Jawaban yang sedang dibuat (`CHAT_MAX_CONCURRENT`) | Batas per instance |
| Status storage dan penyedia AI | Diperiksa oleh setiap instance |
| Cache embedding pertanyaan | Hanya mempercepat; tidak pernah basi setelah reindex |

- Job (sinkronisasi, reindex, retensi) dikunci lewat PostgreSQL, jadi tidak
  pernah berjalan dua kali bersamaan. `POSTGRES_URL` harus mengarah langsung ke
  PostgreSQL atau ke pooler mode **session**. Mode *transaction* (port 6543 di
  Supabase) merusak kunci ini.
- Satu instance menjalankan paling banyak tiga job bersamaan, karena setiap job memakai
  satu koneksi database. Yang keempat ditolak dengan `409`.
- Jumlah koneksi: instance × `DB_MAX_OPEN_CONNS` (default 10) harus di bawah
  `max_connections` PostgreSQL (default 100), dengan sisa untuk backup dan migrasi.

**Menghentikan instance.** Setelah menerima `SIGTERM`, API menolak koneksi baru,
`/readyz` menjawab `503`, lalu jawaban chat dan job yang sedang berjalan diberi
waktu `SHUTDOWN_TIMEOUT` (default 20 detik) ditambah maksimal 5 detik untuk
menyimpan hasilnya. Pastikan platform menunggu minimal 30 detik sebelum mematikan
paksa prosesnya.

### Beberapa instance frontend

Frontend menyimpan salinan basis pengetahuan selama `KNOWLEDGE_CACHE_SECONDS`
(default 60). Perubahan dari panel admin langsung menghapus salinan itu, tetapi
hanya di instance yang melayani admin; yang lain menyusul setelah waktunya habis. Set
`KNOWLEDGE_CACHE_SECONDS=0` kalau itu terlalu lama. Di Vercel, salinannya dipakai
bersama dan masalah ini tidak ada.

### Beberapa pemilik di satu instalasi

Secara bawaan satu instalasi melayani satu pemilik. Untuk melayani beberapa, masing-masing
dengan domain, isi, pengunjung, dan admin sendiri:

1. Set `MULTI_TENANT=true` di API **dan** frontend, lalu restart keduanya.
2. Masuk sebagai admin instalasi dan buka **Situs → Tambah situs**. Pemilik baru
   mendapat akun yang hanya bisa mengelola situsnya sendiri.
3. Arahkan DNS domainnya ke server frontend dan tambahkan ke sertifikat TLS. Di
   `deploy/.env`: `SITE_DOMAIN="example.com, budi.com"`, dan isi `SITE_ORIGINS` dengan
   alamat situs pertama saja. Di Vercel, tambahkan domainnya ke proyek.

Situs yang dihapus langsung hilang dari API dan dari instance frontend yang melayani
penghapusan itu. Instance frontend lain bisa menampilkan salinannya sampai satu jam;
restart kalau harus lebih cepat.

Domain baru dikenali oleh semua instance API dalam 30 detik. Domain di
`FRONTEND_ORIGIN` selalu milik situs pertama; domain yang tidak dikenal mendapat `404`.
Model AI, kuncinya, dan masa simpan data berlaku untuk semua situs. Desain dan cara
pemisahan datanya diuji ada di [ADR-019](ADR/019-multi-tenancy.md).

### CDN

CDN di depan situs dan API bekerja tanpa pengaturan khusus, asalkan mengikuti
`Cache-Control` dan `Vary` dari server. Dengan beberapa pemilik di satu instalasi,
pastikan header `Origin` menjadi bagian dari cache key untuk `/api/v1/knowledge-base`:
isinya berbeda per situs, dan tidak semua CDN menghormati `Vary: Origin`.

| Alamat | Cache |
| --- | --- |
| `/_next/static/*` | Satu tahun, `immutable`; namanya berubah setiap build |
| `/card/<bahasa>` (gambar pratinjau) | Satu jam |
| `/api/v1/knowledge-base` | `KB_CACHE_TTL_SECONDS` (default 60 detik), dengan ETag. Versi lama tetap dipakai sampai sehari kalau API mati |
| Gambar yang diunggah | Satu tahun, `immutable`; setiap upload mendapat nama baru |
| Halaman, chat, dan panel admin | Tidak pernah |

Halaman tidak bisa di-cache karena Content Security Policy-nya memakai nonce yang
berbeda di setiap respons. Jangan memaksanya lewat aturan CDN.

CDN juga mengubah alamat klien yang terlihat oleh server. Masukkan jaringannya ke
[`trusted_proxies` Caddy](https://caddyserver.com/docs/caddyfile/options#trusted-proxies)
atau ke `TRUSTED_PROXIES` API; kalau tidak, semua pengunjung berbagi satu rate limit.
