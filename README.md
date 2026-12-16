# FasGifts

FasGifts is a MERN e-commerce demo with a customer storefront and an owner workspace. Customers can browse products, manage a wishlist, place orders, and view shipment tracking. Owners can manage the catalog, inventory, orders, and store dashboard.

> **Project status:** Core storefront, owner tools, authentication, activity tracking, shipment tracking, and the contextual Gemini shopping advisor are implemented. Store policies not present in the source catalog remain explicitly unverified.

## Features

### Customer storefront
- Browse, search, filter, and sort active products.
- Display catalog prices, order totals, and advisor comparisons in Indian rupees (INR).
- Register and sign in with an HTTP-only authentication cookie.
- Manage a wishlist and shopping bag.
- Place orders using current catalog prices and stock.
- Review order status and shipment tracking details in the customer profile.
- Use the storefront-wide shopping assistant to find gifts and in-stock alternatives, or open it from a product page for product-specific questions.
- Ask the product advisor about catalog-backed product details, comparisons, alternatives, store information, and the signed-in customer's own orders.
- Choose whether to save a short-term shopping preference summary; memory is off by default and deleted when disabled.

### Owner workspace
- View sales, order, customer, product, category, and low-stock summaries.
- Manage products and inventory.
- Review customer orders and update their status.
- Add a carrier, tracking number, and optional HTTPS tracking URL when shipping an order.

### Backend
- Express API with MongoDB/Mongoose.
- Validated customer and owner endpoints with role-based access control.
- Idempotent, authenticated customer activity events.
- Gemini Function Calling for live product comparisons, available alternatives, and customer-scoped order status.
- Source-attributed retrieval for available store policy statements.
- Google OAuth sign-in when server-side OAuth credentials are configured.

## Technology

- **Frontend:** React, Redux Toolkit, Vite
- **Backend:** Node.js, Express 5
- **Database:** MongoDB with Mongoose

Use Node.js 20.19+ or 22.12+ and npm.

## Project layout

```text
FasGifts/
├── Backend/
│   ├── src/
│   │   ├── config/       # Database and application configuration
│   │   ├── controllers/  # Authentication controllers
│   │   ├── models/       # Mongoose schemas
│   │   ├── routes/       # Customer, owner, product, order, and activity APIs
│   │   ├── services/     # Activity and order-tracking logic
│   │   └── validators/   # Request validation
│   └── test/             # Node.js tests
└── Frontend/
    └── src/              # React storefront, product advisor, and owner workspace
```

## Run locally

1. Start MongoDB locally, or prepare a MongoDB connection string.
2. Create `Backend/.env` yourself. There is no `.env.example` file. Add your local settings:

   ```env
   NODE_ENV=development
   PORT=3000
   MONGODB_URI=mongodb://127.0.0.1:27017/fasgifts
   JWT_SECRET=replace-with-a-private-random-secret
   FRONTEND_URL=http://localhost:5173
   GOOGLE_CLIENT_ID=
   GOOGLE_CLIENT_SECRET=
   GOOGLE_REDIRECT_URI=http://localhost:3000/auth/google/callback
   GEMINI_API_KEY=
   # Optional: GEMINI_MODEL=gemini-2.5-flash
   ```

   Google variables are optional unless you use Google sign-in. Configure them with your Google OAuth client values and register the redirect URI in Google Cloud Console. If `GOOGLE_CLIENT_ID` is missing, Google sign-in returns a configuration error; email/password sign-in does not require Google credentials.

   Keep `.env` private. Gemini and Google credentials must stay in the backend environment; never put them in frontend `VITE_*` variables or commit them. The advisor returns a configuration error until `GEMINI_API_KEY` is set.

3. In a terminal, install backend dependencies, seed the sample catalog if desired, and start the API:

   ```powershell
   cd Backend
   npm install
   npm run seed
   npm start
   ```

   The seed command inserts starter products if they do not already exist; it does not overwrite existing catalog data.

4. In a second terminal, install frontend dependencies and start Vite:

   ```powershell
   cd Frontend
   npm install
   npm run dev
   ```

5. Open <http://localhost:5173>. The API listens at <http://localhost:3000>.

The first local owner/admin can be created from `/owner`. The bootstrap endpoint is disabled in production.

## Testing and build

Run backend tests:

```powershell
cd Backend
npm test
```

Build and lint the frontend:

```powershell
cd Frontend
npm run build
npm run lint
```

The automated backend tests cover activity validation/idempotency, shipment tracking, advisor validation, policy retrieval, product availability filtering, order scoping, memory consent defaults, and advisor rate limiting. A full owner-dashboard data check requires a running MongoDB instance and an authenticated owner account.

## API overview

Browser requests use the HTTP-only auth cookie. API clients may use a bearer token in the `Authorization` header. Customer-specific endpoints use the authenticated customer; clients must not supply a user ID to access another customer's data.

| Method and path | Purpose | Access |
|---|---|---|
| `GET /products` | List active products | Public |
| `GET /products/:productId` | Get an active product | Public |
| `POST /users/register` | Register a customer | Public |
| `POST /users/login` | Customer login | Public |
| `GET /users/profile` | Read the signed-in customer's profile | Customer |
| `PUT` / `DELETE /users/wishlist/:productId` | Add or remove a wishlist item | Customer |
| `POST /orders` | Place an order | Customer |
| `GET /orders` | List the signed-in customer's orders | Customer |
| `POST /activity` | Record a customer activity event | Customer |
| `POST /assistant/chat` | Product-aware advisor with catalog, policy, and order tools | Public; sign-in required for own orders and saved preferences |
| `POST /owners/login` | Owner/admin login | Public |
| `GET /owners/dashboard` | Read owner dashboard metrics | Owner/admin |
| `GET /owners/orders` | List recent orders | Owner/admin |
| `PATCH /owners/orders/:orderId/status` | Update status and shipment details | Owner/admin |

Validation errors return `400`; missing authentication returns `401`; insufficient role access returns `403`.

### Activity events

`POST /activity` accepts `product_view`, `search`, `add_to_cart`, `wishlist_add`, or `wishlist_remove`. Each event needs a client-generated `eventId`; repeated IDs for the same customer are deduplicated.

Example product-view event:

```json
{
  "eventId": "product-view-0001",
  "type": "product_view",
  "productId": "507f1f77bcf86cd799439011"
}
```

Search events use `type: "search"` and a `query` instead of `productId`.

### Shipment tracking

An owner must provide a tracking number when changing an order to `Shipped`. Carrier and HTTPS tracking URL are optional. Customers see the saved tracking details in their own order history. This demo does not connect to carrier APIs or send tracking emails/SMS.

## Notes

- This demo validates and records orders but does not collect or process payment information.
- The advisor can only cite policy facts present in its small source set. The storefront's free-shipping statement conflicts with current checkout shipping amounts; the applicable rule is not verified. Warranty, support contact, and FAQ details are not available in the catalog.
- Owners can add product descriptions, features, specifications, and care instructions from product management. The advisor treats missing product details as unknown.
- Dashboard revenue and order metrics exclude cancelled orders.
- Google OAuth credentials and JWT secrets belong only in the backend environment.
