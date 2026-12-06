# IPI Digital

Website statis yang dipublikasikan dari cabang `claude/website-redirect-hack-2v1sht`.

## Laporan pembayaran

`bayar.html` mengirim multipart form ke Supabase Edge Function `ipi-payment`.
Token bot dan chat ID hanya dibaca server dari Supabase Vault, melalui RPC yang
hanya diizinkan untuk `service_role`. Browser memakai anon key publik, bukan
kunci admin. Schema `ipi_payment_private` tidak boleh ditambahkan ke Data API.

- Vault: `ipi_shop_telegram_token`, `ipi_shop_telegram_chat`.
- Fungsi: `supabase/functions/ipi-payment/`.
- Schema: `supabase/payment-schema.sql` (sudah diterapkan).
- Harga server termasuk promo 10% produk 2 dan 3. Saat mengubah katalog,
  promo, rekening, QRIS, atau jaringan crypto, selaraskan katalog/metode server
  dan deploy ulang fungsi sebelum mengubah checkout.
- ID yang sama tidak mengirim bukti kedua. Jika pengiriman timeout, pelanggan
  diarahkan menghubungi admin; jangan otomatis mengirim ulang.
- Batas kiriman: 5 pesanan/IP/15 menit dan 60 pesanan global/jam. IP hanya
  disimpan sebagai hash; isi formulir dan gambar tidak disimpan di tabel ini.
- Gambar asli dikirim sebagai dokumen Telegram bersama seluruh ringkasan.
- Catatan maksimal 180 karakter agar laporan utuh dalam satu caption.

## Rotasi token yang pernah terbuka

Token lama pernah ada di kode dan riwayat Git. Pemilik harus mencabutnya di
BotFather (`/revoke`), mendapatkan token pengganti, lalu mengedit **nilai secret
Vault yang sudah ada** bernama `ipi_shop_telegram_token` pada proyek IPI Signal.
Jangan masukkan token baru ke Git atau frontend. Fungsi membaca nilai terbaru
setiap kali dipanggil, sehingga tidak perlu deploy ulang untuk rotasi token.

## Verifikasi

```sh
node --test tests/payment.test.mjs
```

Simulasi AI Battle tidak termasuk website yang dipublikasikan.
