# Analytics & Insight Dashboard

Modul analytics menyediakan observabilitas real-time untuk performa chat Tany.AI. Dokumen ini menjelaskan alur data, konfigurasi environment, dan cara pengujian end-to-end.

## Arsitektur

```
/chat request
    │
    ├─ Gin middleware + ChatHandler
    │   ├─ Generate response via AI provider (lihat AI_PROVIDERS.md)
    │   ├─ Persist ke `chat_history`
    │   └─ Record event -> analytics service
    │
    ├─ analytics.Service
    │   ├─ Simpan granular event ke `analytics_events`
    │   └─ Upsert snapshot harian ke `analytics_summary`
    │
    └─ Admin dashboard (Next.js 16 + Recharts)
        ├─ /api/admin/analytics/summary
        ├─ /api/admin/analytics/events
        └─ /api/admin/analytics/leads
```

## Skema Database

### `analytics_events`

| Kolom        | Tipe        | Deskripsi                                     |
|--------------|-------------|-----------------------------------------------|
| `id`         | `uuid`      | Primary key                                   |
| `timestamp`  | `timestamptz` | Waktu event                                  |
| `event_type` | `text`      | Jenis event (`chat`, `lead`, dll)             |
| `source`     | `text`      | Sumber request (header `X-Chat-Source`)       |
| `provider`   | `text`      | Provider AI yang digunakan                    |
| `duration_ms`| `int`       | Latensi dalam milidetik                       |
| `success`    | `bool`      | Status sukses provider                        |
| `user_agent` | `text`      | User-Agent klien                              |
| `metadata`   | `jsonb`     | Payload tambahan (cache hit, ID sesi, dsb). IP tidak disimpan |

### `analytics_summary`

Snapshot harian dengan breakdown provider. Kolom `provider_breakdown` berupa objek JSON `{ provider: { totalChats, avgResponseTime, successRate } }`.
`unique_sessions` menghitung sesi chat berbeda, sedangkan `unique_users` hanya
menghitung user ID terautentikasi yang diberikan oleh server. Chat anonim dapat
memiliki session tetapi tidak menambah jumlah user teridentifikasi.

## Environment Variables

| Variabel                     | Default | Deskripsi                                           |
|------------------------------|---------|-----------------------------------------------------|
| `ENABLE_ANALYTICS`           | `false` | Aktifkan/Nonaktifkan pencatatan analytics           |
| `ANALYTICS_RETENTION_DAYS`   | `90`    | Retensi event dan ringkasan selama N hari; `0` berarti disimpan selamanya |

## API Endpoints

Semua endpoint berada di bawah `/api/admin/analytics` dan membutuhkan autentikasi admin.

- `GET /summary` — ringkasan periode (filter: `from`, `to`, `source`, `provider`).
- `GET /events` — daftar event granular, mendukung pagination (`page`, `limit`) dan filter `type`.
- `GET /leads` — alias `events` dengan `event_type = lead`.
- `GET /ai-usage` — token dan perkiraan biaya panggilan AI per model dan per hari
  (filter: `from`, `to`, `provider`). Datanya dari tabel `ai_usage` dan tetap dicatat
  walaupun `ENABLE_ANALYTICS=false`. Harga model dijelaskan di
  [`AI_PROVIDERS.md`](AI_PROVIDERS.md#costs).

Filter `from` bersifat inklusif dan `to` bersifat eksklusif. Untuk nilai
date-only seperti `to=2026-08-09`, backend otomatis memakai batas eksklusif
`2026-08-10T00:00:00Z`, sehingga seluruh tanggal 9 Agustus tetap masuk hasil.
Nilai RFC3339 tetap dihormati apa adanya. Jangan gunakan alamat IP sebagai
identitas user; gunakan session untuk menghitung kunjungan anonim dan user ID
terautentikasi untuk metrik user.

## Frontend Dashboard

Halaman `/admin/analytics` menampilkan:

1. **Ringkasan**: jumlah chat, rata-rata waktu respons, porsi yang dijawab penyedia
   AI, dan lead.
2. **Grafik harian** untuk chat, porsi jawaban AI, dan lead, masing-masing dengan
   tabel angkanya.
3. **Penyedia AI**: porsi chat, keberhasilan, dan waktu respons per penyedia.
4. **Token dan biaya AI**: perkiraan biaya per hari dan per penyedia, serta
   pemakaian per model.
5. **Log interaksi**.

Filter rentang tanggal, provider, dan sumber tersedia di panel atas. Rentang
date-only pada dashboard mencakup seluruh hari yang dipilih sebagai tanggal
akhir. Data auto-refresh setiap 5 menit.

Retensi dijalankan oleh backend secara berkala. Saat `ANALYTICS_RETENTION_DAYS`
diset, event granular dan snapshot harian yang lebih tua dari batas tersebut
dihapus dalam satu operasi database. Jalankan migrasi terbaru sebelum
mengaktifkan analytics di production.

## Testing

### Backend

```bash
go test ./internal/analytics/...
```

### Frontend

```bash
npm test -- Analytics
```

## Troubleshooting

- **Analytics tidak aktif**: pastikan `ENABLE_ANALYTICS=true` di environment server.
- **Grafik kosong**: cek apakah rentang tanggal tidak melebihi retensi atau belum ada event. Pastikan filter `to` memakai tanggal kalender yang diinginkan, bukan tengah malam hari sebelumnya.
- **Latency selalu 0**: verifikasi `chat_handler` menyuplai `RecordChat` dengan durasi.
- **Jumlah user 0 tetapi session ada**: ini normal untuk chat anonim; hanya user ID terautentikasi yang masuk ke metrik `unique_users`.
