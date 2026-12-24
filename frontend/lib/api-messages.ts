import { isApiError } from "./api-client";

// The API answers in English for every client. These are the messages an admin
// can run into, in the interface language.
const API_MESSAGES: [RegExp, string][] = [
  [/^(invalid or expired token|authentication required)$/, "Sesi Anda sudah berakhir. Silakan masuk lagi."],
  [/^invalid credentials$/, "Email atau password salah."],
  [/^too many login attempts$/, "Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi."],
  [/^too many requests$/, "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi."],
  [/^admin access required$/, "Akun ini tidak punya akses admin."],
  [/^(resource|session|job) not found$/, "Data tidak ditemukan. Mungkin sudah dihapus; muat ulang halaman ini."],
  [/^another sync or reindex is already running$/, "Sinkronisasi atau reindex lain sedang berjalan. Coba lagi setelah selesai."],
  [/^interrupted by a restart; start it again$/, "Terputus karena server dimulai ulang. Jalankan lagi."],
  [/^the server is shutting down/, "Terputus karena server dimulai ulang. Jalankan lagi."],
  [/^no content available for embeddings$/, "Basis pengetahuan masih kosong."],
  [/^source disabled$/, "Sumber ini sedang dinonaktifkan."],
  [/^invalid (request payload|payload|request body|lead)$/, "Periksa kembali data yang diisi."],
  [/^unsupported media type$/, "Tipe file ini tidak didukung."],
  [/^content type mismatch$/, "Isi file tidak sesuai dengan tipenya."],
  [/^svg uploads are disabled$/, "File SVG tidak diizinkan."],
  [/^file is (empty|not a valid image)$/, "File ini bukan gambar yang valid."],
  [/^image dimensions are too large$/, "Dimensi gambar terlalu besar. Perkecil dulu gambarnya."],
  [/^file exceeds \d+ bytes$/, "Ukuran file terlalu besar."],
  [/^(internal server error|login failed|session request failed|failed to .+)$/, "Server sedang bermasalah. Coba lagi sebentar lagi."],
];

const FIELD_MESSAGES: [RegExp, (match: RegExpMatchArray) => string][] = [
  [/^is required$/, () => "Wajib diisi"],
  [/^must be at least (\S+) characters$/, (m) => `Minimal ${m[1]} karakter`],
  [/^must be at most (\S+) characters$/, (m) => `Maksimal ${m[1]} karakter`],
  [/^must be at least (\S+)$/, (m) => `Minimal ${m[1]}`],
  [/^must be at most (\S+)$/, (m) => `Maksimal ${m[1]}`],
  [/^must be between (\S+) and (\S+)$/, (m) => `Isi angka ${m[1]}–${m[2]}`],
  [/^is not configured$/, () => "API key penyedia ini belum diisi di server"],
  [/^must be at most (\S+) items$/, (m) => `Maksimal ${m[1]} item`],
  [/^must not contain duplicates$/, () => "Tidak boleh ada yang sama"],
  [/^(has the wrong type|is invalid)$/, () => "Isian tidak valid"],
  [/^must be a valid email address$/, () => "Format email tidak valid"],
  [/^must be a valid URL$/, () => "URL tidak valid"],
  [/^must be a three-letter currency code$/, () => "Gunakan kode mata uang tiga huruf, misalnya IDR"],
  [/^must be greater than or equal to price_min$/, () => "Harga maksimal harus >= harga minimal"],
  [/^is incorrect$/, () => "Password salah"],
  [/^must differ from the current password$/, () => "Harus berbeda dari password saat ini"],
  [/^is too easy to guess$/, () => "Terlalu mudah ditebak. Hindari kata umum, pola, dan nama Anda"],
  [/^avatar URL host is not approved$/, () => "Host gambar ini tidak diizinkan. Gunakan tombol Unggah."],
];

export function translateApiMessage(message: string): string {
  return API_MESSAGES.find(([pattern]) => pattern.test(message))?.[1] ?? message;
}

export function translateFieldMessage(message: string): string {
  for (const [pattern, translate] of FIELD_MESSAGES) {
    const match = message.match(pattern);
    if (match) return translate(match);
  }
  return message;
}

/** Text to show for a failed API call. */
export function describeError(error: unknown, fallback: string): string {
  if (isApiError(error)) {
    return translateApiMessage(error.message) || fallback;
  }
  return fallback;
}
