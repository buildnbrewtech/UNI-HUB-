# UniiHub: Final Specification (Property Module)

## Instructions
- Follow AGENTS.md. This file replaces earlier instructions.
- Reuse existing code; do not rebuild.
- React (Vite), Express, MongoDB, JavaScript. One backend, /api/v1.
- Show a plan and wait for approval. Then build in the order below,
  testing and committing each phase. Never commit .env.

## 1. Accounts
- Roles: user, owner, broker, admin (no public admin sign-up)
- One-time mobile OTP at registration
- Password login, forgot password by OTP
- Secure httpOnly cookies with CSRF protection
- Preference questions by role, editable profile

## 2. User
- Search, filters, matches, buy and rent
- Details, photos, brochure, shortlist, compare
- Free enquiry, site visit request, paid unlock
- New match alerts, report a fake listing

## 3. Owner and Broker
- Add and edit properties
- Draft, pending, live, on hold, sold, rented, rejected, expired
- Rent, deposit, furnishing, available date
- Enquiry management, shareable links

## 4. Admin
- Mobile, identity, document and site visit checks
- Approve or reject; re-approve after important edits
- Block accounts, handle duplicates and reports
- Reconfirm listings every 15 days, else expire
- Manage plans, payments, refunds, reports, activity logs
- Identity and ownership documents in private storage

## 5. Plans (owners and brokers, shared config)
- Free: 5 active listings, enquiry list, standard placement
- Premium: 999 INR for 30 days, 25 listings, "Sponsored" priority,
  CRM, analytics, 1 layout (max 100 plots) once per account
- Active = pending, live or on hold

## 6. Razorpay (test mode)
- Contact unlock 199 INR and Premium
- Server sets amounts; verify signature and webhook
- Grant access once, only after captured payment
- Payment history, receipts, refunds

## 7. Contact and Map Protection
| Item     | Before payment         | After payment          |
|----------|------------------------|------------------------|
| Location | Area only              | Exact location         |
| Map      | Plain layout, if any   | Satellite with plots   |
| Contacts | Hidden                 | Visible to both        |
- Enforce on server, including share links
- Never send coordinates before payment
- Consent from both sides:
  - Seller consents once when submitting a listing or layout to share
    contacts with paid users (record date and terms version).
  - Buyer consents at payment.
  - Contacts appear automatically after captured payment; no per-request approval.
  - If seller withdraws consent, hide the listing and block new unlocks.
  - Do not allow unlocks for sold, rented or hidden listings.
- Block contact details in text; admin reviews uploads
- Unlock is per property, or once per whole layout project
- Sellers and admin always see their own maps

## 8. Plot Map
- Admin draws plots from the seller's layout request
- Number, size, facing, price, status, filters
- Timed hold (24 hours default, configurable; buyer can request a hold,
  only seller or admin can place or release a hold), enquiry, brochure,
  share link

## 9. CRM
- Leads, stages, notes, reminders, visit calendar
- Call and WhatsApp only after unlock

## Build Order
Accounts > Property and Admin > Plans > Razorpay and Protection >
Plot Map > CRM

## Later (do not build)
Mobile app, team access, events, suppliers

## Finish
Report each feature as done, partial or missing, with test results
and run steps.
