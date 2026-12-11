// Retired test mode: clear its browser flag; normal admin login is unchanged.
try { localStorage.removeItem('ipi_test_mode_v1'); } catch {}
// Public routing credentials only. The Telegram bot token stays in Supabase Vault.
window.IPI_PAYMENT = {"endpoint":"https://tcvxskpcyrxwqsadorgo.supabase.co/functions/v1/ipi-payment","anonKey":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRjdnhza3BjeXJ4d3FzYWRvcmdvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3MjgzNzIsImV4cCI6MjExMTMwNDM3Mn0.fJeA_9R-TmLv75n58J0aSN4M1YSzbcDlTHtl8jL7gcY"};
