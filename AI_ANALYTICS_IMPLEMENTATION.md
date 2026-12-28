# FasGifts — Owner-Only Self-Hosted AI Data Analyst (Ollama + Qwen)

> Working document. Har phase ka status yahan update kiya jayega.
> Feature: sirf `owner` role wale user ke liye natural-language analytics over real MongoDB data, locally hosted Ollama/Qwen ke through.

---

## 0. Simple explanation (Roman Urdu)

### Feature kya hai?

Owner apni normal language mein sawal pooch sakta hai, jaise:

- "Is month kitne orders aaye?"
- "Total revenue kitni hai?"
- "Sabse zyada kaunsa product bika?"
- "Is week kitne customers register hue?"
- "Top 5 customers kaun hain?"
- "Average order value kya hai?"

System **real MongoDB data** se jawab dega, aur saath mein ek table bhi dikhayega.
AI sirf samajhne aur explain karne ke liye hai — numbers AI khud nahi banayega.

### Kaam kaise karega? (step by step)

```text
1. Owner login karta hai.
2. Owner "AI Analytics" page kholta hai.
3. Owner question likhta hai.
4. Backend check karta hai: user ka role exactly "owner" hai?
   - Nahi → 403 Forbidden (admin/customer sab block).
5. Backend database ka structure (collections + fields) dekhta hai.
6. Local Ollama (Qwen model) question ko MongoDB query mein badalta hai.
7. Backend us query ko validate karta hai:
   - sirf read (find/count/aggregate)
   - sirf allowed collections
   - delete/update/drop/$out/$merge sab block
8. Query MongoDB par chalti hai (timeout + row limit ke saath).
9. Asli result wapas Qwen ko diya jata hai.
10. Qwen simple answer banata hai + table frontend par show hoti hai.
```

### AI kahan se aayega?

- **Paid API nahi** (OpenAI/Gemini/Groq nahi).
- Sab kuch aapke computer par **Ollama** se chalega.
- Model: **Qwen 2.5 3B** (default config `qwen2.5:3b`, aap apna installed model set kar sakte hain).
- Qwen3 thinking models CPU par bahut slow the aur reasoning answer mein leak kar rahe the, isliye non-thinking `qwen2.5:3b` chuna gaya.
- Backend start hote hi model warm-up ho jayega taake pehla sawal slow na lage.

### Security (sabse important)

- Sirf **owner** role access kar sakta hai.
- `admin`, `customer`, `manager`, `employee` → `403`.
- AI-generated query ko blindly run nahi kiya jata.
- Sirf read operations allowed hain.
- Write/delete/drop/JavaScript operators blocked hain.
- Maximum rows, query timeout, aur result limits lage hain.
- Frontend se role change karke ya URL direct kholke access nahi ho sakta — backend phir bhi block karega.

### Current status

- Backend ka poora pipeline implement ho chuka hai:
  `Ollama client → warm-up → schema discovery → query generation → validation → execution → insight`.
- Owner-only **AI Analytics** page frontend mein implement ho chuka hai.
- Latest verification (2026-12-20): backend `61/61` tests pass, frontend lint and production build pass.
- Live Ollama verification was completed on this machine on 2026-12-04; see the dated results below. This historical check does not guarantee Ollama is running in every deployment environment.
- Deployment still needs a reachable Ollama server with the configured model and an account with the exact `owner` role.

---

## 1. Existing architecture (inspection summary)

| Area | Existing implementation |
|---|---|
| Backend | Express 5 + Mongoose 9, CommonJS (`Backend/src`) |
| DB connection | `Backend/src/config/database.js` — single `mongoose.connect()` |
| Auth | JWT HTTP-only cookie / bearer, `Backend/src/middlewares/isLoggedIn.js` → `authUser` |
| RBAC | `authorizeRoles(...allowedRoles)` in same file |
| Staff roles | `owner`, `admin` on `Backend/src/models/owner-model.js` |
| Customer role | `customer` on `Backend/src/models/user-model.js` |
| Owner routes | `Backend/src/routes/ownersRouter.js` (currently allows `owner` + `admin`) |
| Frontend routing | Custom history API router in `Frontend/src/App.jsx` (`resolvePage`, `navigateTo`) |
| Owner nav/pages | `Frontend/src/ScreenPages.jsx` (`adminNav`, `OwnerShell`, `OwnerDashboard`, etc.) |
| Existing AI pattern | `Backend/src/services/shoppingAdvisor.service.js` uses `fetch` + `AbortController` |
| Frontend proxy | `Frontend/vite.config.js` |
| Analytics collections available | `orders`, `products`, `users`, `activityevents` |
| Excluded from analytics | `owners`, `usershoppingmemories` |

### Important RBAC decision

- AI Analytics = **exactly `owner`**.
- `admin`, `manager`, `employee`, `customer` → HTTP `403`.
- Existing dev bootstrap (`POST /owners/create`) creates `admin`, so it is **NOT** enough for this feature.
- Isliye ek **dev-only script** add kiya jayega: `Backend/src/database/createOwner.js` (`npm run create-owner`), jo `role: "owner"` account create/promote karega.
- Existing owner/admin RBAC behaviour ko change nahi kiya jayega.

---

## 2. Final request flow

```text
POST /analytics/ask { question }
  → authUser (401 if not signed in)
  → authorizeRoles("owner") (403 for admin/customer/etc.)
  → express-validator question check
  → rate limit (owner keyed)
  → ensure Ollama warm-up (non-fatal)
  → relevance-based schema selection (cached 10 min)
  → Ollama: natural language → structured MongoDB query (cached 10 min)
  → strict validation layer (collection / operation / stage / operator / limits)
  → read-only execution on existing Mongoose connection (maxTimeMS + row cap)
  → short-TTL result cache (30 s)
  → Ollama: actual rows → human-readable insight
  → { answer, table, query, meta, modelStatus }
```

Other protected endpoints:

```text
GET /analytics/status       → warm-up / model readiness + timings
GET /analytics/suggestions  → owner analytics starter questions
```

---

## 3. Files

### New backend files

```text
Backend/src/routes/analyticsRouter.js
Backend/src/controllers/analytics.controller.js
Backend/src/middlewares/analyticsRateLimit.js
Backend/src/validators/analytics.validators.js
Backend/src/services/analytics/errors.js
Backend/src/services/analytics/utils.js
Backend/src/services/analytics/cache.service.js
Backend/src/services/analytics/ollama.service.js
Backend/src/services/analytics/modelWarmup.service.js
Backend/src/services/analytics/schema.service.js
Backend/src/services/analytics/queryGeneration.service.js
Backend/src/services/analytics/queryValidation.service.js
Backend/src/services/analytics/queryExecution.service.js
Backend/src/services/analytics/insight.service.js
Backend/src/database/createOwner.js
Backend/test/analytics-validation.test.js
Backend/test/analytics-route.test.js
Backend/test/analytics-warmup.test.js
Backend/test/analytics-query.test.js
Backend/test/analytics-insight.test.js
```

### Modified backend files

- `Backend/src/app.js` — `/analytics` router mount
- `Backend/src/index.js` — non-blocking warm-up start after DB connect
- `Backend/package.json` — `create-owner` script
- `Backend/.env` — `OLLAMA_*` keys (local only, not committed)

### New frontend files

```text
Frontend/src/components/AnalyticsPage.jsx
Frontend/src/components/AnalyticsPage.css
```

### Modified frontend files

- `Frontend/src/App.jsx` — `/owner/analytics` route resolution + navigation mapping
- `Frontend/src/ScreenPages.jsx` — owner-only nav item + exact-role route guard
- `Frontend/src/components/Icon.jsx` — analytics/chart icon
- `Frontend/vite.config.js` — `/analytics` proxy

### Dependencies

- **None.** Node 22 global `fetch` already available; Ollama is REST-only.
- No Redis. In-memory TTL caches only.
- No new MongoDB connection. Existing Mongoose connection reuse.

---

## 4. Environment configuration

```env
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=qwen2.5:3b
OLLAMA_KEEP_ALIVE=30m
OLLAMA_TIMEOUT_MS=60000
OLLAMA_WARMUP_RETRIES=3
ANALYTICS_QUERY_TIMEOUT_MS=8000
ANALYTICS_MAX_ROWS=100
```

Model name configurable hai; jo actually installed ho wohi use karna hai.

---

## 5. Security model

- Read-only operations only: `find`, `countDocuments`, `aggregate`.
- Allowlisted collections only: `orders`, `products`, `users`, `activityevents`.
- Allowlisted aggregation stages only:
  `$match`, `$group`, `$sort`, `$project`, `$lookup`, `$unwind`, `$limit`, `$count`, `$addFields`, `$set`.
- Banned operators/stages include:
  `$out`, `$merge`, `$where`, `$function`, `$accumulator`, `$graphLookup`, `$unionWith`, `$facet`, `$bucket`, `$setWindowFields`, `$search`, `$vectorSearch`, etc.
- `$lookup` restricted to simple form; `pipeline` / `let` rejected.
- Expression operator allowlist (unknown `$` operators rejected).
- Prototype-pollution keys (`__proto__`, `constructor`, `prototype`) rejected.
- Max pipeline stages, max `$lookup`s, max query depth.
- Max `$limit` / result rows enforced (`ANALYTICS_MAX_ROWS`).
- `maxTimeMS` on every execution (`ANALYTICS_QUERY_TIMEOUT_MS`).
- ObjectId / ISO date coercion for safe comparisons.
- Generic client errors; no raw Mongo/Ollama internals or credentials.
- Never execute LLM-generated JavaScript.
- Owner-only authorization happens **before** any AI or DB work.
- Frontend guard is cosmetic; backend is the source of truth.

---

## 6. Warm-up + performance

### Warm-up service

States:

```text
initializing → warming_up → ready
                          ↘ unavailable / error
```

- Backend start par automatically trigger (non-blocking).
- Lightweight `/api/generate` request with `num_predict: 1` to load model.
- `keep_alive` configurable.
- Retries with exponential backoff; backend crash nahi hoga.
- Duplicate concurrent warm-up prevented.
- `ensureReady()` on first analytics request if not ready.
- Recovery: model dobara available ho to status `ready` ho jayega.
- Status endpoint protected (owner-only).

### Measured timings

- Model load / warm-up duration.
- Schema discovery time.
- Query generation time.
- Query execution time.
- Insight generation time.
- Total time.
- First query vs subsequent query flagged in logs + response meta.

### Caching

- Schema metadata: 10 min TTL.
- Generated pipeline per normalized question: 10 min TTL (LLM call avoid).
- Executed query result: 30 s TTL (same query).
- In-memory, bounded size, no Redis.

---

## 7. API response shape

```json
{
  "answer": "This month the store generated ₹... across ... orders.",
  "table": {
    "columns": [{ "key": "month", "label": "Month" }],
    "rows": [{ "month": "2026-12", "revenue": 12345 }]
  },
  "query": {
    "operation": "aggregate",
    "collection": "orders",
    "pipeline": []
  },
  "meta": {
    "rowCount": 12,
    "firstQuery": false,
    "pipelineCached": false,
    "resultCached": false,
    "model": "qwen2.5:3b",
    "timings": {}
  },
  "modelStatus": {
    "state": "ready"
  }
}
```

---

## 8. Implementation phases

### Phase 1 — Architecture inspection

- [x] Backend structure, DB connection, models
- [x] Auth + RBAC middleware
- [x] Owner routes + frontend owner workspace
- [x] Frontend custom router + nav
- [x] Existing AI service pattern
- [x] Ollama availability and live model verification (2026-12-04; see notes below)

### Phase 2 — Ollama + Qwen connectivity

- [x] Config design (`OLLAMA_BASE_URL`, `OLLAMA_MODEL`, etc.)
- [x] Ollama HTTP client (`/api/generate`, `/api/chat`, timeouts, safe errors)
- [x] Live verification (2026-12-04; see notes below)

### Phase 3 — Warm-up + readiness

- [x] Warm-up service
- [x] Startup trigger in `index.js`
- [x] Status endpoint
- [x] Retry/recovery handling

### Phase 4 — Schema discovery

- [x] Read actual Mongoose models
- [x] Collection/field/type/ref extraction
- [x] Relevance-based schema selection
- [x] Schema cache

### Phase 5 — NL → MongoDB query generation

- [x] Structured prompt + JSON format
- [x] Current date injection for relative ranges
- [x] JSON parse + normalization
- [x] Pipeline cache
- [x] One repair retry for invalid JSON

### Phase 6 — Validation + safe execution

- [x] Collection/operation/stage/operator validation
- [x] Banned write/JS operators
- [x] Limits, depth, lookup rules
- [x] ObjectId/date coercion
- [x] Read-only execution with `maxTimeMS`
- [x] Result sanitization + cache

### Phase 7 — Insight generation

- [x] Actual rows → Ollama insight
- [x] Empty-result handling without LLM call
- [x] No-fabrication rules
- [x] Deterministic fallback if Ollama fails

### Phase 8 — Owner-only RBAC

- [x] `/analytics` router-level `authUser` + `authorizeRoles("owner")`
- [x] Frontend nav hidden for non-owner
- [x] Direct URL guard + unauthorized state
- [x] Dev-only owner creation script

### Phase 9 — Frontend dashboard

- [x] Chat-style question input
- [x] Suggested questions
- [x] Loading / unavailable / retry states
- [x] Answer + table + stats
- [x] Optional pipeline inspection
- [x] Existing owner design system reuse

### Phase 10 — Caching + performance

- [x] Schema/pipeline/result caches
- [x] First vs subsequent query timing
- [x] Bounded caches

### Phase 11 — Testing + verification

- [x] Unit tests: validation/security
- [x] Route tests: RBAC (owner 200, admin/customer 403, no token 401)
- [x] Ollama mocked tests: success/failure/warm-up
- [x] Query generation + empty results
- [x] `npm test` backend (`61/61` pass on 2026-12-20)
- [x] `npm run build` + `npm run lint` frontend (both pass)
- [x] Live Ollama test (verified 2026-12-04; see notes below)

---

## 9. Manual run steps (after implementation)

1. Ollama install karein: <https://ollama.com/download>
2. Model pull karein (config ke mutabiq):
   ```powershell
   ollama pull qwen2.5:3b
   ```
3. `Backend/.env` mein `OLLAMA_*` keys add karein.
4. Owner account banayein:
   ```powershell
   cd Backend
   npm run create-owner -- --email=owner@aurel.com --password=ownerpass123 --name="Store Owner"
   ```
5. Backend start karein:
   ```powershell
   npm start
   ```
   Logs mein warm-up status dikhega.
6. Frontend start karein:
   ```powershell
   cd ../Frontend
   npm run dev
   ```
7. `owner@aurel.com` se owner workspace mein sign in karein.
8. Sidebar mein **AI Analytics** open karein.

---

## 10. Live status notes

### Verified on this machine (2026-12-04)

- Ollama installed at `%LOCALAPPDATA%\Programs\Ollama\ollama.exe`, API `v0.40.21` on `http://localhost:11434`.
- Model pulled: `qwen2.5:3b` (1.9 GB, non-thinking). `qwen3:4b` was rejected because its thinking mode was too slow on CPU and leaked reasoning into answers.
- Backend start pe automatic warm-up: `state=ready`, `model=qwen2.5:3b`, `warmupMs=6377`, `attempts=1`, `keepAlive=30m`.
- Live owner question: **"How many products are there in the catalogue?"**
  - Answer: "The catalogue contains 9 products."
  - `answerSource=model`, `rowCount=1`, wall time ~19 s.
  - Timings: query generation 16.6 s, execution 69 ms, insight 2.3 s.
  - Generated query: `countDocuments` on `products`.
- RBAC verified against live endpoints:
  - Owner: `200`
  - Admin: `403` (both `/analytics/status` and `/analytics/ask`)
  - Customer: `403`
  - Anonymous: `401`
- Backend automated tests: `55/55` pass.
- Frontend lint: `0` problems. Frontend production build: passes.
- MongoDB running on `27017`; database has 1 order (Cancelled), 9 products, 4 users, 0 activity events.
- Owner account for local testing: `owner@aurel.com` (password is configured locally and intentionally not recorded in this document).

### Notes

- `admin` accounts intentionally receive `403` for AI Analytics; only the exact `owner` role is allowed.
- First answer after backend start is slower because the model warms up; subsequent queries are faster and cached pipelines/results help repeat questions.
