# Product email delivery

Admin → Pengiriman Produk uses the fixed sender `IPI Digital <orders@ipi-digital.com>`. Verify this domain in Resend, save a Resend sending API key in the password field, send a test to an address you own, fill each product's subject/body and enable that template, then enable delivery globally. Nothing sends on key/template save. Empty templates start disabled. Keys live in Supabase Vault and cannot be read back through admin. Product email content stays in private mail tables and is never included in the public assistant context.

New checkout forms request a valid email in both languages. The payment backend still accepts older WhatsApp-based submissions for compatibility; automatic email refuses those orders, while manual approval continues to work.

The order dialog provides `Konfirmasi saja` (existing manual approval) and `Konfirmasi & kirim email`. Preparation validates configuration, template and recipient, then snapshots a plain-text payload and approves payment in the same transaction. If preparation fails, payment stays pending. If Resend fails after approval, payment remains approved and email remains undelivered. A paid undelivered order can send/retry the same snapshot from the dialog.

One persistent job per order, an expiring exclusive lease, and Resend's stable `Idempotency-Key: ipi-order/<job UUID>` prevent ordinary duplicate clicks and safe retries. Never change a job's payload after the first send. If the provider result is ambiguous or a send crashed, retry is blocked after 23 hours, before Resend's 24-hour idempotency retention expires; inspect Resend and resolve manually. Explicit provider rejections may be retried later. A crash after provider success but before DB completion recovers using the same provider key within the safe window. This is not an exactly-once guarantee outside the provider's idempotency window.

`Diterima Resend` means the provider accepted the request, not that the message reached the inbox or was read. It sets the order's delivery timestamp, records a provider ID and appends an audit event. Webhook delivery/bounce tracking and file attachments are not included in this version. Refunds do not automatically recall an email or revoke delivered product links. No background sender runs: sending starts only from the explicit authenticated admin action. Plain text may contain product links; secure expiring download links can be added later.

Deploy `supabase/email-delivery.sql` after existing shop/assistant migrations. Upload all files in `supabase/functions/ipi-shop-admin` (including email-admin.mjs and catalog.json) with JWT verification enabled. The existing session check remains mandatory for every `mail_*` action. Publish static admin, checkout and cache-busted assets after the API and schema are ready.

Validation: Node tests cover input boundaries, auth, credentials, provider error classification, frozen server payload use, manual approval separation and existing regressions. PostgreSQL CI validates private role permissions/RLS, atomic approval, snapshots, leases, retries and the ambiguous-result cutoff. A real sender test requires the owner to enter their key through the admin UI. No real email is sent during CI.


## Save and test feedback
The top and bottom “Simpan semua perubahan” buttons atomically save settings, edited product drafts, and an optional replacement key with version checks before any writes. The email test saves these changes first; it does not require order sending to be enabled. Specific provider errors map to safe local descriptions/codes without echoing raw provider content or credentials. The most recent test result is retained privately in mail_settings.last_test. Apply email-settings-fix.sql after email-delivery.sql.
