# Udhaar System (Credit Shop Management App) Veraion 2

Production-ready MVP for web + Android APK + iOS using **Expo React Native** (frontend), **Node.js + Express** (backend), and **SQLite** (local + server sync target).

## 1) Architecture

- **Frontend**: `apps/mobile` (Expo RN, works on Android/iOS/Web).
- **Backend**: `apps/server` (Express + SQLite, JWT auth, sync endpoints).
- **Offline-first**:
  - Primary writes happen in local SQLite on device.
  - Rows are marked `sync_status='pending'`.
  - Manual sync pushes pending data and pulls remote updates.
  - Conflict resolution: last write wins by `updated_at`.

## 2) Features implemented

- Signup/Login (username/password, bcrypt hash, JWT).
- Customer CRUD/search with strict schema fields.
- Product CRUD/search + CSV import.
- Credit flow with camera barcode scanner + 2-second duplicate scan guard.
- Unknown barcode handling with quick product-add and auto-add to current batch.
- Payment flow.
- Balance computed from DB (`credit - payment`) only.
- Customer profile with transaction history and WhatsApp message deep link.
- Dashboard summary metrics + top debtor.
- Settings: language/theme/currency + manual sync.
- Error handling with alerts/toasts for invalid/duplicate/db/sync issues.

## 3) Database schema

### Local SQLite (mobile) + server SQLite tables

- `customers`: id, name, mobile(unique), photo, unique_id(unique), index_number(auto), created_at, updated_at, sync_status
- `products`: id, name, barcode(unique), price, created_at, updated_at, sync_status
- `transactions`: id, customer_id(FK), type(credit/payment), total_amount, created_at, updated_at, sync_status
- `transaction_items`: id, transaction_id(FK), product_id, quantity, price

## 4) API routes (backend)

- `POST /auth/signup`
- `POST /auth/login`
- `POST /sync/push` (auth required)
- `GET /sync/pull?since=<ISO>` (auth required)
- `GET /dashboard` (auth required)
- `GET /health`

## 5) Setup instructions

### Prerequisites

- Node.js 20+
- npm 10+
- Expo CLI (optional): `npm i -g expo`

### Install dependencies

```bash
npm install
npm --prefix apps/server install
npm --prefix apps/mobile install
```

### Run backend

```bash
npm run dev:server
```

Backend starts on `http://localhost:4000`.

### Run app (mobile + web)

```bash
npm run dev:mobile
```

Then:
- press `a` for Android emulator/device
- press `i` for iOS simulator (macOS)
- press `w` for Web

## 6) Build commands

### Web build

```bash
npm run build:mobile:web
```

### Android APK

Use EAS build:

```bash
npm i -g eas-cli
eas login
eas build:configure
eas build -p android --profile preview
```

Download generated APK from EAS artifacts.

### iOS app

```bash
eas build -p ios --profile production
```

Then submit to TestFlight/App Store via EAS submit.

## 7) VPS deployment (backend)

### On VPS

```bash
git clone <your-repo-url>
cd <repo>
npm --prefix apps/server install
```

Create `apps/server/.env`:

```env
PORT=4000
JWT_SECRET=replace-with-strong-secret
DB_PATH=./data.sqlite
```

Run with PM2:

```bash
npm i -g pm2
pm2 start apps/server/src/index.js --name udhaar-server
pm2 save
pm2 startup
```

Use Nginx reverse proxy + HTTPS (Let's Encrypt):
- proxy `https://api.yourdomain.com` -> `http://127.0.0.1:4000`

Update `BASE_URL` in `apps/mobile/src/services/api.js` to your HTTPS API domain.

## 8) Notes for production hardening

- Move auth + sync audit logs into dedicated tables.
- Enable automated background sync task on app resume/network reconnect.
- Add stronger form-driven create/edit UI and dedicated camera permission UX.
- Add pagination controls to all large list screens.


## 9) Upgrade notes (v2)

- Quantity controls in credit batch (`+` / `-`) with duplicate scan merging.
- Backup/restore from JSON in Settings.
- Scanner UX improvements: overlay box + vibration + last scanned item indicator.
- Payment notes and credit notes, persisted in transactions.
- Payment status labels (`Partially Paid` / `Fully Settled`) shown in profile and payment confirmation.
- Dashboard metrics extended with today credit/payments and overdue customers.
- Sync reliability improved with conflict logging (`conflict_log`) while retaining last-write-wins.
- Login rate limiting and stricter payload validation in backend.
- Pagination added for customers, products, and transaction history lists.
- Quick mode option to continue next-customer scan flow after batch completion.
