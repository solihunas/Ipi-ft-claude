# Asisten produk IPI Digital

Jendela bantuan teks terdapat di beranda, detail produk, pembayaran, dan halaman bukti tersimpan. Tombol Tanya AI berada di atas tombol Telegram; halaman admin tidak memasang chat publik.

## Mengatur dari admin

1. Masuk ke `https://ipi-digital.com/admin.html` menggunakan kode Telegram. Pilih **Pengetahuan & Doktrin AI**.
2. **Tambah pengetahuan**: isi pertanyaan/judul, variasi kata kunci dipisahkan titik koma, jawaban resmi, dan jenis FAQ atau Panduan. Centang **Terbitkan** lalu simpan. Draf serta arsip tidak dipakai untuk menjawab. Maksimum 100 entri termasuk arsip; arsip dapat dipulihkan dan diedit.
3. **Doktrin jawaban**: atur bahasa, gaya membantu, dan arahan bisnis. Simpan. Ini tidak mengganti batas keamanan, akses data, harga katalog, atau izin tindakan.
4. **Koneksi DeepSeek**: masukkan API key pada kolom password lalu simpan. Key disimpan terenkripsi di Supabase Vault dengan nama `ipi_shop_deepseek_key`. Nilai tidak dibaca kembali oleh panel/browser dan tidak disimpan di penyimpanan browser.
5. Centang **Aktifkan jawaban DeepSeek**, tetapkan batas panggilan dan simpan. Coba pertanyaan seperti “Apakah VPS bisa membantu menjalankan MT5?”. FAQ yang persis cocok dan pertanyaan harga tidak memanggil model.
6. Tinjau **Pertanyaan yang belum terjawab**. “Jadikan draf” hanya mengisi formulir; tulis dan periksa jawaban sebelum menyimpan serta menerbitkan. Isi percakapan tidak otomatis menjadi doktrin.

Tanpa key atau ketika DeepSeek dijeda/batas panggilan tercapai, chat menjawab dari FAQ/panduan resmi yang relevan dan menampilkan label sumber. Ini bukan jawaban DeepSeek. Key tersimpan tidak menjamin key valid atau saldo tersedia; pengetesan model langsung baru bisa dilakukan setelah key diisi.

Harga berasal dari `supabase/functions/ipi-payment/catalog.json`; salinan pada fungsi asisten harus identik (diperiksa tes). Pertanyaan harga mengenali “harga” dan “harganya”, mengutamakan produk yang disebut pada pesan saat ini, lalu konteks dua putaran sebelumnya. Jika EA MT5 disebut tanpa varian, tampilkan dua pilihan EA. Biaya di luar katalog (misalnya VPS) tidak ditebak. Harga akhir dan kode unik mengikuti checkout. FAQ tidak boleh dipakai sebagai pengelola harga atau pemberi diskon baru.

## Alur dan batas

Browser mengirim hanya teks, UUID percakapan, UUID permintaan, dan identitas API publik ke `ipi-assistant`. Tidak menerima riwayat/peran/system prompt/model/alat dari browser. Riwayat dua putaran terakhir diambil dari server dengan hash percakapan dan IP yang sama, dalam jendela 30 menit. Chat baru membuat percakapan baru. Tidak ada penyimpanan chat di browser.

FAQ atau variasi pertanyaan yang cocok persis dijawab langsung. Pencarian kata kunci berbobot memilih maksimal tiga panduan terbit yang relevan. Ini pencarian teks sederhana, belum pencarian semantik/embedding; admin perlu menambah variasi kata kunci untuk pertanyaan yang terlewat. Pertanyaan tanpa rujukan diarahkan ke admin. Rujukan yang ditemukan disertakan dalam konteks terbatas ke `deepseek-flash`, thinking dinonaktifkan, keluaran maksimal 400 token. Tidak ada tool calling, browsing, unggahan, gambar, eksekusi kode, tindakan pembayaran, atau akses pesanan.

Batas awal: 5 permintaan per menit/IP; 20 per hari/percakapan; 100 per hari/IP; satu permintaan berjalan/IP dalam 45 detik. Batas umum 2.000 permintaan/hari. Identitas browser yang diganti tidak melewati batas IP dan batas global. Semua permintaan valid dicatat, termasuk FAQ. Batas panggilan model global dicadangkan secara atomik sebelum pemanggilan: awal 100/hari dan 1.000/bulan, dapat diubah admin sampai maksimum 1.000/hari dan 10.000/bulan. Ini batas jumlah percobaan, bukan hard limit dalam dolar. Percobaan gagal/timeout tetap menghabiskan kuota secara konservatif dan tidak otomatis diulang. Cek saldo dan pemakaian di DeepSeek; sesuaikan kuota dengan anggaran. CORS dan key publik bukan rahasia atau jaminan penolak bot; kuota global adalah perlindungan pengeluaran utama.

Data riwayat berada dalam schema privat `ipi_payment_private`, RLS aktif, tanpa akses anon/authenticated. IP dan UUID percakapan di-hash dengan salt server; IP mentah tidak disimpan. Chat mengingatkan agar tidak mengirim data pribadi; pola umum API key, email, telepon, kode, dan rekening ditolak sebelum penyimpanan. Penyaring pola tidak dapat menjamin deteksi semua data pribadi. Pesan/ jawaban yang disimpan berumur lebih dari 32 hari dibersihkan saat ada permintaan baru, tanpa janji pembersihan terjadwal bila website tidak dikunjungi. Hanya dua putaran relevan dan rujukan terpilih yang dikirim ke DeepSeek, bukan data pelanggan/pembayaran. Jawaban ditampilkan sebagai teks; tautan tindakan berasal dari UI statis.

Tidak ada jaminan prompt injection atau halusinasi dapat dihilangkan 100%. Model hanya menerima informasi yang memang boleh diketahui publik, tanpa rahasia/izin tindakan; validasi masukan, batas konteks/output, pemeriksaan sesi admin, RLS, dan kuota dijalankan di server. Jawaban penting tetap perlu dikonfirmasi kepada admin. Doktrin tidak boleh memuat rahasia, nomor akun pelanggan, atau isi produk berbayar.

## Penerapan

1. Terapkan `supabase/assistant-schema.sql` pada proyek website yang sama; pastikan Vault tersedia. Ini menambah data AI tanpa mengubah ledger penjualan atau sesi admin.
2. Deploy `supabase/functions/ipi-assistant/{index.ts,handler.mjs,transport.mjs,catalog.json}` sebagai `ipi-assistant`, `verify_jwt=false`: identitas API publik diperiksa dalam body. Endpoint chat memang publik dan hanya menerima teks terbatas. Jangan menonaktifkan JWT fungsi admin/pembayaran.
3. Deploy ulang `ipi-shop-admin` dengan `index.ts`, `handler.mjs`, `ai-admin.mjs` dan JWT tetap aktif. Semua tindakan `ai_*` memerlukan sesi admin server yang sah.
4. Publikasikan frontend dan asset baru. Koneksi DeepSeek tidak aktif secara bawaan; isi key dan aktifkan dari admin.

`assistant-vault-fixture.sql` hanya mock antarmuka Vault untuk PostgreSQL CI terisolasi; tidak dipakai di produksi dan tidak membuktikan enkripsi provider. Tes tidak memakai key nyata atau membuat sesi admin produksi. Jalankan `node --test tests/*.test.mjs` serta workflow PostgreSQL. Pengujian model memakai respons tiruan sampai pemilik mengisi key DeepSeek.
