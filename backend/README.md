# tany.ai Backend (Golang + Gin)

API tany.ai: knowledge base, chat, autentikasi, dan panel admin. Cara menjalankan
semuanya dari nol ada di [README utama](../README.md).

## 🚀 Fitur
- Endpoint `GET /healthz` untuk pemeriksaan kesehatan database.
- Endpoint `GET /api/v1/knowledge-base` yang mengagregasi profil, skills, layanan aktif, dan proyek dari PostgreSQL lengkap dengan cache in-memory single-flight, invalidasi versi lintas instance, dan header `ETag`.
- Endpoint `POST /api/v1/chat` yang menyusun prompt grounded dari knowledge base internal, meneruskan ke provider AI (Gemini atau mock), serta menyimpan riwayat percakapan ke tabel `chat_history`.
- Invalidasi cache otomatis ketika data admin (profil/skills/services/projects) berubah.
- Analytics admin dengan rentang tanggal half-open dan metrik session/user yang terpisah.
- Retensi harian untuk chat, lead, dan analytics.
- Reindex embedding dan external sync berjalan sebagai background job dengan status dan guard concurrency.
- Rate limit dan logging terstruktur untuk endpoint publik (`/knowledge-base`, `/chat`).

## 🤖 AI Provider

- Set `AI_PROVIDER=gemini` untuk menggunakan Google Gemini melalui endpoint server-side. Jika variabel ini tidak di-set atau key kosong, backend otomatis menggunakan provider mock deterministik.
- Simpan credential pada `GOOGLE_GENAI_API_KEY` dan pilih model via `GEMINI_MODEL` (default `gemini-1.5-pro`).

## 🧱 Struktur Direktori
```
cmd/api/main.go          # Entry point server
internal/server/         # Konfigurasi Gin dan routing
internal/handlers/       # Handler HTTP (chat, admin, health)
internal/services/kb     # Aggregator knowledge base + cache
internal/services/prompt # Builder prompt yang aman
internal/jobs/           # Coordinator job reindex/sync dan endpoint status
internal/repos/          # Repository database (profil, skills, services, projects, chat history)
```

## 🧪 Testing
```
go test ./...
```

Test yang butuh database memakai server di `POSTGRES_URL`, membuat database sementara sendiri, dan dilewati kalau variabel itu kosong.

Test mencakup:
- Aggregator knowledge base (memastikan filter layanan aktif, featured project diurutkan, cache hit/miss).
- Prompt builder menghasilkan struktur teks konsisten.
- Handler chat menyimpan riwayat dan men-set header/metadata.
- Repository `chat_history` untuk memastikan SQL dijalankan benar.
- Job manager menolak reindex dan sync yang berjalan bersamaan.
- Analytics menghitung session terpisah dari user teridentifikasi.
- Retensi hanya menghapus data yang melewati batas.
- Migrasi berjalan naik, turun, lalu naik lagi.

## 🌱 Seeder & Test Notes
- Seeder kini menggunakan `go:embed` untuk memaketkan data JSON dalam `internal/seed/data`. Tidak ada lagi ketergantungan pada working directory saat membaca file.
- Override lokasi data dapat dilakukan dengan environment variable `SEED_DATA_PATH`. Set nilai ini ke direktori berisi berkas JSON jika ingin menggunakan seed eksternal (misal di CI/CD atau staging).
- Test unit seeder berjalan deterministik menggunakan data embedded. Tidak diperlukan setup file tambahan ketika menjalankan `go test ./...`.

## ▶️ Menjalankan Server
```
PORT=8080 go run ./cmd/api
```

Server akan berjalan di `http://localhost:8080`.
Endpoint publik dibatasi `KB_RATE_LIMIT_PER_5MIN` / `CHAT_RATE_LIMIT_PER_5MIN` per IP dengan burst sesuai konfigurasi.

## 🗄️ Database Tooling

Backend kini menggunakan PostgreSQL (Supabase kompatibel) sebagai sumber knowledge base. Workflow dasar:

```bash
cp .env.example .env        # konfigurasi kredensial DB
make migrate                # jalankan migrasi SQL
make seed                   # isi contoh data profil/skills/services/projects
```

Endpoint `GET /healthz` akan mengembalikan status koneksi database melalui field `database`.

Migrasi harus dijalankan sebelum server start, termasuk migrasi untuk kolom
session analytics dan tabel `knowledge_base_cache_version`. Pada deployment
multi-instance, semua API harus berbagi database yang sama agar invalidasi cache
terdistribusi bekerja.

## 🛠️ Admin API

Kontrak lengkap semua endpoint, termasuk contoh dan skema, ada di
[`docs/openapi.yaml`](../docs/openapi.yaml). `go test ./internal/server`
gagal kalau spesifikasi itu tidak cocok dengan route yang terdaftar.

- Semua endpoint `/api/admin/**` memerlukan header `Authorization: Bearer <accessToken>` dari akun dengan role `admin`.
- Respons sukses berbentuk `{ "data": ... }`, atau `{ items, page, limit, total }` untuk list. Error berbentuk `{ "error": { code, message, details } }`.
- `DELETE` pada skills, services, dan projects adalah hard delete.
- Sync eksternal dan reindex mengembalikan `202` dengan `jobId`. Pantau `GET /api/admin/jobs/:id` sampai `succeeded` atau `failed`. API mengembalikan `409` kalau job lain sedang berjalan.

## 🔁 Workflow Pengembangan

```
make migrate   # jalankan migrasi database
make seed      # isi data contoh
go fmt ./...
go vet ./...
go test ./...
go build ./...
```

## 🔐 Authentication Setup

1. Salin konfigurasi lingkungan dan isi secret JWT minimal 32 karakter.

   ```bash
   cp .env.example .env
   # edit .env dan set JWT_SECRET, ACCESS_TOKEN_TTL_MIN, REFRESH_TOKEN_TTL_DAY, dsb.
   ```

2. Jalankan migrasi dan seed. Akun admin pertama dibuat hanya jika `ADMIN_BOOTSTRAP_PASSWORD` diberikan.

   ```bash
   make migrate
   ADMIN_BOOTSTRAP_PASSWORD='<password-kuat-sekali-pakai>' make seed
   ```

   `ADMIN_BOOTSTRAP_PASSWORD` hanya digunakan ketika akun admin belum ada. Seeder
   tidak menyimpan password dan tidak pernah mengganti password akun yang sudah ada.

3. Login melalui endpoint berikut untuk mendapatkan access token dan cookie refresh:

   ```http
   POST /api/auth/login
   Content-Type: application/json

   { "email": "admin@example.com", "password": "<password-yang-dipakai-saat-bootstrap>" }
   ```

   Response akan berisi `accessToken` (Bearer JWT) dan informasi user, serta mengatur cookie `__Host_refresh` (HttpOnly, Secure) untuk keperluan refresh.

4. Gunakan endpoint `POST /api/auth/refresh` untuk memperoleh access token baru ketika mendekati kedaluwarsa, dan `POST /api/auth/logout` untuk mencabut sesi.

> **Catatan**
> - Semua request ke `/api/admin/**` harus menyertakan header `Authorization: Bearer <accessToken>`.
> - Login dibatasi default 5 percobaan per menit per kombinasi IP/email.
> 
### Analytics

Endpoint admin analytics berada di `/api/admin/analytics`. `from` inklusif dan
`to` eksklusif; nilai date-only pada `to` mencakup seluruh hari tersebut.
`unique_sessions` menghitung chat/session berbeda, sedangkan `unique_users`
hanya menghitung user ID terautentikasi. Retensi semua data dijelaskan di
[`docs/DATA-PRIVACY.md`](../docs/DATA-PRIVACY.md).
