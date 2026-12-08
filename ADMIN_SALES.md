# Panel Penjualan IPI Digital

Status: database dan kedua Edge Function diaktifkan pada 7 Desember 2026. Panel tersedia di `https://ipi-digital.com/admin.html` setelah publikasi cabang website. Urutan di bawah menjadi panduan untuk penerapan berikutnya.

## Fitur

- Panel `admin.html` yang responsif untuk HP dan desktop.
- Login kode 6 digit yang dikirim hanya ke chat Telegram admin yang sudah tersimpan di Supabase Vault.
- Kode berlaku 5 menit, sekali pakai, maksimal 5 percobaan per kode; permintaan kode dibatasi 45 detik dan 5 kali/jam.
- Sesi acak 256 bit berlaku 12 jam tanpa Ingat perangkat, atau maksimal 30 hari bila dipilih saat verifikasi OTP. Hanya hash disimpan di database; sesi perangkat pribadi disimpan di localStorage dengan waktu kedaluwarsa. Keluar mencabut sesi server dan membersihkan penyimpanan perangkat.
- Semua data pelanggan, file bukti dan RPC hanya dapat diakses server; akses admin diverifikasi setiap permintaan.
- Pesanan disimpan setelah validasi harga server dan upload bukti ke bucket privat.
- Kegagalan notifikasi Telegram tidak menghapus pesanan yang sudah tersimpan. Status notifikasi dapat dilihat di panel.
- Persetujuan pembayaran mencatat nominal yang benar-benar diterima, bukan langsung mempercayai bukti unggahan.
- Omzet IDR dan USDT terpisah. Nominal setelah refund bukan laba bersih.
- Status pengiriman manual dan pencatatan refund penuh, dengan riwayat perubahan dan versi untuk mencegah penimpaan dari sesi lain.
- Data uji dikecualikan secara default. Nama pelanggan berawalan kata UJI atau TEST dikenali sebagai data uji; admin dapat mengubah klasifikasi.
- CSV mengekspor halaman pesanan yang sedang dilihat (maksimal 30 baris), dengan pengamanan formula spreadsheet.

## Urutan aktivasi

1. Terapkan `supabase/shop-admin-schema.sql` pada proyek IPI Signal yang sudah digunakan website. Jangan mengekspos schema `ipi_payment_private` ke Data API.
2. Deploy `supabase/functions/ipi-shop-admin/` sebagai Edge Function `ipi-shop-admin`, dengan `verify_jwt=true`.
3. Deploy ulang `supabase/functions/ipi-payment/` sebagai `ipi-payment`, tetap dengan `verify_jwt=true`. Sertakan `index.ts`, `handler.mjs`, dan `catalog.json`.
4. Gabungkan PR ke cabang publikasi `claude/website-redirect-hack-2v1sht`.
5. Buka `https://ipi-digital.com/admin.html`, minta kode Telegram, lalu masuk.
6. Uji pesanan yang jelas ditandai UJI. Pastikan bukti tampil, setujui pembayaran uji, tandai dikirim, catat refund uji, dan periksa statistik dengan/ tanpa data uji. Jangan menyetujui pesanan pelanggan sebagai bagian dari tes.

Kredensial Telegram tetap dibaca dari secret Vault yang sudah ada:
`ipi_shop_telegram_token` dan `ipi_shop_telegram_chat`. Tidak ada token bot atau service-role key di frontend atau repositori.

## Cara menggunakan

- Periksa dana masuk pada rekening/wallet, buka detail pesanan, isi nominal yang diterima, kemudian pilih **Setujui pembayaran**.
- Kirim produk melalui proses manual yang sekarang, kemudian pilih **Produk sudah dikirim**.
- Jika bukti tidak cocok, pilih **Tolak bukti**; **Periksa ulang** mengembalikannya ke antrean.
- **Catat refund penuh** hanya dipakai setelah dana dikembalikan. Tombol tidak melakukan transfer.
- Jangan memakai panel dari perangkat umum. Tutup sesi melalui tombol **Keluar**.
- Hanya pemegang Telegram admin yang dapat masuk. Jangan membagikan kode login atau token sesi.

## Arti statistik

- Pesanan masuk: berdasarkan waktu bukti berhasil disimpan.
- Pembayaran disetujui dan omzet: berdasarkan waktu admin menyetujui pembayaran dan nominal yang dicatat diterima.
- Refund: berdasarkan waktu refund dicatat. Omzet setelah refund dalam periode merupakan penerimaan dikurangi refund yang dicatat pada periode tersebut.
- Pesanan belum dikirim pada kartu ringkasan mencakup semua waktu; tabel mengikuti periode dan status yang dipilih.
- Grafik menunjukkan maksimal 30 tanggal dengan penerimaan dalam periode, sebelum refund. Produk terlaris mengecualikan pesanan yang telah direfund.
- Waktu yang ditampilkan mengikuti Jakarta.
- Pesanan lama sebelum penerapan tidak direkonstruksi karena bukti dan persetujuannya belum tersimpan sebagai ledger. Fitur ini tidak membuat data penjualan palsu.
- Laba operasional belum termasuk versi ini. Statistik kunjungan tersedia pada bagian Pengunjung & Grup.

## Pengujian

Workflow `Shop admin checks` menjalankan `node --test tests/*.test.mjs` dan pengujian PostgreSQL 17 terisolasi. Tidak ada rahasia produksi atau koneksi database produksi dalam workflow.

Tes mencakup penolakan akses anonim, sesi kedaluwarsa, OTP salah/terpakai, pembatasan kode, konflik pembaruan, mata uang terpisah, refund, pengecualian data uji, dan idempotensi unggahan.

## Versi Lite dan statistik pengunjung

- Website publik memakai tema terang, warna ungu dan logo IPI tetap sama. Tidak ada splash, starfield, glow, blur, atau timer promosi berulang. Katalog, harga, diskon, bahasa ID/EN dan alur pembayaran dipertahankan.
- Tombol Telegram mengambang mengarah ke https://t.me/+HR5R4Z1QCDc5Mzc1, ditempatkan di atas bar pembelian pada halaman produk.
- Jalankan `supabase/site-analytics.sql`, deploy `ipi-site-events` dengan `verify_jwt=false` (fungsi memeriksa API key publik dalam body), lalu deploy ulang `ipi-shop-admin` dengan JWT tetap aktif. Jangan menonaktifkan JWT pembayaran atau admin.
- Pengunjung unik dihitung dari ID browser acak yang diganti setiap 30 hari. Sesi adalah tab browser. Bukan identifikasi orang yang pasti. Do Not Track, Global Privacy Control, penyimpanan yang diblokir, dan sesi admin di tab yang sama tidak dilacak.
- View halaman dihitung setiap halaman dimuat. View grup dihitung saat tautan grup terlihat minimal 50%, maksimal sekali per grup/halaman/sesi. Klik join dicatat per grup dan posisi tombol, dengan penahan klik ganda 2 detik. Ini bukan jumlah anggota baru atau pembaca di Telegram.
- Detail analitik ditampilkan dalam jendela 90 hari; event lebih lama dibersihkan saat batch baru masuk. Periode Semua untuk analitik berarti maksimal 90 hari, berbeda dengan ledger penjualan. Data sebelum aktivasi tidak direkonstruksi.
- Hanya hostname sumber kunjungan, hash ID browser/sesi/IP, halaman yang diizinkan dan event tombol yang disimpan. Tidak ada IP mentah, URL lengkap, isi formulir atau kontak pelanggan. Hash memakai salt server. Data detail dan RPC dibatasi service_role; statistik hanya melalui sesi admin yang diverifikasi.
- Pengiriman analitik tidak menahan tautan atau formulir. Angka bisa kurang dari kunjungan nyata saat jaringan gagal, pemblokir aktif atau batas 120 event per IP per 10 menit tercapai. Key publik dan origin bukan perlindungan terhadap pemalsuan event; statistik ini perkiraan, bukan pencatatan keuangan.

## Login aplikasi pembungkus website

Perbaikan 8 Desember 2026: login dapat dipertahankan sesudah WebView/aplikasi ditutup dengan pilihan **Ingat perangkat ini selama 30 hari**. Pilihan ini aktif secara bawaan pada formulir OTP; matikan untuk perangkat bersama.

- Terapkan `supabase/shop-remembered-device.sql` sebelum deploy ulang `ipi-shop-admin`, JWT tetap aktif. RPC baru memakai pemeriksaan kode Telegram yang sama, sekali pakai, lima menit, maksimal lima percobaan. Hanya verifikasi OTP berhasil yang boleh membuat sesi panjang; sesi lama tidak diperpanjang.
- Publikasikan `admin-session.js` bersama `admin.js` dan `admin.html`. Semua tindakan admin tetap memeriksa hash sesi dan masa berlaku di server. Tidak ada sesi yang dibuat langsung untuk pengujian produksi.
- Sesudah pembaruan, lakukan login OTP satu kali dengan pilihan Ingat perangkat dicentang. Sesi lama yang dibuat sebelum pembaruan tetap berakhir sesuai waktu sebelumnya.
- Penutupan aplikasi dan putus jaringan tidak menghapus sesi. Keluar, kedaluwarsa, pencabutan server, atau penghapusan data aplikasi akan membutuhkan kode lagi. Tidak ada janji login permanen tanpa batas.
- Pembungkus Android harus mengaktifkan JavaScript serta DOM Storage (`webView.settings.domStorageEnabled = true`), memakai WebView dengan profil/data yang tetap dan tidak membersihkan localStorage/data website saat aplikasi ditutup. Gunakan URL/domain admin HTTPS yang sama setiap kali; penyimpanan browser dan aplikasi berbeda.
- Bila localStorage ditolak, login tetap bisa dipakai selama sesi aktif dan panel menampilkan peringatan bahwa login belum dapat diingat. Website tidak dapat mengatasi aplikasi yang sengaja menghapus penyimpanannya.
- Tes meniru penutupan WebView dengan sessionStorage baru dan localStorage yang sama, login/keluar dari handler frontend asli, jaringan gagal, penyimpanan diblokir, OTP salah/ulang/kedaluwarsa, batas percobaan, pencabutan sesi, serta izin RPC privat. Tes database dijalankan terisolasi.
