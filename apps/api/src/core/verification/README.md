# core/verification (later)

Provider verification (KYC) shared by all modules – e.g. broker identity checks.

Planned:
- Verification requests with status `pending | approved | rejected`
- Admin review queue
- ID and ownership documents are stored in **private storage** only
  (never public Cloudinary URLs). Access through short-lived signed URLs
  via `core/files`.
