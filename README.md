# FasGifts

**Live Demo:** [fasgifts-almash.netlify.app](https://fasgifts-almash.netlify.app)

**FasGifts** is a MERN-stack e-commerce application with a customer gift storefront, an owner workspace, an AI shopping advisor, and a self-hosted, owner-only AI data analyst.

Customers can browse and search gifts, manage a wishlist and bag, place orders, track shipments, and ask a Gemini-powered shopping assistant for product advice. Owners can manage the catalog and inventory, update orders and shipment tracking, monitor store metrics, and ask natural-language questions about real MongoDB data using a local Ollama/Qwen model.

> **Project status:** Core storefront, owner workspace, authentication (email/password, Google OAuth, password reset), activity tracking, shipment tracking, the Gemini shopping advisor, the owner-only AI Analytics pipeline, and Razorpay online payments are implemented. Checkout payments run through Razorpay once the backend keys are configured.

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Environment Variables](#environment-variables)
- [Run Locally](#run-locally)
- [Accounts, Roles & Access](#accounts-roles--access)
- [API Overview](#api-overview)
- [AI Analytics](#ai-analytics)
- [Testing & Build](#testing--build)
- [Security Notes](#security-notes)
- [Known Limitations](#known-limitations)
- [License](#license)

## Features

### Customer storefront
- Browse, search, filter, and sort active products; prices, order totals, and advisor comparisons are shown in Indian rupees (INR).
- Register and sign in with email/password or Google OAuth (when configured), using an HTTP-only authentication cookie.
- Request a 30-minute password-reset link by email and securely set a new password.
- Manage a wishlist and shopping bag.
- Place orders using live catalog prices and stock; pay securely via **Razorpay** (UPI, cards, netbanking, wallets) and review order history, payment status, and shipment tracking from the account area. Unpaid orders can be retried from the account page.
- Storefront-wide and product-page **AI shopping advisor**:
  - Catalog-backed product details, comparisons, and in-stock alternatives.
  - Store information retrieval with source attribution; unsupported or conflicting policies are explicitly flagged.
  - Guidance on profile, orders, addresses, wishlist, and password-reset tasks.
  - Order lookups are limited to the signed-in customer's own orders.
  - Short-term shopping-preference memory is **off by default**, opt-in only, and deleted when disabled.

### Owner workspace
- Dashboard with sales, orders, customers, active products, low-stock counts, category revenue share, recent orders, and revenue over time.
- Products: create, edit, and delete products including descriptions, features, specifications, color, care instructions, image, price, discount, stock, and status.
- Inventory: manage stock and availability.
- Orders: review customer orders and update status (`Processing`, `Shipped`, `Delivered`, `Cancelled`). Cancelling restocks items; reopening re-reserves stock.
- Shipment tracking: adding a tracking number is required when marking an order `Shipped`; carrier and an optional HTTPS tracking URL can also be saved.
- Customers: view registered customers with order count and total spent.
- **AI Analytics** (owner role only): ask questions in plain language and get answers plus a table computed from real MongoDB data. See [AI Analytics](#ai-analytics).

### Backend
- Express 5 API with MongoDB/Mongoose, input validation, Helmet, exact-origin CORS with credentials, and rate limiting.
- Role-based access control for customers, admins, and owners.
- Idempotent, authenticated customer activity events (`product_view`, `search`, `add_to_cart`, `wishlist_add`, `wishlist_remove`).
- Gemini function calling for product comparisons, alternatives, and customer-scoped order status.
- Razorpay payment orders and HMAC-SHA256 signature verification for checkout callbacks.
- Source-attributed policy retrieval for supported store-policy statements.
- Local Ollama integration for read-only, validated, AI-generated MongoDB analytics queries.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Redux Toolkit, Vite 8, plain CSS |
| Backend | Node.js, Express 5, Mongoose 9, JWT (HTTP-only cookie / bearer), Helmet, express-validator, express-rate-limit |
| Database | MongoDB |
| AI shopping advisor | Google Gemini API (`gemini-2.5-flash` by default, configurable) |
| AI analytics | Ollama running locally with `qwen2.5:3b` (configurable) — no paid API required |
| Email | Nodemailer + SMTP (password reset) |
| Payments | Razorpay Orders API + Razorpay Checkout (UPI, cards, netbanking, wallets) |
| Auth | Email/password, Google OAuth 2.0, JWT |

## Architecture

```text
Browser (React + Redux, Vite :5173)
        │  HTTP-only cookie / bearer token
        ▼
Express API (:3000)
  ├── /users, /owners, /products, /orders, /activity
  ├── /payments ──► Razorpay Orders API (checkout payment orders + verification)
  ├── /assistant ──► Gemini API (function calling over catalog + customer-scoped orders)
  └── /analytics ──► Ollama (local Qwen model)
                        1. natural language → structured MongoDB query
                        2. strict validation (read-only, allowlisted collections/stages)
                        3. execution on MongoDB with row limit + timeout
                        4. actual rows → human-readable insight
        ▼
MongoDB (products, users, owners, orders, activityevents, usershoppingmemories)
```

In development, Vite proxies `/users`, `/owners`, `/products`, `/orders`, `/payments`, `/assistant`, and `/analytics` to `http://localhost:3000`.

## Project Structure

```text
FasGifts/
├── Backend/
│   ├── src/
│   │   ├── app.js                 # Express app, CORS, security middleware, route mounts
│   │   ├── index.js               # Server start + non-blocking Ollama warm-up
│   │   ├── config/                # Database and app configuration
│   │   ├── controllers/           # Auth and analytics controllers
│   │   ├── database/              # seed.js, createOwner.js
│   │   ├── middlewares/           # auth, RBAC, rate limits, validation
│   │   ├── models/                # Mongoose schemas
│   │   ├── routes/                # users, owners, products, orders, activity, assistant, analytics
│   │   ├── services/              # shopping advisor, activity, order tracking, store knowledge
│   │   │   └── analytics/         # Ollama client, warm-up, schema, query generation/validation/execution, insight, cache
│   │   ├── sockets/               # (reserved)
│   │   └── validators/            # Request validation
│   ├── test/                      # Node.js test suite (node --test)
│   ├── .env.example               # Copy to .env and fill in values
│   └── package.json
├── Frontend/
│   ├── src/
│   │   ├── App.jsx                # Storefront shell + custom history router
│   │   ├── ScreenPages.jsx        # Storefront pages + owner workspace pages
│   │   ├── components/            # ProductAdvisor, AnalyticsPage, icons, etc.
│   │   ├── store/                 # Redux Toolkit slices (auth, cart, favorites, promotion)
│   │   └── ...
│   ├── vite.config.js             # Dev proxy to backend
│   └── package.json
├── AI_ANALYTICS_IMPLEMENTATION.md # Detailed AI Analytics design + status notes
├── FEATURES.text                  # Feature summary
└── README.md
```

## Prerequisites

- **Node.js 20.19+ or 22.12+** and npm
- **MongoDB** running locally (default `mongodb://127.0.0.1:27017/fasgifts`) or a MongoDB connection string
- **Ollama** (required only for AI Analytics): <https://ollama.com/download>
  ```powershell
  ollama pull qwen2.5:3b
  ```
- Optional: Gemini API key (AI shopping advisor), Google OAuth client (Google sign-in), SMTP credentials (password-reset emails)

## Environment Variables

Copy `Backend/.env.example` to `Backend/.env` and fill in your local values. Never commit `Backend/.env`; all provider secrets stay in the backend.

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | Yes | `development` | `development`, `production`, or `test` |
| `PORT` | No | `3000` | Backend API port |
| `MONGODB_URI` | Yes | — | MongoDB connection string, e.g. `mongodb://127.0.0.1:27017/fasgifts` |
| `JWT_SECRET` | Yes | — | Private random secret, at least 32 characters; placeholder values are rejected |
| `FRONTEND_URL` | Yes | `http://localhost:5173` | Allowed frontend origin (CORS + reset links) |
| `CORS_ORIGINS` | No | — | Comma-separated extra allowed origins |
| `GOOGLE_CLIENT_ID` | No | — | Google OAuth client ID (needed for Google sign-in) |
| `GOOGLE_CLIENT_SECRET` | No | — | Google OAuth client secret |
| `GOOGLE_REDIRECT_URI` | No | `http://localhost:3000/auth/google/callback` | Must match the redirect URI registered in Google Cloud Console |
| `GEMINI_API_KEY` | No | — | Enables the Gemini shopping advisor; advisor returns a configuration error without it |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model name |
| `SMTP_HOST` | No | — | SMTP host for password-reset emails |
| `SMTP_PORT` | No | `587` | SMTP port |
| `SMTP_SECURE` | No | `false` | Set `true` for implicit TLS (e.g. port 465) |
| `SMTP_USER` | No | — | SMTP username |
| `SMTP_PASS` | No | — | SMTP password / app password |
| `SMTP_FROM` | No | `SMTP_USER` | Sender address for reset emails |
| `RAZORPAY_KEY_ID` | No | — | Razorpay API key id; enables checkout payments together with the key secret |
| `RAZORPAY_KEY_SECRET` | No | — | Razorpay API key secret (server-side only) |
| `CLOUDINARY_CLOUD_NAME` | No | — | Cloudinary cloud name for product image storage; required in production for gallery uploads |
| `CLOUDINARY_API_KEY` | No | — | Cloudinary API key (server-side only) |
| `CLOUDINARY_API_SECRET` | No | — | Cloudinary API secret (server-side only) |
| `OLLAMA_BASE_URL` | No | `http://localhost:11434` | Local Ollama server URL |
| `OLLAMA_MODEL` | No | `qwen2.5:3b` | Installed Ollama model used for analytics |
| `OLLAMA_KEEP_ALIVE` | No | `30m` | How long Ollama keeps the model loaded |
| `OLLAMA_TIMEOUT_MS` | No | `60000` | Ollama request timeout in milliseconds |
| `OLLAMA_WARMUP_RETRIES` | No | `3` | Warm-up retry attempts (1–10) |
| `OLLAMA_WARMUP_DISABLED` | No | `false` | Set `true` to skip startup warm-up |
| `ANALYTICS_QUERY_TIMEOUT_MS` | No | `8000` | Max execution time per analytics query |
| `ANALYTICS_MAX_ROWS` | No | `100` | Max rows returned by an analytics query (1–500) |

Frontend (optional, `Frontend/.env`):

| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `""` (uses Vite dev proxy) | Backend base URL for non-proxied / production builds, e.g. `http://localhost:3000` |

> **Never** put `GEMINI_API_KEY`, Google secrets, SMTP credentials, `CLOUDINARY_API_SECRET`, or `JWT_SECRET` in frontend `VITE_*` variables.

**Product images:** when the three `CLOUDINARY_*` keys are set, owner gallery uploads (PNG/JPEG/GIF/WebP, up to 2 MB from the dashboard) are uploaded to Cloudinary under `fasgifts/products/` and the product stores the hosted `https://` URL; replaced or deleted images are removed from Cloudinary. Image URLs are also accepted directly. Without Cloudinary keys, local development keeps uploaded images inline in MongoDB (old behaviour), while `NODE_ENV=production` rejects gallery uploads with `503` — so set the keys before deploying.

## Run Locally

1. **Clone and install dependencies**

   ```powershell
   cd Backend
   npm install

   cd ../Frontend
   npm install
   ```

2. **Configure the backend**

   ```powershell
   cd ../Backend
   Copy-Item .env.example .env
   ```

   Edit `Backend/.env` with your `MONGODB_URI` and a private `JWT_SECRET` (32+ random characters). Add optional keys only for the features you need.

3. **Start MongoDB and seed the catalog**

   ```powershell
   cd Backend
   npm run seed
   ```

   The seed command inserts starter products only when a product with the same name does not exist; it never overwrites existing catalog edits.

4. **Create the owner account**

   Staff accounts are not created through public sign-up. Use the dev helper, which creates an `owner` or promotes an existing staff account to the exact `owner` role:

   ```powershell
   npm run create-owner -- --email=owner@example.com --password="YourStrongPassword" --name="Store Owner"
   ```

   Password must be at least 8 characters. Use real values locally; do not commit credentials.

5. **(For AI Analytics) Start Ollama and pull the model**

   ```powershell
   ollama pull qwen2.5:3b
   ollama serve
   ```

   `ollama serve` is usually started automatically by the Ollama desktop app. If Ollama is not running, the backend still starts and analytics endpoints report the model as unavailable.

6. **Start the backend** (terminal 1)

   ```powershell
   cd Backend
   npm start
   ```

   API: <http://localhost:3000>. For auto-restart during development use `npm run dev`. Startup logs show the Ollama warm-up state (`initializing → warming_up → ready` or `unavailable`).

7. **Start the frontend** (terminal 2)

   ```powershell
   cd Frontend
   npm run dev
   ```

8. **Open the app** at <http://localhost:5173>.

   - Storefront: `/`
   - Owner workspace sign-in: `/owner`
   - Owner AI Analytics: `/owner/analytics` (visible only to the `owner` role)

## Accounts, Roles & Access

| Role | Where it lives | Capabilities |
|---|---|---|
| **Public** | — | Browse products, register, log in, use the shopping advisor (catalog + policy answers; no personal data) |
| **Customer** | `users` collection | Wishlist, bag, place orders, view own orders and tracking, record activity events, advisor with own orders and opt-in memory |
| **Admin** | `owners` collection | Owner workspace: dashboard, products, inventory, orders, customers — **no AI Analytics** |
| **Owner** | `owners` collection | Everything an admin can do **plus** AI Analytics |

- **AI Analytics is restricted to the exact `owner` role.** Admin, customer, and any other role receive `403`.
- Customer registration never accepts a role; staff roles cannot be self-assigned.
- In production, `admin` accounts intentionally receive `403` for AI Analytics.

## API Overview

Browser requests authenticate with the HTTP-only auth cookie. API clients may send a bearer token in the `Authorization` header. Customer-specific endpoints derive the customer from the authenticated session; clients cannot supply another user's ID.

Validation errors return `400`; missing authentication returns `401`; insufficient role access returns `403`.

### Auth & customer

| Method and path | Purpose | Access |
|---|---|---|
| `POST /users/register` | Register a customer | Public |
| `POST /users/login` | Customer login | Public |
| `POST /users/logout` | Clear the auth cookie | Public |
| `POST /users/forgot-password` | Send a 30-minute password-reset link by email (requires SMTP) | Public |
| `POST /users/reset-password` | Set a new password using a reset token | Public |
| `GET /auth/google` | Start Google OAuth flow | Public |
| `GET /auth/google/callback` | Google OAuth callback | Public |
| `POST /auth/google` | Sign in with a Google ID credential | Public |
| `GET /users/profile` | Read the signed-in customer's profile | Customer |
| `PATCH /users/profile` | Update name, phone, preferences, addresses; disabling `preferences.aiPersonalization` deletes saved advisor memory | Customer |
| `PUT /users/wishlist/:productId` | Add a product to the wishlist | Customer |
| `DELETE /users/wishlist/:productId` | Remove a product from the wishlist | Customer |
| `POST /activity` | Record an idempotent customer activity event | Customer |
| `POST /orders` | Place an order using current prices and stock (`paymentStatus: "Pending"`) | Customer |
| `GET /orders` | List the signed-in customer's orders | Customer |
| `GET /payments/razorpay/config` | Check whether Razorpay is configured | Public |
| `POST /payments/razorpay/order` | Create/reuse a Razorpay order for a customer order (amount comes from the stored order) | Customer |
| `POST /payments/razorpay/verify` | Verify the Razorpay checkout signature and mark the order `Paid` | Customer |
| `POST /assistant/chat` | Gemini shopping advisor (catalog, policies, own orders) | Public; sign-in needed for own orders and saved preferences |
| `POST /analytics/ask` | Ask an analytics question | Owner only |
| `GET /analytics/status` | Ollama warm-up / readiness status | Owner only |
| `GET /analytics/suggestions` | Starter analytics questions | Owner only |

### Products

| Method and path | Purpose | Access |
|---|---|---|
| `GET /products` | List active products (supports `category`, `search`) | Public |
| `GET /products/:productId` | Get one active product | Public |
| `POST /products` | Create a product | Staff (`owner`, `admin`) |
| `PATCH /products/:productId/stock` | Update stock | Staff (`owner`, `admin`) |

### Owner / staff workspace

| Method and path | Purpose | Access |
|---|---|---|
| `POST /owners/login` | Staff login | Public |
| `GET /owners/profile` | Signed-in staff profile | Staff |
| `GET /owners/dashboard` | Dashboard metrics (`?range=7 days\|30 days\|12 months`) | Staff |
| `GET /owners/products` | List all products (`category`, `status`, `search`) | Staff |
| `POST /owners/products` | Create a product with full details | Staff |
| `PATCH /owners/products/:productId` | Update a product | Staff |
| `DELETE /owners/products/:productId` | Delete a product | Staff |
| `GET /owners/orders` | List recent orders (latest 100) | Staff |
| `PATCH /owners/orders/:orderId/status` | Update status and shipment details | Staff |
| `GET /owners/customers` | List customers with orders and total spent | Staff |

### Activity events

`POST /activity` accepts `product_view`, `search`, `add_to_cart`, `wishlist_add`, or `wishlist_remove`. Each event requires a client-generated `eventId`; repeated IDs for the same customer are deduplicated.

```json
{
  "eventId": "product-view-0001",
  "type": "product_view",
  "productId": "507f1f77bcf86cd799439011"
}
```

Search events use `type: "search"` and a `query` instead of `productId`.

### Shipment tracking

When changing an order to `Shipped`, an owner must provide a tracking number (1–120 characters). Carrier (max 80 chars) and an HTTPS tracking URL (max 2048 chars) are optional. Customers see saved tracking details only in their own order history. This demo does not connect to carrier APIs or send tracking emails/SMS.

## AI Analytics

Owner-only natural-language analytics over live MongoDB data. No paid API is used — everything runs against a local Ollama model.

**Example questions:** "How many orders came in this month?", "What is the total revenue?", "Which product sold the most?", "How many customers registered this week?", "Who are the top 5 customers?", "What is the average order value?"

**Request**

```http
POST /analytics/ask
Content-Type: application/json

{ "question": "Total revenue this month" }
```

**Response (shape)**

```json
{
  "answer": "This month the store generated ₹12,345 across 8 orders.",
  "table": {
    "columns": [{ "key": "month", "label": "Month" }],
    "rows": [{ "month": "2026-12", "revenue": 12345 }]
  },
  "query": { "operation": "aggregate", "collection": "orders", "pipeline": [] },
  "meta": {
    "rowCount": 1,
    "firstQuery": false,
    "pipelineCached": false,
    "resultCached": false,
    "model": "qwen2.5:3b",
    "timings": {}
  },
  "modelStatus": { "state": "ready" }
}
```

**How it works**

1. Backend verifies the user is authenticated and has the exact `owner` role **before** any AI or database work.
2. Question is rate-limited and validated.
3. Ollama warm-up is ensured (non-fatal if Ollama is down).
4. Relevant collection schema (cached 10 min) + current date are sent to Ollama to produce a structured MongoDB query.
5. The generated query is strictly validated: read-only operations (`find`, `countDocuments`, `aggregate`), allowlisted collections (`orders`, `products`, `users`, `activityevents`), allowlisted stages/operators, no write or JavaScript operators, stage/depth/lookup limits.
6. Query runs on the existing Mongoose connection with `maxTimeMS` and a row cap; results are cached for 30 seconds.
7. Real rows are passed back to Ollama for a plain-language insight with no-fabrication rules; a deterministic fallback is used if Ollama fails.

**Safety highlights:** `owners` and `usershoppingmemories` are excluded; `$out`, `$merge`, `$where`, `$function`, `$accumulator`, `$graphLookup`, `$unionWith`, `$facet`, `$bucket`, `$search`, `$vectorSearch`, prototype-pollution keys, and nested `$lookup` pipelines are rejected. LLM-generated JavaScript is never executed. Generated pipelines are cached for 10 minutes per normalized question.

See [`AI_ANALYTICS_IMPLEMENTATION.md`](AI_ANALYTICS_IMPLEMENTATION.md) for the full design and verification notes.

## Testing & Build

Run the backend test suite (Node's built-in test runner):

```powershell
cd Backend
npm test
```

Coverage includes activity validation/idempotency, shipment tracking, advisor routing/validation, policy retrieval, product availability filtering, order scoping, memory consent defaults, advisor rate limiting, auth registration, password reset, owner dashboard, and analytics validation/RBAC/warm-up/query/insight.

Build and lint the frontend:

```powershell
cd Frontend
npm run build
npm run lint
```

Notes:
- Frontend has lint/build checks but no automated UI test suite.
- A full owner-dashboard or live analytics check requires a running MongoDB, a seeded catalog, an authenticated owner account, and (for analytics) Ollama with the configured model pulled.

## Security Notes

- **Secrets stay server-side.** Gemini, Google OAuth, SMTP, Razorpay, Cloudinary, JWT, and MongoDB credentials belong only in `Backend/.env`. `.env` is git-ignored. The Razorpay key secret and Cloudinary API secret are never sent to the browser.
- **Payments are verified server-side.** The order amount is computed on the backend and checkout callbacks are checked with Razorpay's HMAC-SHA256 signature.
- **RBAC is enforced by the backend**, not just hidden in the UI. Direct URL access or role tampering in the browser still returns `403`.
- **AI Analytics queries are never run blindly.** Only read-only, allowlisted operations against allowlisted collections execute, with row caps and timeouts.
- **Advisor data scoping.** Order lookups are restricted to the signed-in customer; the advisor guides account tasks but cannot change account data.
- **CORS** allows only configured origins (`FRONTEND_URL` + `CORS_ORIGINS`) with credentials; state-changing requests from unknown origins are rejected.
- **Rate limiting** is applied to auth, advisor, and analytics endpoints.
- **Password reset links** expire after 30 minutes and require SMTP configuration.
- **Memory is opt-in.** Advisor preference summaries are stored only after explicit opt-in and deleted when disabled.
- **Shipment tracking URLs** must be HTTPS; product images must be HTTPS or PNG/JPEG/GIF/WebP data URLs up to 3 MB.

## Known Limitations

- Checkout requires `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`; without them the checkout button shows a configuration notice. Payments are confirmed by the checkout callback verification (no webhook is configured yet).
- Standard shipping is free on all orders and express shipping costs ₹18; delivery estimates and return terms are published on the Store Policies page.
- Warranty coverage applies only when explicitly stated on a product listing. No official support email or phone has been provided, and the advisor does not invent contact details.
- No carrier API integration and no tracking emails/SMS.
- AI Analytics requires Ollama running locally with the configured model. The first question after backend start is slower because of model warm-up; repeat questions benefit from caches.
- Advisor chat transcripts are not persisted. Only the opt-in preference summary is stored.
- Only the exact `owner` role can use AI Analytics; `admin` accounts intentionally receive `403`.

## License

ISC (see `Backend/package.json`).
