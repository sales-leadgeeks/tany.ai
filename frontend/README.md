# tany.ai Frontend

Situs publik dan panel admin tany.ai, dibangun dengan Next.js 16 dan Tailwind CSS 4.
Cara menjalankan semuanya dari nol ada di [README utama](../README.md).

## ✨ Fitur Utama
- **Chat Assistant Terhubung Backend** – Komponen chat memanggil endpoint `POST /api/v1/chat`, menyertakan `chatId` lanjutan, dan menampilkan jawaban berbasis knowledge base aktual.
- **Dynamic Knowledge Snapshot** – Halaman utama dan bubble asistif menarik data dari `GET /api/v1/knowledge-base` sehingga perubahan di Admin langsung terlihat.
- **Admin Panel** – Shell admin lengkap untuk mengelola profil, skills, layanan, proyek, analytics, personalisasi, dan integrasi eksternal dengan invalidasi cache otomatis.
- **Session admin aman** – Login memakai server actions yang memanggil API langsung dari server, refresh cookie HttpOnly, dan revoke saat logout; access token tidak disimpan di browser storage.
- **Accessible motion** – Efek tilt, spotlight, magnetik, floating background, dan entrance animation menghormati `prefers-reduced-motion` serta dikurangi pada perangkat mobile/coarse pointer.

## 🛡️ Admin Panel

Panel admin dapat diakses melalui `/login` dan terlindungi oleh middleware JWT + role admin. Setelah login berhasil, pengguna diarahkan ke `/admin` dan mendapatkan navigasi sidebar dengan tab:

- **Dashboard** – Ringkasan profil, layanan, dan proyek.
- **Profil** – Formulir profil lengkap dengan pratinjau avatar.
- **Skills** – CRUD + drag & drop reorder.
- **Layanan** – CRUD, rentang harga, toggle visibilitas, dan reorder.
- **Proyek** – CRUD, tech stack dinamis, set featured, reorder, dan pratinjau gambar.
- **Integrasi eksternal** – Sinkronisasi konten dan toggle visibility; pekerjaan panjang dipantau melalui job status.
- **Analytics** – Filter tanggal, provider, source, session, dan user teridentifikasi.
- **Personalisasi** – Bobot embedding, reindex background, dan reset indeks.
- **Settings** – Preferensi tema (terang, gelap, ikuti sistem).

> **Catatan:** Mock backend sederhana tersedia untuk kebutuhan Playwright test. Untuk integrasi penuh gunakan backend Golang dan set `NEXT_PUBLIC_API_URL` ke alamat server tersebut.

## 🧱 Struktur Direktori
```
app/                # Halaman Next.js (App Router)
components/chat/    # Komponen UI chat (bubble, window, input)
lib/                # Helper chat, knowledge fetcher, utilitas API
tests/              # Vitest unit test & Playwright e2e (mock backend)
```

## 🛠️ Perintah Penting
```bash
npm run dev     # Menjalankan server pengembangan di http://localhost:3000
npm run lint    # Menjalankan Next.js lint rules
npm run typecheck # Membuat ulang tipe route lalu menjalankan tsc
npm test        # Menjalankan unit test Vitest + Testing Library
npm run test:e2e # Menjalankan Playwright (mock backend otomatis)
npm run build   # Build produksi Next.js
```

### Menjalankan Admin Panel

1. Salin `.env.example` ke `.env.local`, lalu set `NEXT_PUBLIC_API_URL` dan `JWT_SECRET` (contoh `http://localhost:8080` serta secret yang sama dengan backend, minimal 32 karakter). `API_BASE_URL` / `NEXT_PUBLIC_API_BASE_URL` hanya alias lama.
2. Jalankan `npm run dev` dan buka `http://localhost:3000/login`.
3. Masuk menggunakan kredensial admin yang diberikan saat provisioning.
4. Semua tab admin menggunakan server actions + token httpOnly sehingga data tidak terekspos di bundle klien.

Jika memakai CDN avatar custom, set `AVATAR_ALLOWED_HOSTS` atau
`NEXT_PUBLIC_AVATAR_ALLOWED_HOSTS` saat build Next.js. Host harus HTTPS dan
harus sama dengan allowlist backend agar preview `next/image` dan validasi API
memiliki kebijakan yang konsisten.

## 🧪 Testing & Kualitas Kode
- Unit test menggunakan **Vitest** dan **Testing Library**.
- `setupTests.ts` mengaktifkan matcher `@testing-library/jest-dom`.
- Playwright e2e berada di `tests/e2e`. Suite ini membuat password dan secret sendiri, login lewat form, dan gagal kalau ada error di console browser. Tambahkan route baru ke `tests/e2e/mock-backend.mjs` saat UI memanggil endpoint baru.
- Konfigurasi linting mengikuti `eslint-config-next` (core web vitals + TypeScript).

## 🔗 Integrasi Backend
Frontend kini mengonsumsi endpoint backend `GET /api/v1/knowledge-base` dan `POST /api/v1/chat` secara langsung. Mock backend Playwright meniru struktur respons tersebut sehingga alur e2e (ubah data admin → knowledge base berubah → chat mengikuti) dapat diverifikasi tanpa backend Go asli.
