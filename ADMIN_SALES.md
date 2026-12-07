# Panel Penjualan IPI Digital

Status: database dan kedua Edge Function diaktifkan pada 7 Desember 2026. Panel tersedia di `https://ipi-digital.com/admin.html` setelah publikasi cabang website. Urutan di bawah menjadi panduan untuk penerapan berikutnya.

## Fitur

- Panel `admin.html` yang responsif untuk HP dan desktop.
- Login kode 6 digit yang dikirim hanya ke chat Telegram admin yang sudah tersimpan di Supabase Vault.
- Kode berlaku 5 menit, sekali pakai, maksimal 5 percobaan per kode; permintaan kode dibatasi 45 detik dan 5 kali/jam.
- Sesi acak 256 bit berlaku 12 jam, hanya hash yang disimpan di database; token di browser berada di sessionStorage. Keluar mencabut sesi server.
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
- Tracking kunjungan/pengunjung dan laba operasional belum termasuk versi ini.

## Pengujian

Workflow `Shop admin checks` menjalankan `node --test tests/*.test.mjs` dan pengujian PostgreSQL 17 terisolasi. Tidak ada rahasia produksi atau koneksi database produksi dalam workflow.

Tes mencakup penolakan akses anonim, sesi kedaluwarsa, OTP salah/terpakai, pembatasan kode, konflik pembaruan, mata uang terpisah, refund, pengecualian data uji, dan idempotensi unggahan.
