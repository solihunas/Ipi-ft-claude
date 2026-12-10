# Telegram order approval

New order receipts carry three inline actions: Konfirmasi saja, Konfirmasi & kirim email, and Tolak bukti. Each first tap only creates a private five-minute confirmation with the current order version and authoritative amount. The final tap confirms the admin has checked the incoming funds. If the amount differs, use the website to enter the actual amount instead. No funds are transferred by these actions.

`/pesanan` (or `/orders`) lists the latest five pending orders and approved orders awaiting delivery, including orders created before this feature. `/start` and `/help` explain the workflow. Completed/rejected orders lose their action buttons; website access remains. A paid undelivered order can request an explicit email retry with its own final confirmation.

Deploy `supabase/telegram-admin.sql` after the existing shop/email migrations. Deploy all files under `supabase/functions/ipi-telegram` with JWT verification disabled: Telegram does not send Supabase JWTs, so the handler authenticates the 64-character webhook secret instead. Register the fixed HTTPS webhook using the Vault secret as Telegram's `secret_token`, allowed updates `message` and `callback_query`, and `drop_pending_updates:false`. First inspect `getWebhookInfo`; do not overwrite an unrelated integration without review.

The handler requires the exact configured private admin chat AND matching Telegram user ID. Group chats, other users, missing/incorrect webhook secrets, foreign bot messages and forwarded buttons from unauthorized chats cannot approve payments. Private RPCs independently validate that actor binding; they remain service-role-only with RLS on all new tables. No browser/admin session is minted. Bot and webhook tokens stay server-side in Vault, never in frontend or callback payloads.

Update IDs have exclusive leases and deduplication. Action intents lock the current order and validate version/expiry before atomic approval/rejection. A duplicate email intent resumes the existing mail job through the established immutable-payload/idempotency flow. Failed email configuration leaves payment pending; a provider failure after approval keeps payment paid and permits explicit safe retry. Telegram messages distinguish Resend acceptance from inbox delivery. All final actions have an order audit record and are immediately visible in the website admin.

`ipi-telegram/email-admin.mjs` and catalog.json are deployment copies of the shop-admin delivery helper and canonical checkout catalog; tests enforce equality. Keep them in sync when updating mail behavior/prices.

CI applies telegram-fixture.sql only to its isolated Postgres database; it contains fake bot credentials. Never apply that fixture to production. The production migration creates only the independent webhook secret, not a new bot token or admin identity.
