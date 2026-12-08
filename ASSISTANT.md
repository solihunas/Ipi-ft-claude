# Asisten produk IPI Digital

Jendela bantuan teks terdapat di beranda, detail produk, pembayaran, dan halaman bukti tersimpan. Tombol Tanya AI berada di atas tombol Telegram; halaman admin tidak memasang chat publik.

## Mengatur dari admin

1. Masuk ke `https://ipi-digital.com/admin.html` menggunakan kode Telegram. Pilih **Pengetahuan & Doktrin AI**.
2. **Tambah pengetahuan**: isi pertanyaan/judul, variasi kata kunci dipisahkan titik koma, jawaban resmi, dan jenis FAQ atau Panduan. Centang **Terbitkan** lalu simpan. Draf serta arsip tidak dipakai untuk menjawab. Maksimum 100 entri termasuk arsip; arsip dapat dipulihkan dan diedit.
3. **Doktrin jawaban**: atur bahasa, gaya membantu, dan arahan bisnis. Simpan. Ini tidak mengganti batas keamanan, akses data, harga katalog, atau izin tindakan.
4. **Koneksi DeepSeek**: masukkan API key pada kolom password lalu simpan. Key disimpan terenkripsi di Supabase Vault dengan nama `ipi_shop_deepseek_key`. Nilai tidak dibaca kembali oleh panel/browser dan tidak disimpan di penyimpanan browser.
5. Centang **Aktifkan jawaban DeepSeek**, tetapkan batas panggilan dan simpan. Coba pertanyaan seperti “Apakah VPS bisa membantu menjalankan MT5?”. Saat AI aktif, pesan biasa (termasuk FAQ dan harga) dijawab secara percakapan dengan data katalog sebagai sumber fakta.
6. Tinjau **Pertanyaan yang belum terjawab**. “Jadikan draf” hanya mengisi formulir; tulis dan periksa jawaban sebelum menyimpan serta menerbitkan. Isi percakapan tidak otomatis menjadi doktrin.

Tanpa key atau ketika DeepSeek dijeda/batas panggilan tercapai, chat menjawab dari FAQ/panduan resmi yang relevan dan menampilkan label sumber. Ini bukan jawaban DeepSeek. Key tersimpan tidak menjamin key valid atau saldo tersedia; pengetesan model langsung baru bisa dilakukan setelah key diisi.

Harga berasal dari `supabase/functions/ipi-payment/catalog.json`; salinan pada fungsi asisten harus identik (diperiksa tes). Pertanyaan harga mengenali “harga” dan “harganya”, mengutamakan produk yang disebut pada pesan saat ini, lalu konteks dua putaran sebelumnya. Jika EA MT5 disebut tanpa varian, tampilkan dua pilihan EA. Biaya di luar katalog (misalnya VPS) tidak ditebak. Harga akhir dan kode unik mengikuti checkout. FAQ tidak boleh dipakai sebagai pengelola harga atau pemberi diskon baru.

## Alur dan batas

Browser mengirim hanya teks, UUID percakapan, UUID permintaan, dan identitas API publik ke `ipi-assistant`. Tidak menerima riwayat/peran/system prompt/model/alat dari browser. Riwayat empat putaran terakhir diambil dari server dengan hash percakapan dan IP yang sama, dalam jendela 30 menit. Chat baru membuat percakapan baru. Tidak ada penyimpanan chat di browser.

Saat DeepSeek aktif dan key tersedia, setiap pesan normal yang lolos validasi dikirim ke model bersama doktrin, katalog harga, rujukan terbit, dan konteks empat putaran. Pencarian kata kunci hanya membantu mengurutkan rujukan; tidak memblokir pertanyaan tanpa kata kunci. Data pengetahuan yang dikirim dibatasi 10.000 karakter dan keseluruhan pesan model maksimal 24.000 karakter. Tidak memakai embedding untuk koleksi kecil ini. Model boleh menjelaskan edukasi trading umum (demo, risiko, disiplin, jurnal, EA/VPS), sambil membedakan pengetahuan umum dan fakta bisnis. Fakta bisnis yang belum tersedia harus diakui dan diarahkan kepada admin; bukan alasan untuk membuang seluruh jawaban yang berguna.

DeepSeek Flash tetap memakai thinking nonaktif dengan maksimum 600 token keluaran dan jawaban teks biasa. Tidak ada gerbang JSON in_scope/needs_admin yang mengganti jawabannya secara otomatis. Permintaan membocorkan rahasia/instruksi internal tetap ditolak; tidak ada tool calling, browsing, gambar, unggahan, eksekusi kode, sinyal entry atau tindakan pembayaran. Bila provider gagal, jawaban cadangan ditandai jelas. Saat dijeda, key belum tersedia, atau batas panggilan tercapai, FAQ/panduan/katalog menjadi cadangan tanpa model.

Batas awal: 5 permintaan per menit/IP; 20 per hari/percakapan; 100 per hari/IP; satu permintaan berjalan/IP dalam 45 detik. Batas umum 2.000 permintaan/hari. Identitas browser yang diganti tidak melewati batas IP dan batas global. Semua permintaan valid dicatat, termasuk FAQ. Batas panggilan model global dicadangkan secara atomik sebelum pemanggilan: awal 100/hari dan 1.000/bulan, dapat diubah admin sampai maksimum 1.000/hari dan 10.000/bulan. Ini batas jumlah percobaan, bukan hard limit dalam dolar. Percobaan gagal/timeout tetap menghabiskan kuota secara konservatif dan tidak otomatis diulang. Cek saldo dan pemakaian di DeepSeek; sesuaikan kuota dengan anggaran. CORS dan key publik bukan rahasia atau jaminan penolak bot; kuota global adalah perlindungan pengeluaran utama.

Data riwayat berada dalam schema privat `ipi_payment_private`, RLS aktif, tanpa akses anon/authenticated. IP dan UUID percakapan di-hash dengan salt server; IP mentah tidak disimpan. Chat mengingatkan agar tidak mengirim data pribadi; pola umum API key, email, telepon, kode, dan rekening ditolak sebelum penyimpanan. Penyaring pola tidak dapat menjamin deteksi semua data pribadi. Pesan/ jawaban yang disimpan berumur lebih dari 32 hari dibersihkan saat ada permintaan baru, tanpa janji pembersihan terjadwal bila website tidak dikunjungi. Hanya empat putaran terakhir dan rujukan terpilih yang dikirim ke DeepSeek, bukan data pelanggan/pembayaran. Jawaban ditampilkan sebagai teks; tautan tindakan berasal dari UI statis.

Tidak ada jaminan prompt injection atau halusinasi dapat dihilangkan 100%. Model hanya menerima informasi yang memang boleh diketahui publik, tanpa rahasia/izin tindakan; validasi masukan, batas konteks/output, pemeriksaan sesi admin, RLS, dan kuota dijalankan di server. Jawaban penting tetap perlu dikonfirmasi kepada admin. Doktrin tidak boleh memuat rahasia, nomor akun pelanggan, atau isi produk berbayar.

## Penerapan

1. Terapkan `supabase/assistant-schema.sql` pada proyek website yang sama; pastikan Vault tersedia. Ini menambah data AI tanpa mengubah ledger penjualan atau sesi admin.
2. Setelah skema awal, terapkan `supabase/assistant-cs-update.sql` untuk konteks empat putaran dan RPC riwayat admin. Deploy `supabase/functions/ipi-assistant/{index.ts,handler.mjs,transport.mjs,catalog.json}` sebagai `ipi-assistant`, `verify_jwt=false`: identitas API publik diperiksa dalam body. Endpoint chat memang publik dan hanya menerima teks terbatas. Jangan menonaktifkan JWT fungsi admin/pembayaran.
3. Deploy ulang `ipi-shop-admin` dengan `index.ts`, `handler.mjs`, `ai-admin.mjs`, `provider-check.mjs` dan JWT tetap aktif. Semua tindakan `ai_*` memerlukan sesi admin server yang sah.
4. Publikasikan frontend dan asset baru. Koneksi DeepSeek tidak aktif secara bawaan; isi key dan aktifkan dari admin.

`assistant-vault-fixture.sql` hanya mock antarmuka Vault untuk PostgreSQL CI terisolasi; tidak dipakai di produksi dan tidak membuktikan enkripsi provider. Tes tidak memakai key nyata atau membuat sesi admin produksi. Jalankan `node --test tests/*.test.mjs` serta workflow PostgreSQL. Pengujian model memakai respons tiruan sampai pemilik mengisi key DeepSeek.

## Status key dan riwayat chat

Hasil penyimpanan key muncul tepat di bawah tombol, dengan status proses/sukses/peringatan/gagal. Status sukses tidak menunggu refresh data panel selesai. Key tersimpan tidak sama dengan AI aktif; toggle jeda tetap dihormati. Setelah menyimpan, server memeriksa autentikasi melalui GET `/models` DeepSeek; tombol **Cek koneksi** dapat mengulang pemeriksaan dengan key yang sudah tersimpan tanpa menampilkan nilainya. Pemeriksaan tidak mengirim percakapan atau meminta generasi model dan bukan jaminan saldo/generasi sukses.

Menu **Riwayat chat AI** menampilkan semua pesan valid yang masih tersimpan dalam 32 hari: waktu WIB, pertanyaan, jawaban, sumber, status, dan kode percakapan pendek. Mendukung pencarian, filter sumber/status, 20 baris per halaman, CSV halaman ini, serta pengisian draf pengetahuan dari pertanyaan. Ini mencakup pesan berhasil, batas bantuan, cadangan dan kegagalan; tidak hanya pertanyaan yang tidak terjawab. Tidak merekonstruksi data yang sudah dihapus/berumur lebih dari 32 hari. Pesan/gambar/rahasia yang ditolak sebelum penyimpanan tidak dicatat. Akses tetap memerlukan sesi admin server yang valid; RPC tidak tersedia bagi anon/authenticated.


## Conversational display and admin rooms
The widget shows a subtle three-dot “Memproses…” state above the composer, with a static alternative for reduced-motion users. Input clears on send and is restored after failures so an identical request can be retried without a second user bubble. Privacy information is collapsed but accessible. AI attribution stays visible without a repeated warning attached to every answer.

The server asks for concise, context-aware sales support: definitions and acknowledgements are brief, one useful follow-up when needed, and risk explanations only when relevant to the specific topic or unrealistic expectations. Product facts remain limited to the published knowledge/catalog and existing server limits still apply.

Admin rooms independently show overview, orders, traffic, knowledge, doctrine, API connection, or history. The desktop sidebar and sticky mobile room selector support direct hashes and browser back/forward. Room changes preserve unsaved forms. Editing knowledge or drafting a visitor question opens the knowledge room. Room navigation has no bearing on server authorization.
