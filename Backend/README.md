# FasGifts — Backend

Express 5 + Mongoose 9 API for the FasGifts storefront, owner workspace, Gemini shopping advisor, and owner-only Ollama analytics.

For the full project overview, architecture, environment table, and API reference, see the [root README](../README.md).

## Quick start

1. Copy `.env.example` to `.env` and fill in `MONGODB_URI` and a private `JWT_SECRET` (32+ random characters).
2. Install and seed:
   ```powershell
   npm install
   npm run seed
   ```
3. Create an owner account:
   ```powershell
   npm run create-owner -- --email=owner@example.com --password="YourStrongPassword" --name="Store Owner"
   ```
4. Start the API:
   ```powershell
   npm start      # production-style start
   npm run dev    # auto-restart on file changes
   ```

The API listens on `http://localhost:3000` by default. Optional integrations (Google OAuth, Gemini advisor, SMTP password reset, Razorpay payments, Cloudinary product image storage, Ollama AI Analytics) are configured through `.env` — see `.env.example` for every variable.

### Cloudinary product images

Gallery uploads (PNG/JPEG/GIF/WebP, up to 2 MB) are stored in Cloudinary when all three keys are set in `Backend/.env`:

```env
CLOUDINARY_CLOUD_NAME=<cloud-name>
CLOUDINARY_API_KEY=<api-key>
CLOUDINARY_API_SECRET=<api-secret>
```

Get them from <https://console.cloudinary.com/> → **Dashboard → API Keys**. Images upload to the `fasgifts/products/` folder with a 1200×1200 limit and `quality: auto`, and the product stores the hosted `https://` URL plus the Cloudinary public id (used to delete the old asset when the image is replaced or the product is removed).

- Without these keys, local development keeps uploaded images inline in MongoDB (old behaviour).
- With `NODE_ENV=production` and missing keys, gallery uploads return `503` so images never bloat MongoDB in production. Set all three keys before deploying.

## Tests

```powershell
npm test
```

Runs the Node.js test suite in `test/` (activity, order tracking, advisor, auth, password reset, owner dashboard, analytics validation/RBAC/warm-up/query/insight).

## Route groups

- `/users` — customer auth, Google OAuth, password reset, profile, wishlist
- `/owners` — staff login, dashboard, product CRUD, orders, customers
- `/products` — public catalog reads, staff product/stock writes
- `/orders` — customer order placement and history
- `/payments` — Razorpay config, payment order creation, and signature verification
- `/activity` — idempotent customer activity events
- `/assistant` — Gemini shopping advisor
- `/analytics` — owner-only AI Analytics (`ask`, `status`, `suggestions`)
- `/auth/google` — top-level Google OAuth redirect/callback routes

## Notes

- Never commit `.env` or expose `GEMINI_API_KEY`, Google secrets, Razorpay key secret, Cloudinary API secret, SMTP credentials, or `JWT_SECRET` to the frontend.
- AI Analytics is restricted to the exact `owner` role; `admin` accounts receive `403`.
- Checkout collects payment via Razorpay. Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to enable it. Carrier APIs are not integrated.
- The advisor answers from the confirmed Store Policies page; it does not invent warranty coverage or support contact details.
