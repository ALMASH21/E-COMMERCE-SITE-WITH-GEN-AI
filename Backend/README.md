# FasGifts

FasGifts is an e-commerce application with a customer storefront and an owner workspace.

## Run locally

1. Start MongoDB locally, or set `MONGODB_URI` to your MongoDB connection string.
2. Create `Backend/.env` locally with `MONGODB_URI`, `PORT`, `NODE_ENV`, and a private, random `JWT_SECRET`. For Google sign-in, also configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and `FRONTEND_URL`. For the AI shopping advisor, configure `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`). Never commit `.env` or expose provider credentials to the frontend.
3. From `Backend`, run `npm install`, `npm run seed` (once), and `npm start`.
4. From `Frontend`, run `npm install` and `npm run dev`. Vite serves the UI at `http://localhost:5173` and proxies `/users`, `/owners`, `/products`, `/orders`, and `/assistant` to the backend on port `3000`.
5. Open `/owner` and create the first admin for local development. The bootstrap endpoint is disabled when `NODE_ENV=production`.

The seed command inserts the sample catalog only when a product with the same name does not already exist. It does not overwrite existing catalog edits.

## API overview

Request validation failures return `400` with an `errors` array. Customer registration/login use `POST /users/register` and `POST /users/login`. Owner login uses `POST /owners/login`; the first local admin is created with `POST /owners/create`. Login issues an HTTP-only cookie, `POST /users/logout` clears it, and `GET`/`PATCH /users/profile` reads and updates customer details, preferences, and addresses.

- `GET /products` and `GET /products/:productId` return active catalog products.
- `POST /assistant/chat` accepts a live product ID, a bounded conversation history, and a message. Gemini credentials remain server-side. Product tools only query active/in-stock catalog items; order lookups are scoped to the signed-in customer. Preference memory requires explicit opt-in and is deleted when turned off.
- `POST /activity` records authenticated customer activity (`product_view`, `search`, `add_to_cart`, and wishlist events). Each request must include a client-generated `eventId`; repeated IDs for the same customer are idempotent.
- `PUT`/`DELETE /users/wishlist/:productId` persist a customer's wishlist.
- `POST /orders` validates current prices and stock, reserves inventory, and records a customer order. `GET /orders` lists that customer's orders. This demo does not collect or process payment information.
- Owner order updates at `PATCH /owners/orders/:orderId/status` require a tracking number when setting an order to `Shipped`. Owners may also provide a carrier and HTTPS tracking URL; customers see these details only in their own order history.
- Owner endpoints under `/owners` include `GET /dashboard`, catalog CRUD, `GET /orders`, `PATCH /orders/:orderId/status`, and `GET /customers`.
- `PATCH /products/:productId/stock` changes stock for authenticated staff.

Cookie authentication is used by the browser; API clients may instead send a bearer token in the `Authorization` header.

The advisor's policy retrieval uses only sourced storefront statements currently present in the codebase. The product-page free-shipping claim conflicts with the checkout implementation; warranty, support contact details, and FAQ content are not verified and must not be inferred.
