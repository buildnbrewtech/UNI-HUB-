# core/files (later)

One place for all file handling.

- **Public images** (property photos): Cloudinary. Store only the returned
  URL / public id on the model.
- **Private documents** (ID proof, ownership documents): private storage
  (e.g. a private S3-compatible bucket). Never return a permanent public
  URL; serve via short-lived signed URLs after permission checks.

Credentials come from environment variables (see `.env.example`).
