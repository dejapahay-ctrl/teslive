# MPIE Live Etalase (Next.js)

Persyaratan: Node.js 18.18 atau lebih baru dan MySQL 5.7+ (atau MariaDB yang mendukung kolom JSON).

    npm install
    npm run dev

Buka http://localhost:3001. Server memakai custom Next.js HTTP server agar WebSocket signaling live dan halaman aplikasi menggunakan port yang sama.

## MySQL

Jalankan MySQL dari Laragon, lalu buat database:

    CREATE DATABASE mpie CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

Salin `.env.example` menjadi `.env.local`, lalu sesuaikan `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, dan `DB_NAME`. Nilai bawaan cocok untuk Laragon lokal dengan user `root` tanpa kata sandi. Tabel `mpie_state` dan `mpie_users` dibuat otomatis saat server pertama kali dijalankan. Akun disimpan masing-masing sebagai baris di `mpie_users`; toko dan sesi disimpan di `mpie_state`. Jika database masih kosong, data lama dari `data/mpie.json` akan diimpor satu kali, termasuk seluruh akun; file lama tidak dihapus otomatis.

Untuk Railway dan Vercel, set environment variable `DATABASE_URL` dengan format:

    mysql://USER:PASSWORD@HOST:PORT/DATABASE

Aplikasi mendukung juga `MYSQL_URL` atau `MYSQL_PUBLIC_URL` sebagai fallback. `DATABASE_URL` diprioritaskan dibanding variabel `DB_*`. Jika Railway menyediakan parameter SSL, tambahkan query seperti `?sslmode=require` atau `?ssl=true`.

Untuk streaming live dari Vercel, set juga `NEXT_PUBLIC_LIVE_WS_URL` ke URL publik server Railway yang menjalankan `npm start`, misalnya:

    NEXT_PUBLIC_LIVE_WS_URL=wss://nama-aplikasi.up.railway.app

URL boleh memakai `https://` atau `wss://`; aplikasi akan menambah `/ws` bila belum ada. Tanpa variabel ini, halaman Vercel menampilkan daftar live melalui API tetapi tidak mencoba membuat WebSocket berulang kali.

Untuk menyalin database lokal ke Railway:

    $env:TARGET_DATABASE_URL = "mysql://USER:PASSWORD@HOST:PORT/DATABASE"
    npm run db:migrate:railway

Variabel `SOURCE_DATABASE_URL` opsional; tanpa itu migrasi memakai `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, dan `DB_NAME` dari environment atau `.env.local`. Skrip membuat tabel target jika belum ada dan mengganti isi `mpie_state` serta `mpie_users` dari database lokal.

## Akun dan role

- Akun dibuat oleh **Superadmin** dari halaman administrasi dengan username, kata sandi, role, dan toko/kanal tujuan. Superadmin dapat memilih **Semua Area**, sedangkan Dosen dapat memilih semua toko atau semua kanal dalam areanya; perubahan role atau penetapan toko/kanal tersimpan saat tombol **Simpan** ditekan. Akun tanpa penetapan tidak dapat masuk. Pendaftaran mandiri tidak tersedia. Username terdiri dari 3–32 karakter: huruf, angka, titik, garis bawah, atau tanda hubung.
- **Superadmin** masuk menggunakan username dan kata sandi; username bootstrap dapat diatur melalui `SUPERADMIN_USERNAME`, dan kata sandi minimal 12 karakter. Akun bootstrap otomatis ditetapkan ke **Semua Toko**.
- **Dosen - Online Selling** memiliki akses administrasi untuk mengelola akun/role/toko, melihat serta menghentikan siaran, dan akses Online Selling untuk mulai live, pin produk, serta mengelola etalase dalam cakupan toko yang ditetapkan. Pilih **Semua Toko** untuk cakupan seluruh toko.
- Dosen - Online Selling dengan cakupan **Semua Toko** dapat menambah dan menghapus toko Online Selling. Penghapusan ditolak jika toko masih ditetapkan ke akun atau memiliki live aktif. Dosen dengan cakupan satu toko tetap hanya dapat mengelola toko yang ditetapkan.
- **Online Selling** setelah login langsung masuk ke pilihan mulai live atau kelola etalase untuk toko yang ditetapkan. Akun ini tidak dapat mengelola toko lain.
- **View - Online Selling** hanya dapat melihat dan bergabung ke siaran di toko yang ditetapkan. Akun ini tidak dapat mengelola etalase, memulai siaran, atau mengakses live toko lain.
- **Komunikasi Bisnis** dapat memulai live dan mengelola etalase pada satu kanal Komunikasi Bisnis yang ditetapkan. Kanal dan etalasenya terpisah dari Online Selling.
- Saat membuat akun, pilih tipe role (Dosen, View, atau Live & Etalase), area (Online Selling atau Komunikasi Bisnis), lalu toko/kanal. Akses Live dan pengelolaan etalase mengikuti role yang dipilih.
- **Dosen - Komunikasi Bisnis** dapat mengelola akun dalam cakupan kanalnya dan memulai/menghentikan live pada kanal yang ditetapkan, termasuk memilih **Semua Kanal Komunikasi Bisnis**.
- Dosen - Komunikasi Bisnis dengan cakupan **Semua Kanal Komunikasi Bisnis** dapat memilih dan mengelola akun/live di seluruh kanal; hanya Superadmin yang dapat mengubah daftar kanal.
- **View - Komunikasi Bisnis** hanya dapat melihat siaran dan mengirim komentar manual pada satu kanal Komunikasi Bisnis yang ditetapkan.
- Setelah memilih kanal, role Komunikasi Bisnis dan Dosen - Komunikasi Bisnis dapat mengelola etalase kanal atau memulai live. Setiap kanal memiliki daftar produk terpisah; View dapat melihat etalase tanpa pembelian.
- Kanal Komunikasi Bisnis 1–7 terpisah dari toko Online Selling. Live Komunikasi Bisnis tidak menghasilkan komentar otomatis; komentar hanya berasal dari pengguna yang mengirimkannya.
- **Superadmin** dapat menambah dan menghapus toko Online Selling maupun kanal Komunikasi Bisnis. Kanal Komunikasi Bisnis tetap dibatasi maksimal tujuh; penghapusan toko/kanal ditolak jika masih ditetapkan ke akun atau memiliki live aktif.
- Dosen hanya dapat mengelola akun dalam area dan cakupan toko/kanalnya yang ditetapkan. **Superadmin** dapat melihat serta mengelola semua area dan kanal.
- Superadmin dapat mengelola semua akun dan siaran. Dosen - Online Selling dan Dosen - Komunikasi Bisnis dapat mengelola akun serta siaran dalam cakupan toko/kanalnya masing-masing. Akun sendiri dan admin aktif terakhir tidak dapat dihapus atau dinonaktifkan. Menghapus akun juga mencabut semua sesi login akun tersebut. Akun bootstrap dibuat saat aplikasi pertama kali memeriksa sesi atau menerima login.
- Akun lama dengan role Dosen otomatis dimigrasikan ke **Dosen - Online Selling** saat data dibaca.
- Akun lama dimigrasikan ke username dari bagian sebelum `@` pada email lama (ditambahkan angka jika bentrok); field email dihapus dari data akun. Akun bootstrap lama dengan `SUPERADMIN_EMAIL` tetap memakai bagian sebelum `@` sebagai username.

Contoh PowerShell sebelum menjalankan server:

    $env:SUPERADMIN_USERNAME = "superadmin"
    $env:SUPERADMIN_PASSWORD = "ganti-dengan-kata-sandi-kuat"
    npm run dev

Untuk mode produksi, jalankan `npm run build` lalu `npm run start`. Perintah `start` menjalankan `server.js`, server HTTP custom yang juga menangani WebSocket signaling pada `/ws`; jangan menggantinya dengan `next start`. Akun disimpan di tabel MySQL `mpie_users`, sedangkan sesi dan data etalase disimpan di `mpie_state` pada database yang dikonfigurasi. Folder data dan berkas `.env` tidak masuk ke Git. Buat backup database MySQL secara berkala. Untuk deployment, gunakan HTTPS agar akses kamera/mikrofon tersedia dan WebSocket memakai koneksi aman.

Pada hosting Windows/IIS dengan ARR, sertakan `web.config` di root deployment agar modul WebSocket aktif. Pastikan fitur WebSocket juga diaktifkan pada pengaturan hosting dan reverse proxy meneruskan permintaan `Upgrade` untuk `/ws` ke proses Node.js yang menjalankan `npm start`. Jika halaman bisa dibuka tetapi tombol live terus menampilkan "Menghubungkan ke server live…", periksa konfigurasi WebSocket/reverse proxy dan log proses Node.js.

## Catatan live

Video/audio disalurkan langsung melalui WebRTC mesh; aplikasi memakai STUN publik Google untuk membantu negosiasi koneksi. Kamera meminta resolusi ideal 1080p pada 30 fps, dan encoder video membatasi bitrate hingga 3 Mbps per penonton sambil memprioritaskan resolusi. Hasil aktual tetap bergantung pada kemampuan kamera, browser, dan kondisi jaringan. Jika halaman host dimuat ulang atau koneksi host terputus, live akan berakhir. Server aplikasi hanya menangani signaling, akun, dan chat—bukan relay media. Karena itu, koneksi dapat gagal pada jaringan yang memerlukan TURN, dan konsumsi upload host bertambah untuk setiap penonton. Cocok untuk demo atau kelas kecil, bukan siaran besar. Untuk produksi, pasang TURN/SFU sendiri, gunakan penyimpanan/database produksi, batasi pendaftaran, dan atur kebijakan privasi jaringan.

## Toko dan etalase

Tersedia enam pilihan toko: Baju, Sepatu, Makanan, Elektronik, Laptop, dan Kamera. Setiap etalase berisi 10 produk contoh dan dapat memuat maksimal 10 produk.

Pada komentar live, username ditampilkan tebal dan dapat diklik untuk membalas. Balasan ditampilkan dengan username tujuan di depan teks pesan; hanya username yang dicetak tebal.
