# UniiHub (uniihub-platform)

A multi-sector platform connecting users with verified providers.
The first module is **Property** (users and brokers). Events and Supply will be added later.

## Stack

- **API:** Node.js, Express, MongoDB (Mongoose), JWT, bcrypt
- **Web:** React (Vite), React Router
- **Monorepo:** npm workspaces, JavaScript only (ESM)

## Structure

```
apps/
  api/src/
    app.js, server.js, routes.js    Express app, startup, /api/v1 router
    config/                         env + database
    middleware/                     auth, roles, validation, errors
    utils/                          ApiError, asyncHandler
    core/                           shared services used by all modules
      auth/ users/                  (built)
      verification/ leads/ payments/ files/ notifications/   (later – README only)
    modules/property/               routes, controller, service, model, validation
    scripts/seedAdmin.js            creates the first admin
  web/src/
    app/                            App, routes, auth context, ProtectedRoute
    layouts/                        public + dashboard layouts
    pages/                          public, auth, user, broker, admin
    modules/property/               property pages, components, API calls
    components/                     shared UI
    lib/                            API client, storage, helpers
packages/
  shared/                           constants + validation used by api and web
```

(`apps/mobile` will be added later and will use the same API.)

### Architecture rules

- One backend for the website and the future mobile app. All APIs start with `/api/v1`.
- Business rules live in backend **services** (e.g. `property.service.js`).
- Modules use `core/*` but never import another module's internal files.
  Each module exposes only its `index.js`.
- A user can have several roles: `user`, `broker`, `admin`.
- Public registration allows only `user` or `broker`. Admins are created with `npm run seed:admin`.

## Getting started

### Requirements

- Node.js 20+
- MongoDB running locally (`mongodb://127.0.0.1:27017`) or a MongoDB Atlas URI

### 1. Install

```bash
npm install
```

### 2. Configure

Copy `.env.example` to `apps/api/.env` and set your values (at least `MONGODB_URI` and `JWT_SECRET`).

```bash
# Windows PowerShell
Copy-Item .env.example apps/api/.env
# macOS / Linux
cp .env.example apps/api/.env
```

The web app works without its own `.env` (it uses the Vite proxy to `http://localhost:5000`).

### 3. Create the first admin (optional)

```bash
npm run seed:admin
```

Uses `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` from `apps/api/.env`.

### 4. Run

```bash
npm run dev          # API (http://localhost:5000) + web (http://localhost:5173)
npm run dev:api      # API only
npm run dev:web      # web only
npm run build        # production build of the web app
```

Health check: http://localhost:5000/api/v1/health

## API (v1)

| Method | Path | Access |
|---|---|---|
| GET | `/api/v1/health` | public |
| POST | `/api/v1/auth/register` | public (`role`: `user` or `broker`) |
| POST | `/api/v1/auth/login` | public |
| GET | `/api/v1/auth/me` | logged in |
| GET | `/api/v1/users` | admin |
| GET | `/api/v1/properties` | public – approved only (`?city=&type=&listingType=&page=`) |
| GET | `/api/v1/properties/:id` | public if approved; owner/admin otherwise |
| POST | `/api/v1/properties` | broker |
| GET | `/api/v1/properties/mine` | broker |
| PATCH | `/api/v1/properties/:id` | owning broker or admin |
| GET | `/api/v1/properties/admin/pending` | admin |
| PATCH | `/api/v1/properties/:id/status` | admin (`approved` / `rejected`) |

Responses: `{ "success": true, "data": ... }` or `{ "success": false, "message": "...", "details": {...} }`.

### Property rules

- New listings start as `pending` and are public only after an admin approves them.
- Brokers can edit only their own listings. A broker's edit sends the listing back to `pending`.

## Web routes

| Path | Access |
|---|---|
| `/`, `/properties`, `/properties/:id` | public |
| `/login`, `/register` | public |
| `/dashboard/user` | user |
| `/dashboard/broker`, `/dashboard/broker/properties/new`, `/dashboard/broker/properties/:id/edit` | broker |
| `/dashboard/admin` | admin |

## Files and storage (later)

- Property images → **Cloudinary** (public).
- ID and ownership documents → **private storage** only, served via short-lived signed URLs.
  See `apps/api/src/core/files/README.md`.

## Planned (not built yet)

Plot map, CRM (leads), payments, notifications, verification, Events and Supply modules,
mobile app. Placeholder folders contain a short README.
