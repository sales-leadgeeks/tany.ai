# Personalisasi

Personalisasi membuat jawaban meniru gaya bicara pemilik situs. Untuk setiap
pertanyaan, API mencari bagian basis pengetahuan yang paling dekat maknanya dan
memasukkannya ke prompt sebagai contoh gaya. Fakta tetap berasal dari data.

Provider dan API key dijelaskan di [`AI_PROVIDERS.md`](AI_PROVIDERS.md). Alasan
desainnya ada di [ADR-016](ADR/016-embedding-dimensions.md).

## Mengaktifkan

| Variabel | Default | Deskripsi |
| --- | --- | --- |
| `ENABLE_PERSONALIZATION` | `false` | Mengaktifkan personalisasi |
| `EMBEDDING_PROVIDER` | `openai` | `openai`, `gemini`, atau `ollama`. Admin bisa memilih yang lain di **Pengaturan AI** |
| `EMBEDDING_MODEL` | tergantung provider | Model embedding |
| `EMBEDDING_CACHE_TTL` | `24h` | Lama hasil pencarian disimpan di memori |

Lalu buka **Personalisasi** di panel admin dan tekan **Perbarui data**. Tanpa
langkah ini jawaban belum dipersonalisasi.

## Memperbarui data

Perbarui data setelah isi basis pengetahuan banyak berubah, dan **setiap kali
model embedding diganti**. Vektor dari model yang berbeda tidak bisa dibandingkan,
jadi vektor lama tidak dipakai lagi dan panel menampilkan peringatan sampai data
diperbarui.

Pembaruan berjalan di latar belakang. Vektor lama baru diganti setelah semua
vektor baru selesai, jadi kegagalan di tengah jalan aman untuk diulang.

Dari terminal:

```bash
TOKEN=$(curl -s -X POST http://localhost:8080/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"<admin-email>","password":"<admin-password>"}' | jq -r .accessToken)

# Respons 202 berisi ID job. Pantau dengan GET /api/admin/jobs/{id}.
curl -X POST http://localhost:8080/api/admin/personalization/reindex \
  -H "Authorization: Bearer $TOKEN"
```

## Bobot

Bobot 0 sampai 1 mengatur seberapa kuat gaya bicara ditiru. Pada bobot 0 tidak
ada yang dicari dan tidak ada biaya. Perubahan langsung berlaku untuk pertanyaan
berikutnya di semua instance API.

## Kalau tidak berfungsi

| Gejala | Penyebab |
|---|---|
| Panel menampilkan "Nonaktif" | `ENABLE_PERSONALIZATION` bukan `true`, atau API key provider embedding belum diisi |
| Panel meminta data diperbarui | Model baru diganti, atau data belum pernah dibuat |
| Pembaruan gagal: "at most 1536 are supported" | Model menghasilkan vektor yang terlalu panjang. Pilih model lain |
| Jawaban tidak berubah | Tidak ada bagian yang cukup dekat dengan pertanyaan, atau bobotnya terlalu kecil |
