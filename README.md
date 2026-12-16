# AEIN — Keuangan Ateng & Sherina

Aplikasi keuangan bulanan berbasis web (PWA). Ringan, dipasang ke Home Screen iPhone, dan tersinkron *realtime* antar dua HP.

**Fitur**
- Beranda ringkas: **Total aset** + 3 grup yang bisa dibuka-tutup: **Operasional** (Uang Bulanan), **Tabungan** (Dana Darurat, Rumah AN Sherina, Pajak Mobil n Motor, Rekening Sherina), **Aset** (Emas Digital, Emas Fisik, Saham). Folder bisa ditambah, diubah, dipindah grup, dan diarsipkan.
- Catat **pengeluaran** (dengan kategori), **pemasukan/gaji** (bisa langsung dibagi ke beberapa folder), dan **pindah saldo** antar folder.
- Saldo **terbawa otomatis** ke bulan berikutnya.
- **Emas:** cukup isi gram (dipisah Emas Digital & Emas Fisik), nilainya dihitung dari harga emas terkini. Bisa ditambah selisih % untuk harga Antam, atau diisi harga manual.
- **Saham:** catat kode, jumlah lot, dan harga rata-rata per lembar (mis. 66,54), nilainya dihitung dari harga IDX hari ini, lengkap dengan untung/rugi.
- **Grafik:** komposisi aset, pengeluaran per kategori, pemasukan vs pengeluaran 6 bulan, dan siapa yang belanja.
- **Offline:** tetap bisa mencatat tanpa sinyal. Data otomatis tersinkron saat online lagi.
- Login dengan akun masing-masing. Setiap transaksi mencatat siapa yang menginput.
- Ekspor semua transaksi ke CSV. Mendukung mode gelap.

---

## Pemasangan (sekali saja, ±20 menit)

Semua langkah di bawah **gratis**. Bisa dari laptop, atau dari Safari di iPhone (aktifkan "Request Desktop Website" kalau tampilannya terpotong).

### 1. Buat project Firebase
1. Buka **console.firebase.google.com** dan login dengan akun Google.
2. Tekan **Create a project**, beri nama `aein` (Google Analytics tidak perlu, boleh dimatikan).

### 2. Aktifkan login email
1. Menu **Build → Authentication → Get started**.
2. Tab **Sign-in method**, pilih **Email/Password**, aktifkan (Enable), lalu **Save**.

### 3. Buat database
1. Menu **Build → Firestore Database → Create database**.
2. Lokasi: **asia-southeast2 (Jakarta)**. Mode: **production**. Lalu **Create**.

### 4. Pasang aturan keamanan (penting!)
1. Masih di Firestore, buka tab **Rules**.
2. Hapus isinya, lalu tempel isi file [`firestore.rules`](firestore.rules).
3. **Ganti kedua email contoh** dengan email kalian berdua (huruf kecil semua).
4. Tekan **Publish**.

Dengan aturan ini, hanya dua email tersebut yang bisa membaca dan mengubah data.

### 5. Ambil konfigurasi aplikasi
1. Buka **Project settings** (ikon ⚙️), bagian **Your apps**, pilih ikon web **`</>`**.
2. Isi nama `aein`. Firebase Hosting tidak perlu dicentang. Lalu **Register app**.
3. Akan muncul kode `const firebaseConfig = { apiKey: ..., ... }`.
4. Salin nilainya ke file [`docs/config.js`](docs/config.js). Nilai ini memang publik, jadi aman.

### 6. Online-kan aplikasinya
**GitHub Pages (disarankan):**
1. Repo ini di GitHub → **Settings → Pages**.
2. Source: **Deploy from a branch**. Branch: `main`, folder `/docs`. Lalu **Save**.
3. Dalam 1–2 menit aplikasi aktif di `https://<username>.github.io/<nama-repo>/`.

Alternatif lain: Firebase Hosting (`npx firebase deploy --only hosting`), Netlify, atau Vercel. Cukup unggah isi folder `docs/`.

### 7. Pasang di iPhone (di kedua HP)
1. Buka alamat aplikasi di **Safari**.
2. Tekan tombol **Bagikan** (kotak dengan panah ke atas), lalu **Tambah ke Layar Utama**, lalu **Tambah**.
3. Buka AEIN dari Home Screen, pilih **Daftar**, isi nama panggilan, email (yang ada di langkah 4), dan password.
4. Lakukan hal yang sama di HP pasangan.

> Setelah kalian berdua terdaftar, tutup pendaftaran agar lebih aman: Firebase → **Authentication → Settings → User actions**, hilangkan centang **Enable create (sign-up)**, lalu Save.
>
> Tombol **Daftar** di aplikasi disembunyikan lewat `allowSignup: false` di `docs/config.js`. Untuk menambah akun baru: ubah jadi `true`, aktifkan lagi sign-up di Firebase, tambahkan emailnya di Firestore Rules, lalu kembalikan ke `false`.

### 8. Isi saldo awal
- **Uang:** buka folder → **Koreksi**, lalu isi saldo sebenarnya saat ini.
- **Emas:** buka folder emas → **Beli emas**, isi gram dan modal, lalu pilih sumber dana **"Saldo awal / dana luar"**.
- **Saham:** buka folder saham → **Beli saham**, isi kode, lot, dan modal. Pilih sumber **"Saldo awal / dana luar"**.

---

## Harga saham (Google Apps Script, gratis)

Harga saham IDX tidak bisa diambil langsung dari browser. AEIN memakai Apps Script di akun Google-mu sebagai "jembatan".

1. Buka **script.google.com**, pilih **New project**, beri nama `AEIN Harga`.
2. Hapus isi `Code.gs`, lalu tempel isi file [`apps-script/Code.gs`](apps-script/Code.gs). Simpan (💾).
3. Pilih fungsi **`tesHarga`**, tekan **▶ Run**, lalu izinkan akses:
   - Pilih akunmu, lalu **Advanced**, lalu **Go to AEIN Harga**, lalu **Allow**.
   - Peringatan "unverified app" itu wajar karena script ini buatanmu sendiri.
4. Tekan **Deploy → New deployment → ⚙️ Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Lalu **Deploy**, dan salin **Web app URL** (berakhiran `/exec`).
5. Di AEIN buka **Atur → Harga saham**, tempel URL-nya, **Simpan**, lalu **Tes**. Cukup sekali, otomatis berlaku juga di HP pasangan.

Harga diambil dari Yahoo Finance, dengan cadangan Google Finance. Harga bisa tertunda ±15–20 menit selama jam bursa.

## Harga emas
- Otomatis dari **harga emas dunia (spot)**, dikonversi ke Rupiah per gram. Diperbarui setiap kali aplikasi dibuka, paling sering tiap 30 menit.
- Harga Antam/Pegadaian biasanya sedikit di atas harga dunia. Atur selisihnya di **Atur → Harga emas → Selisih (%)**, atau isi **harga manual per gram**.

---

## Untuk pengembang
```bash
npm install
node build.mjs            # bundle src/ + public/ → docs/
```
- `src/`: kode aplikasi (vanilla JS + Firebase modular SDK, tanpa framework).
- `public/`: HTML, CSS, ikon, manifest, service worker.
- `docs/`: hasil build yang disajikan. `docs/config.js` tidak ditimpa saat build ulang.
- `test/e2e.cjs`: uji dua HP memakai Firebase Emulator dan Playwright.

**Struktur data (Firestore)**
- `households/aein`: pengaturan (kategori, harga emas, URL Apps Script).
- `households/aein/folders/{id}`: `name, kind (cash|gold|stock), balance, grams, goldCost, holdings.{KODE}.{lots,cost}`.
- `households/aein/tx/{id}`: transaksi (`type, amount, date, month, folderId/fromId/toId, category, note, by, byName`).

Saldo folder diperbarui dengan `increment()` dalam satu *batch* bersama transaksinya, jadi tetap konsisten meskipun dua HP menginput bersamaan atau saat offline.

Kuota gratis Firebase (50 ribu baca/hari) jauh di atas kebutuhan dua orang.
