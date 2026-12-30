# DailyLevel — Website Daily Check-up & Self-Growth (Tema Solo Leveling)

Website harian bertema **Solo Leveling `[SYSTEM]`** untuk membantu kamu memantau kondisi harian, menyelesaikan **Daily Quest**, mengatur **To-Do List**, mencatat **uang keluar masuk**, **belajar efektif**, menyimpan **catatan**, naik level (**Level Up & Stat Points**), serta berkonsultasi dengan **Chatbot AI lokal / API bebas**.

---

## Fitur Utama

1. **Status Window (Dashboard & Daily Check-up)**
   - Daily Check-up harian (Mood, Energi, Fokus, Durasi Tidur, Air Minum, Rasa Syukur & Refleksi) → **+40 XP & +1 VIT**.
   - Radar Chart 6 Stat RPG: `STR` (Fisik), `INT` (Belajar), `DIS` (Disiplin), `FIN` (Keuangan), `VIT` (Kesehatan), `WIS` (Catatan).
   - Grafik perolehan XP 7 hari & **Heatmap Kebiasaan 35 hari**.
   - Notifikasi ala Solo Leveling saat Daily Quest belum selesai atau sudah **FULL CLEAR**.

2. **Daily Quest (Quest Harian Otomatis Reset)**
   - Quest berbasis progres (contoh: `3/8 gelas`, `20/45 menit`) maupun centang langsung.
   - Otomatis reset setiap hari baru + **Peti Bonus Full Clear (+100 XP & +1 DIS)**.
   - Buat, edit, dan hapus template Daily Quest sesuai targetmu.

3. **Mission Log (To-Do List)**
   - Prioritas `Low / Medium / High / Critical`, kategori, deadline, filter, pencarian, dan hadiah XP.
   - Sinergi otomatis: menyelesaikan tugas ikut menambah progres Daily Quest `DIS`!

4. **Treasury & Keuangan (Uang Keluar Masuk)**
   - Catat **Pemasukan** & **Pengeluaran** lengkap dengan kategori, metode pembayaran (Cash, QRIS, E-Wallet, Transfer), filter bulan & pencarian.
   - Batas **Budget Bulanan** dengan indikator peringatan jika melewati 80% / 100%.
   - Grafik arus kas 7 hari & breakdown kategori pengeluaran.
   - **Target Tabungan (Saving Goals)** + fitur setor tabungan!

5. **Training Ground (Fitur Belajar)**
   - **Pomodoro / Deep Focus Timer** (25m / 45m / 50m / Break) dengan ring progres neon, otomatis mencatat sesi belajar, menambah **INT XP**, dan menambah progres Daily Quest belajar.
   - **Flashcards (Spaced Repetition)** interaktif dengan efek flip 3D dan penjadwalan review otomatis (*Ulangi / Lumayan / Mudah*).
   - Statistik waktu belajar per topik & log manual.

6. **Shadow Grimoire (Catatan Saya)**
   - Catatan dengan dukungan **Markdown** (heading, bold, kode, quote, checklist `- [ ]`), pin di atas, aksen warna, tag, kategori, dan pencarian.
   - Tombol **"Simpan ke Catatan"** langsung dari balasan Chatbot AI!

7. **Level Up, Rank & Achievements**
   - Naik Rank dari `E` → `D` → `C` → `B` → `A` → `S` → `Shadow Monarch`.
   - Setiap naik level mendapatkan **+3 Stat Points (SP)** yang bisa kamu alokasikan ke stat pilihan.
   - 12 Achievement / Title yang bisa dipakai di profil.

8. **SYSTEM AI Chatbot (Lokal & API Bebas)**
   - **Offline Smart Assistant (Default, 100% Gratis tanpa API key)**: langsung membaca data Level, Quest, To-Do, Keuangan, dan Belajarmu hari ini!
   - Mendukung **OpenAI-Compatible API bebas**:
     - **Ollama Lokal** (`http://localhost:11434/v1`)
     - **LM Studio Lokal** (`http://localhost:1234/v1`)
     - **Groq** (`https://api.groq.com/openai/v1`)
     - **OpenRouter** (`https://openrouter.ai/api/v1`)
     - **Google Gemini OpenAI Endpoint** (`https://generativelanguage.googleapis.com/v1beta/openai`)
     - **Custom Endpoint** lainnya.
   - Ada widget **floating chat** di pojok kanan bawah dan tab **SYSTEM AI** layar penuh.

9. **Fitur Tambahan**
   - **Command Palette (`Ctrl + K`)** untuk loncat menu & buat tugas/transaksi/catatan super cepat.
   - **Efek Suara SYSTEM** berbasis Web Audio API (bisa di-mute di topbar).
   - **Backup / Export JSON** seluruh data di menu Pengaturan.

---

## Struktur Teknologi

- **Frontend:** HTML5 (`frontend/index.html`), CSS3 (`frontend/styles.css`), JavaScript (`frontend/js/fx.js`), dan **TypeScript** (`frontend/src/*.ts` dikompilasi ke `frontend/dist/*.js`)
- **Backend:** Python 3.13 + **FastAPI** + **Uvicorn** (`backend/`)
- **Database:** **MySQL 8** (`database/schema.sql`, koneksi via `PyMySQL`) — otomatis fallback ke SQLite lokal jika service MySQL di Laragon belum dinyalakan.

---

## Cara Menjalankan di Windows (Laragon)

### 1. Jalankan MySQL (Opsional tapi Direkomendasikan)
1. Buka **Laragon** → klik **Start All** (atau start **MySQL**).
2. Konfigurasi default di file `.env` sudah cocok dengan Laragon (`host=127.0.0.1`, `port=3306`, `user=root`, password kosong, database `dailylevel`).
3. Database & seluruh tabel akan dibuat otomatis saat server dijalankan. (Atau import manual file `database/schema.sql` lewat HeidiSQL/phpMyAdmin jika mau.)

### 2. Jalankan Website
Klik dua kali **`start.bat`**, atau lewat terminal:
```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000 --reload
```
Lalu buka browser di: **http://127.0.0.1:8000**

### 3. Build Ulang TypeScript (Jika Mengubah `frontend/src/*.ts`)
```powershell
cd frontend
npm run build
```
*(Folder `frontend/dist/` sudah dikompilasi dan siap langsung dipakai!)*

---

## Menghubungkan Chatbot Lokal (Ollama)
1. Instal Ollama dari https://ollama.com
2. Jalankan model di terminal:
   ```powershell
   ollama run llama3.2
   ```
3. Di website DailyLevel, buka tab **SYSTEM AI** → pilih Preset **Ollama Lokal** → klik **Simpan Pengaturan AI** → klik **Tes Koneksi API**.
