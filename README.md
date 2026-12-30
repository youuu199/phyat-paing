<p align="center">
  <img src="client/public/logo-full.png" alt="Phyat Paing Logo" width="180" />
</p>

# 🧾 Phyat Paing (ဖြတ်ပိုင်း) — AI-Powered Bill Organizer

## 📖 Description

Phyat Paing (ဖြတ်ပိုင်း) is a full-stack MERN web app for managing utility bills and receipts. Upload a photo of any bill — electricity, water, internet, phone, or shopping receipt — and the app reads it directly with a **multimodal Vision AI fallback chain** (Google Gemini → Groq Vision → OpenRouter Free Vision), extracts structured fields including **`dueDate`**, converts currencies in real-time, and lets you organize everything into **nested folders** with a filterable dashboard, interactive calendar, and spending analytics.

**Built for Myanmar** — handles YESB electricity bills, YCDC water bills, MPT/Ooredoo phone bills, and retail receipts in both **Myanmar (Burmese)** and **English**, including Myanmar numerals (`၀–၉`) and due-date keywords (`နောက်ဆုံးပေးဆောင်ရန်ရက်စွဲ`, `နောက်ဆုံးရက်`). Bills in any currency (USD, EUR, GBP, JPY, THB) are auto-detected and converted to MMK for storage, then displayed in your preferred currency using live exchange rates.

## ❓ The Problem

Managing household bills in Myanmar is tedious and error-prone:

- **Paper bills pile up** — electricity, water, internet, and phone bills stack up with no central place to track them
- **Manual data entry** — typing bill amounts and due dates into spreadsheets is slow and mistakes are common
- **Myanmar language barrier** — most bill management apps only support English; Myanmar utility bills are in Burmese script
- **No spending visibility** — without tracking, it's hard to know where your money goes month-to-month
- **Missed payments** — forgetting due dates leads to late fees and service interruptions

## ✅ The Solution

Phyat Paing eliminates manual bill management with an automated single-step Vision AI pipeline:

1. **📸 Snap & Upload** — drag & drop or upload bill images (JPEG, PNG, WebP, GIF, BMP, TIFF up to 10 MB)
2. **🤖 Vision AI Extraction** — reads the image directly using free-tier multimodal models with automatic fallback (**Gemini → Groq → OpenRouter**), extracting `title`, `amount`, `category`, `currency`, `dueDate`, and `rawText`
3. **🛡️ Pre-Upload Validation** — rejects non-bills or unreadable amounts with HTTP `422` *before* consuming Cloudinary storage
4. **🗂️ Nested Folder Organization** — organize bills into color-coded folders and nested subfolders (up to depth 5)
5. **📊 Dashboard, Calendar & Analytics** — filter, track overdue bills, browse months/years easily, view charts, and set budget alerts
6. **📤 Export** — download formula-safe CSV spreadsheets for record-keeping

## 🚀 Live Demo

| Service | URL |
|---------|-----|
| **Frontend** | https://phyat-paing.vercel.app/ |
| **Backend** | https://bill-organizer-api.onrender.com/ |

## 📚 Documentation

- **[User Guide (English)](USER_GUIDE.md)** — Step-by-step walkthrough for end users, plans/quotas, support requests, and the Admin Portal
- **[Developer Study Guide (Burmese / Myanmar)](learn/README.md)** — 11-chapter code-grounded learning guide covering architecture, backend, DB, security, Vision AI, frontend, RBAC, and testing

## 📸 Screenshots

| Page | Preview |
|------|---------|
| **Login** | ![Login](slides/screenshots/01-login.png) |
| **Dashboard** | ![Dashboard](slides/screenshots/02-dashboard.png) |
| **Bills** | ![Bills](slides/screenshots/03-bills.png) |
| **Upload** | ![Upload](slides/screenshots/04-upload.png) |
| **Analytics** | ![Analytics](slides/screenshots/05-analytics.png) |
| **Calendar** | ![Calendar](slides/screenshots/06-calendar.png) |
| **Settings** | ![Settings](slides/screenshots/07-settings.png) |
| **Profile** | ![Profile](slides/screenshots/08-profile.png) |

> Presentation slides available at `slides/presentation.md` (Marp format)

## How It Works

```text
📸 Upload bill image
  → 🤖 Vision AI Extract (Gemini → Groq → OpenRouter fallback)
       • title, amount, category, currency, dueDate, rawText
       • Converts Myanmar numerals (၀–၉) & DD-MM-YYYY → ISO YYYY-MM-DD
  → 🛡️ Validate (HTTP 422 if unreadable or missing total — before uploading)
  → 💱 Convert foreign currency to MMK (live rates from open.er-api.com)
  → ☁️ Upload validated image to Cloudinary
  → 🗄️ Save to MongoDB (with optional folderId; cleans up Cloudinary on DB error)
  → 📊 React Dashboard, Folder Tree, Calendar, Analytics & CSV Export
```

## Features

### Core
- 🔐 **User auth** — Register / login with JWT, httpOnly cookies, and strict per-user data isolation
- 📤 **Upload bills** — Multi-file drag & drop (JPEG, PNG, WebP, GIF, BMP, TIFF; 10 MB max), background uploads that continue when navigating away, optional target folder picker
- 🤖 **Vision AI extraction** — Single-step extraction for English & Myanmar bills via **Gemini → Groq → OpenRouter** fallback (including Myanmar numerals and automatic `dueDate` detection)
- ⚠️ **Overdue detection** — Timezone-safe overdue calculation, red overdue badges & alerts, and clean `"No due date"` indicators when absent
- 💱 **Real-time currency** — Auto-detects bill currency (`MMK`, `USD`, `EUR`, `GBP`, `JPY`, `THB`), stores in MMK, displays in your selected currency with live rates
- 🗂️ **Nested Folders** — 2-column **Folder Tree Sidebar + Bills Table** on `/bills` with:
  - Folders & nested subfolders up to depth 5 with custom color labels
  - `All Bills` and `Unfiled (N)` views + clickable folder tags inside bill rows
  - Inline expand/collapse tree, hover quick actions (New Subfolder, Edit, Delete), bulk-add existing bills modal, and direct upload into a folder (`/upload?folderId=...`)
  - Safe cascade delete (deleting a folder moves contained bills to `Unfiled` — never deletes bills)
- 📊 **Dashboard** — Metrics overview, category tabs, budget alerts, upcoming & overdue highlights
- 🔍 **Search & filter** — Search by title, filter by category, and browse month-by-month with prev/next arrows & dropdown
- ✏️ **Edit & delete** — Update title, amount, category, due date, folder assignment, recurring settings, or replace bill image; delete removes from both MongoDB and Cloudinary
- 🌙 **Dark / Light / System theme** — Theme-aware semantic colors, crisp contrast across cards/toasts/icons, toned-down login branding, thin 6px custom scrollbars, and conditional `Paid` progress colors (neutral at `0/N`, amber when partial, green when all paid)
- 📱 **Responsive** — Mobile-first bottom nav, collapsible mobile folder tree, compact icon sidebar with tooltips on tablet (`640px–1024px`), and full 2-column layout on desktop

### Spending Analytics
- 📊 **Category breakdown** — Donut chart and progress bars by category (Recharts)
- 📈 **Monthly trend chart** — Spending trends over time
- 💰 **Budget alerts** — Monthly limit + per-category limits with danger (over) and warning (80%+) banners on Dashboard
- 📋 **Period filters** — Week / Month / Quarter / Year with period-over-period comparison and dynamic insights

### Calendar
- 📅 **Interactive calendar** — Bills displayed on due dates with overdue styling
- 🗓️ **Month & Year Picker popover** — Jump across months (`Jan`–`Dec` grid with bill-count/overdue badges) and years easily
- 📋 **Day details & upcoming** — Click any date to inspect bills, toggle paid status, and view next-30-days upcoming bills

### Profile & Settings
- 👤 **Profile** — Display name, avatar upload (Cloudinary), account statistics
- 🔑 **Change password** — Enforces minimum 8 characters with at least one number
- 💱 **Currency selector** — 6 supported currencies (`MMK`, `USD`, `EUR`, `GBP`, `JPY`, `THB`)
- 🎨 **Theme** — Light / Dark / System (applies instantly, persisted to backend)
- 💰 **Budget alerts** — Toggle on/off, monthly limit, per-category limits
- 📄 **CSV export** — Download spreadsheet with formula-injection protection

### Background Uploads
- ⚡ **Fire-and-forget** — Uploads continue while navigating across pages
- 📊 **Progress indicator** — Floating bottom-right status widget with dismiss actions
- 🔔 **Toast notifications** — Theme-aware success/error alerts with independent auto-dismiss timers

### Security (Red-Team Hardened)
- 🔒 **JWT + httpOnly cookies** — Rejects unsigned (`alg:none`), forged, wrong-secret, expired, and malformed tokens
- 🛡️ **NoSQL injection & type-confusion protection** — Strict string/type validation on auth, query filters, and settings payloads
- 🚫 **Upload hardening** — Blocks SVG XSS, HTML, JS, and oversized files; maps Multer errors to `400` / `413`
- 🔐 **Atomic brute-force lockout** — Locks account with HTTP `423` after 5 failed login attempts (15 minutes)
- 👤 **Strict IDOR isolation** — Ownership enforced across bills, folders, bill-to-folder assignments, and Cloudinary deletes
- 🧹 **Mass-assignment & CSV safety** — Explicit field allowlists on register/update/settings; formula-injection neutralization (`'` prefix on `=`, `+`, `-`, `@`, `\t`, `\r`) in CSV exports
- 🧱 **Input & pagination safety** — `ObjectId` validation (`400`), clamped pagination bounds, Helmet headers, auth/upload rate limiting, and strict CORS in production

### Reliability
- 🔄 **Multi-provider Vision AI fallback** — Automatically skips unconfigured providers and falls back on rate limits/errors (`Gemini → Groq → OpenRouter`)
- ☁️ **Cloudinary error normalization & smart retry** — Retries transient failures and skips non-`429` `4xx` errors
- ⏱️ **Request timeout & rollback** — 120s timeout plus automatic Cloudinary cleanup if MongoDB write fails
- 🛑 **Graceful shutdown** — Cleanly closes DB connections and HTTP server on `SIGTERM`/`SIGINT`
- 🚫 **Production safety** — Fails fast if MongoDB is unreachable in production (no silent in-memory fallback)

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19 + TypeScript + Vite 8 + Tailwind CSS v4 |
| **Backend** | Node.js + Express 5 |
| **Database** | MongoDB Atlas + Mongoose 9 |
| **Image Storage** | Cloudinary |
| **Vision AI** | Google Gemini (`@google/genai`), Groq Vision, OpenRouter Free Vision |
| **Auth** | JWT (`jsonwebtoken` + `bcryptjs`) + httpOnly cookies |
| **File Upload** | Multer (memory storage) |
| **Charts** | Recharts |
| **Scheduling** | `node-cron` (recurring bills) |
| **Logging** | Pino (structured JSON in production) |
| **Security** | Helmet, `express-rate-limit`, `cookie-parser`, `validator` |
| **Icons** | Lucide React |
| **Currency** | `open.er-api.com` (live rates, no API key needed) |
| **Testing** | Node.js built-in test runner (`node --test`) + `mongodb-memory-server` |

## Getting Started

### Prerequisites

- Node.js ≥ 20 (**Node.js 24+** recommended for running client TypeScript tests natively via `node --test`)
- MongoDB Atlas cluster (or local MongoDB; auto-falls back to `mongodb-memory-server` in development)
- Cloudinary account (free tier works)
- At least one Vision AI API key: **Google Gemini** (recommended), **Groq**, or **OpenRouter**

### Setup

```bash
# Clone
git clone https://github.com/youuu199/phyat-paing.git
cd phyat-paing

# Install dependencies
cd client && npm install
cd ../server && npm install
cd ..

# Configure environment
cp server/.env.example server/.env
# Edit server/.env with your credentials
```

### Environment Variables (`server/.env`)

```env
MONGODB_URI=mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/bill-organizer?retryWrites=true&w=majority
PORT=5000
NODE_ENV=development
JWT_SECRET=<random-256-bit-secret>

# Vision AI Providers (free tiers, tried in order: Gemini → Groq → OpenRouter)
# Set at least one key; unconfigured providers are skipped automatically.
GEMINI_API_KEY=<your-gemini-api-key>
# GEMINI_MODEL=gemini-2.5-flash  # Optional model override
GROQ_API_KEY=<your-groq-api-key>
# GROQ_MODEL=meta-llama/llama-4-scout-17b-16e-instruct
OPENROUTER_API_KEY=<your-openrouter-api-key>
# OPENROUTER_MODEL=openrouter/free

# Cloudinary (image storage)
CLOUDINARY_CLOUD_NAME=<your-cloud-name>
CLOUDINARY_API_KEY=<your-api-key>
CLOUDINARY_API_SECRET=<your-api-secret>

FRONTEND_URL=http://localhost:5173
LOG_LEVEL=debug
```

### Run

```bash
# Backend (terminal 1)
cd server && npm run dev        # http://localhost:5000

# Frontend (terminal 2)
cd client && npm run dev        # http://localhost:5173
```

The Vite dev server proxies `/api/*` requests to the Express backend automatically.

### Demo Mode (no API keys needed)

```bash
cd server && node src/stub.js   # Mock backend with demo bills
cd client && npm run dev        # http://localhost:5173
```

## Testing

The project includes **62 automated tests** covering API integration, nested folders, currency conversion, Vision AI parsing/fallbacks, admin/RBAC/plans, support inbox, red-team security, and frontend utilities:

```bash
# Backend tests (48 tests across 9 suites — uses in-memory MongoDB)
cd server && npm test

# Frontend utility tests (14 tests across 4 suites — native TypeScript runner)
cd client && npm test

# Frontend typecheck & production build
cd client && npm run build
```

## API Endpoints

### Auth

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/v1/auth/register` | Register new user |
| `POST` | `/api/v1/auth/login` | Login, returns JWT token (also sets httpOnly cookie) |
| `POST` | `/api/v1/auth/logout` | Logout, clears auth cookie |
| `GET` | `/api/v1/auth/me` | Get current user info |
| `PATCH` | `/api/v1/auth/change-password` | Change password (auth required) |

### Bills

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/v1/bills` | Upload bill image (+ optional `folderId`) → Vision AI → validate → MMK convert → Cloudinary → MongoDB |
| `GET` | `/api/v1/bills` | List bills (`?category=`, `?year=`, `?month=`, `?folderId=<id\|unfiled>`, `?limit=`, `?skip=`) |
| `GET` | `/api/v1/bills/months` | Available year-month periods with bill counts |
| `GET` | `/api/v1/bills/stats` | Spending summary grouped by category |
| `GET` | `/api/v1/bills/trends` | Monthly spending totals (`?months=12`) |
| `GET` | `/api/v1/bills/upcoming` | Bills due in the next 7 days |
| `GET` | `/api/v1/bills/export` | Export bills as formula-safe CSV (`?year=`, `?month=`) |
| `PATCH` | `/api/v1/bills/:id` | Update bill (title, amount, category, dueDate, folderId, recurring, optional image replacement) |
| `PATCH` | `/api/v1/bills/:id/payment` | Toggle paid/unpaid status |
| `POST` | `/api/v1/bills/:id/recurring` | Set recurring schedule (`monthly`, `quarterly`, `yearly`) |
| `DELETE` | `/api/v1/bills/:id` | Delete a bill (removes from MongoDB and Cloudinary) |

### Folders

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/folders` | List all user folders (with bill/subfolder counts) and `unfiledCount` |
| `POST` | `/api/v1/folders` | Create a folder or nested subfolder (max depth 5, color label) |
| `PATCH` | `/api/v1/folders/:id` | Rename, recolor, or move folder (blocks circular moves) |
| `DELETE` | `/api/v1/folders/:id` | Delete folder & descendant subfolders (contained bills move safely to `Unfiled`) |
| `POST` | `/api/v1/folders/:id/bills` | Bulk-assign/move existing bills (`{ billIds }`) into a folder |

### Users

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/users/me` | Full profile + settings |
| `PATCH` | `/api/v1/users/profile` | Update display name |
| `PATCH` | `/api/v1/users/avatar` | Upload avatar image |
| `DELETE` | `/api/v1/users/avatar` | Remove avatar |
| `PATCH` | `/api/v1/users/password` | Change password |
| `PATCH` | `/api/v1/users/settings` | Currency, theme, budget alerts |
| `GET` | `/api/v1/users/stats` | Account statistics (bills, paid, spent) |
| `GET` | `/api/v1/users/rates` | Live exchange rates |

### Other

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Health check |
| `POST` | `/api/v1/upload` | Upload image to Cloudinary only (auth required) |

> **Note:** Legacy `/api/auth`, `/api/bills`, `/api/upload`, `/api/users` routes also work for backward compatibility.

## Myanmar Bills Support

| Category | Examples |
|----------|---------|
| ⚡ Electricity | YESB, MESC, Yangon Electricity (လျှပ်စစ်မီတာခ) |
| 💧 Water | YCDC, City Development (ရေခွန်) |
| 🌐 Internet | MPT Fiber, Ooredoo, MyTel |
| 📱 Phone | Telenor, Ooredoo, MPT top-up |
| 🛒 Shopping | CityMart, Junction, Myanmar Plaza |
| 📌 Other | Medical, transport, etc. |

## Currency Conversion

All bills are stored in **MMK (Myanmar Kyat)** as the base currency.

### Pipeline
1. Vision AI extracts amount and detects currency from symbols, company names, and language (e.g., `$145.67` → `USD`)
2. Backend converts to MMK using live rates (`1 USD ≈ 2,103 MMK`)
3. Stored in MongoDB with `amount` (MMK), `originalCurrency`, `originalAmount`
4. Frontend converts MMK to user's selected currency for display

### Supported Currencies
| Currency | Code | Symbol | Example Rate |
|----------|------|--------|-------------|
| Myanmar Kyat | MMK | K | 1 K = 1 MMK |
| US Dollar | USD | $ | 1 $ ≈ 2,103 MMK |
| Euro | EUR | € | 1 € ≈ 2,402 MMK |
| British Pound | GBP | £ | 1 £ ≈ 2,820 MMK |
| Japanese Yen | JPY | ¥ | 1 ¥ ≈ 13 MMK |
| Thai Baht | THB | ฿ | 1 ฿ ≈ 63 MMK |

### Rate Source
Live rates from [open.er-api.com](https://open.er-api.com) (free, no API key required). Rates are cached for 1 hour. Falls back to hardcoded rates if the API is unavailable.

## Burmese Learning Guide (`learn/`)

A structured, code-grounded study guide in **Burmese (Myanmar)** covering the entire architecture, backend, Vision AI pipeline, frontend state, debugging lessons, and interview exercises is available at [`learn/README.md`](learn/README.md) (9 markdown guides).

## Project Structure

```text
phyat-paing/
├── client/                          # React 19 + TypeScript + Vite 8 + Tailwind v4
│   ├── public/
│   │   ├── image-logo.png           # Cropped icon mark (brand & favicon)
│   │   └── logo-full.png            # Full wordmark logo
│   ├── src/
│   │   ├── App.tsx                  # Routes, theme, lazy loading, upload indicator
│   │   ├── index.css                # Tailwind v4 theme tokens & thin custom scrollbars
│   │   ├── types.ts                 # Shared TypeScript interfaces (Bill, Folder, etc.)
│   │   ├── hooks/
│   │   │   ├── useCurrency.ts       # Live currency conversion hook
│   │   │   ├── useBreakpoint.ts     # Responsive breakpoint helper (mobile/tablet/desktop)
│   │   │   └── useTheme.ts          # Global theme store (localStorage + backend)
│   │   ├── utils/
│   │   │   ├── billStatus.ts        # Timezone-safe overdue & due-date formatting
│   │   │   ├── currency.ts          # Currency formatting & conversion
│   │   │   ├── folders.ts           # Folder tree, breadcrumb & descendant helpers
│   │   │   └── nav.ts               # Navigation config
│   │   ├── components/
│   │   │   ├── AuthContext.tsx      # JWT auth, apiFetch
│   │   │   ├── AuthPage.tsx         # Login/register (slate-indigo theme)
│   │   │   ├── UploadContext.tsx    # Background upload state + folder support + events
│   │   │   ├── Sidebar.tsx          # Navigation (full desktop / compact tablet) + profile
│   │   │   ├── Toast.tsx            # Theme-aware toast notifications
│   │   │   ├── ErrorBoundary.tsx    # React error boundary
│   │   │   └── ui/Skeleton.tsx      # Responsive loading skeletons
│   │   ├── layouts/
│   │   │   └── AppLayout.tsx        # Responsive Sidebar / MobileNav + outlet
│   │   └── pages/
│   │       ├── DashboardPage.tsx    # Overview + metrics + budget alerts
│   │       ├── BillsPage.tsx        # 2-column Folder Tree + Bills Table + modals
│   │       ├── UploadPage.tsx       # Drag & drop + folder picker + recent uploads
│   │       ├── AnalyticsPage.tsx    # Charts + insights + period filters
│   │       ├── CalendarPage.tsx     # Interactive calendar + Month/Year picker popover
│   │       ├── SettingsPage.tsx     # Currency, theme, budget, export
│   │       └── ProfilePage.tsx      # Avatar, name, password, stats
│   ├── tests/                       # Frontend unit tests (14 tests)
│   └── vite.config.ts               # Vite config + /api proxy + code splitting
├── server/                          # Express 5 + Mongoose 9 + Cloudinary + Vision AI
│   ├── src/
│   │   ├── app.js                   # Express app with middleware + routes
│   │   ├── server.js                # Bootstrap: env → MongoDB → Express + shutdown
│   │   ├── models/
│   │   │   ├── Bill.js              # Bill schema (currency, dueDate, folderId, recurring, payment)
│   │   │   ├── Folder.js            # Nested folder schema (parentId, color, user scoping)
│   │   │   └── User.js              # User schema (profile, settings, lockout, budget alerts)
│   │   ├── controllers/
│   │   │   ├── billController.js    # CRUD + Vision AI pipeline + CSV export
│   │   │   ├── folderController.js  # Folder tree CRUD + bulk bill assign + safe delete
│   │   │   ├── authController.js    # Register / login / logout / change-password
│   │   │   └── userController.js    # Profile / settings / avatar / rates
│   │   ├── routes/
│   │   │   ├── billRoutes.js        # /api/v1/bills (rate limited)
│   │   │   ├── folderRoutes.js      # /api/v1/folders (auth required)
│   │   │   ├── authRoutes.js        # /api/v1/auth (rate limited)
│   │   │   ├── userRoutes.js        # /api/v1/users (auth required)
│   │   │   └── upload.js            # /api/v1/upload (Cloudinary only)
│   │   ├── middleware/
│   │   │   ├── upload.js            # Multer memoryStorage + MIME allowlist (blocks SVG)
│   │   │   └── auth.js              # JWT verification (cookie + header)
│   │   └── utils/
│   │       ├── visionService.js     # Gemini → Groq → OpenRouter fallback + dueDate parser
│   │       ├── cloudinaryStorage.js # Upload/delete with error normalization & smart retry
│   │       ├── currencyConversion.js # Live rates + MMK conversion
│   │       ├── recurringService.js  # Daily cron for recurring bills
│   │       └── logger.js            # Pino structured logger
│   ├── tests/                       # Integration, folders, currency, vision & red-team tests (34 tests)
│   └── .env.example                 # Environment variables template
├── learn/                           # Burmese study guides (9 markdown files)
├── slides/
│   ├── presentation.md              # Marp presentation slides
│   └── screenshots/                 # Playwright screenshots
├── CLAUDE.md                        # AI assistant instructions
└── .gitignore
```

## Deployment

### Live Environment

| Service | Platform | Status |
|---------|----------|--------|
| **Frontend** | Vercel | ✅ Live |
| **Backend** | Render | ✅ Live |
| **Database** | MongoDB Atlas | ✅ Connected |
| **Images** | Cloudinary | ✅ Connected |

### Architecture

```text
Frontend (Vercel) → Backend (Render) → MongoDB Atlas
     ↓                    ↓
  Static site        Express API
  /api/* proxy       Vision AI (Gemini → Groq → OpenRouter)
                     Cloudinary
                     node-cron (recurring)
```

### Quick Deploy

1. **Fork/clone this repository**
2. **Set up MongoDB Atlas** — create a free cluster, copy the connection string, and configure IP access
3. **Set up Vercel** — connect your repo, set root directory to `client/` (`vercel.json` proxies `/api/*`)
4. **Set up Render** — create a Web Service with root directory `server/` and add the environment variables below
5. **Push to `main`** — Vercel and Render auto-deploy on push

### Environment Variables (Production)

| Variable | Description | Example |
|----------|-------------|---------|
| `MONGODB_URI` | MongoDB Atlas connection string | `mongodb+srv://user:pass@cluster.mongodb.net/bill-organizer` |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name | `your-cloud-name` |
| `CLOUDINARY_API_KEY` | Cloudinary API key | `123456789` |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret | `your-secret` |
| `GEMINI_API_KEY` | Google Gemini API key (primary Vision AI) | `your-gemini-key` |
| `GEMINI_MODEL` | Gemini model override (optional) | `gemini-2.5-flash` |
| `GROQ_API_KEY` | Groq API key (fallback 1, optional) | `your-groq-key` |
| `OPENROUTER_API_KEY` | OpenRouter API key (fallback 2, optional) | `your-openrouter-key` |
| `JWT_SECRET` | JWT secret for auth | `random-256-bit-secret` |
| `FRONTEND_URL` | Vercel frontend URL (for CORS) | `https://phyat-paing.vercel.app` |
| `LOG_LEVEL` | Log level (optional) | `info` |

### Health Check

```bash
curl https://bill-organizer-api.onrender.com/api/health
```

```json
{"status":"healthy","timestamp":"...","uptime":...,"environment":"production"}
```

## Audit Report

A comprehensive weakness audit was conducted on 2026-06-21. See `docs/superpowers/specs/2026-06-21-weakness-audit.md` for the full report.

- 🔴 Critical: 4/4 fixed
- 🟡 Medium: 6/6 fixed
- 🟢 Low: 9/12 fixed
- 🔵 Backlog: 8/11 fixed

**27 issues fixed across security, performance, code quality, UX, and architecture.**

## License

MIT
