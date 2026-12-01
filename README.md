# Smart E-Commerce Recommendation Engine (Veloce)

A complete, three-tier commercial-grade e-commerce platform and analytics console featuring a **Hybrid Python Recommendation Engine** (Content-Based TF-IDF, User-Based Collaborative Filtering, and Trend Analysis), **Django REST Framework** backend, **Supabase PostgreSQL** relational data tier, and a responsive **React + Vite** frontend.

---

## 1. Architecture

```text
React + Vite (Normal CSS, Axios, Recharts, Lucide)
       │
       │ REST API / JSON + JWT Bearer Auth
       ▼
Django + Django REST Framework + Scikit-Learn
       │
       │ Django ORM (Transactions & Row Locks)
       ▼
Supabase PostgreSQL
```

- **Strict separation**: React communicates exclusively with Django REST APIs; no database credentials or Supabase keys exist in frontend code.
- **Role-based access control**: Customers access catalog, cart, checkout, personal recommendations, order tracking, and profile; Store Managers/Admins access full CRUD, inventory restocking, refunds, recommendation logs, and Recharts analytics.

---

## 2. Project Structure

```text
smart/
├── backend/
│   ├── config/            # Django settings, JWT, pagination, permissions, exception handler
│   ├── accounts/          # Custom User model, JWT auth, registration, seed_data command
│   ├── customers/         # Customer profile model & Admin CRUD
│   ├── products/          # Category, Product, InventoryLog models & stock APIs
│   ├── orders/            # Transactional Order/OrderItem creation & cancellation
│   ├── payments/          # Simulated Cash/UPI/Card payments & Admin refunds
│   ├── recommendations/   # TF-IDF Content, Collaborative, Trend, and Hybrid engines
│   ├── analytics/         # KPIs, monthly revenue, top products, customer trends, CSV export
│   ├── manage.py
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/    # Navbar, Footer, ProductCard, ConfirmDialog, StateViews, ProtectedRoute
│   │   ├── context/       # AuthContext, CartContext, ToastContext
│   │   ├── layouts/       # CustomerLayout, AdminLayout
│   │   ├── pages/
│   │   │   ├── customer/  # Home, Catalog, ProductDetail, Cart, Checkout, Orders, Profile, Auth
│   │   │   └── admin/     # Overview, Products, Categories, Customers, Orders, Payments, Inventory, Recommendations, Analytics, Settings
│   │   ├── services/      # Axios client with automatic JWT refresh
│   │   ├── styles/        # CSS Variables design system & global normal CSS
│   │   └── utils/         # Currency/date formatting & SVG product fallback
│   ├── package.json
│   └── .env.example
└── database/
    ├── schema.sql         # Normalized PostgreSQL DDL reference
    └── README.md          # Supabase PostgreSQL setup guide
```

---

## 3. Supabase PostgreSQL Configuration

1. Create a Supabase project at [https://supabase.com](https://supabase.com).
2. Navigate to **Project Settings → Database → Connection string → URI**.
3. Copy `backend/.env.example` to `backend/.env` and set your PostgreSQL URI:
   ```env
   SECRET_KEY=your-strong-random-secret-key
   DEBUG=True
   ALLOWED_HOSTS=localhost,127.0.0.1
   CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
   DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require
   USE_SQLITE_FALLBACK=False
   ```
4. Apply migrations to Supabase PostgreSQL:
   ```bash
   cd backend
   .\.venv\Scripts\python.exe manage.py migrate
   .\.venv\Scripts\python.exe manage.py seed_data
   ```

*(Note: For offline local testing without Supabase credentials, `USE_SQLITE_FALLBACK=True` allows Django to run against a local SQLite database.)*

---

## 4. Running Backend & Frontend Separately

### Backend (Django REST API)
```bash
cd backend
# Create & activate virtual environment if setting up fresh:
# python -m venv .venv
# .\.venv\Scripts\activate
# pip install -r requirements.txt

.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_data
.\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000
```

### Frontend (React + Vite)
```bash
cd frontend
# Copy environment example if customizing API URL:
# copy .env.example .env
npm install
npm run dev
```
Open **http://127.0.0.1:5173** in your browser.

---

## 5. Demo Credentials

| Role | Email | Password | Portal |
|---|---|---|---|
| **Admin** | `admin@smartecom.demo` | `AdminPassword123!` | `/admin/login` → `/admin/dashboard` |
| **Store Manager** | `manager@smartecom.demo` | `ManagerPass123!` | `/manager/login` → `/manager/dashboard` |
| **Customer** | `customer@smartecom.demo` | `CustomerPass123!` | `/login` → `/` |

---

## 6. Recommendation Engine Design (`backend/recommendations/services.py`)

1. **Content-Based Filtering (40% weight)**
   - Builds TF-IDF vectors (`TfidfVectorizer` with unigrams/bigrams) from product name, category, description, and price tier.
   - Recommends similar in-stock items via Cosine Similarity (`/api/recommendations/similar/<product_id>/`) and builds weighted customer preference vectors from views, cart adds, and purchases.
2. **Collaborative Filtering (35% weight)**
   - Constructs a Customer × Product interaction matrix from non-cancelled orders and interaction events.
   - Computes user-user Cosine Similarity to find nearest-neighbor buyers and score unpurchased in-stock items.
3. **Trend-Based Recommendations (25% weight)**
   - Aggregates real order quantities, 30-day order velocity, order frequency, and interaction counts using min-max normalization.
4. **Hybrid Engine & Cold Start**
   - Normalizes each component to `[0, 1]` before weighted fusion. Automatically adapts weights when collaborative/content history is sparse, falling back cleanly to Trend-Based recommendations for brand-new customers.

---

## 7. REST API Reference

### Authentication
- `POST /api/auth/register/` — Register customer account + return JWT pair
- `POST /api/auth/login/` — Authenticate email/password + return JWT pair
- `POST /api/auth/logout/` — Blacklist refresh token
- `POST /api/auth/refresh/` — Refresh access token
- `GET, PATCH /api/auth/profile/` — View or update authenticated profile

### Catalog & Inventory
- `GET /api/categories/` — List categories (`POST/PUT/DELETE` Admin only)
- `GET /api/products/` — Search, filter (`category`, `min_price`, `max_price`, `stock_status`), sort (`newest`, `popularity`, `price_asc`, `price_desc`), paginate
- `POST, PUT, DELETE /api/products/` — Admin product management
- `POST /api/products/<id>/restock/` — Admin atomic stock adjustment + audit log
- `GET /api/inventory/logs/` — Admin stock change history

### Customers, Orders & Payments
- `GET, PUT, DELETE /api/customers/` — Admin customer management (`GET /api/customers/<id>/orders/` for order history)
- `GET, POST /api/orders/` — Customer creates order / views own orders; Admin views all
- `PATCH /api/orders/<id>/` — Admin status transition (`PENDING`, `COMPLETED`, `CANCELLED`)
- `POST /api/orders/<id>/cancel/` — Cancel eligible order & restore stock once
- `GET, POST /api/payments/` — View transactions / process simulated demo payment (`CASH`, `UPI`, `CARD`)
- `POST /api/payments/<id>/refund/` — Admin-only refund (prevents duplicates, restores stock once)

### Recommendations & Analytics
- `GET /api/recommendations/personalized/` — Hybrid personalized picks
- `GET /api/recommendations/similar/<product_id>/` — TF-IDF similar products
- `GET /api/recommendations/trending/` — Real-data trend ranking
- `GET /api/recommendations/history/` — Recommendation logs & algorithm breakdown
- `POST /api/recommendations/interactions/` — Record `VIEW`, `ADD_TO_CART`, `PURCHASE`
- `GET /api/recommendations/recently-viewed/` — Customer's recently viewed products
- `GET /api/analytics/overview/`, `revenue/`, `top-products/`, `customer-trends/`, `inventory/`, `export-csv/` — Admin analytics & CSV export

---

## 8. Running Tests

```bash
cd backend
.\.venv\Scripts\python.exe manage.py test
```

---

## 9. Additional AI Modules (`backend/ai_engine/`)

1. **AI Shopping Assistant (`/assistant` & `POST /api/ai/assistant/chat/`)**
   - Uses TF-IDF cosine similarity + budget/category/intent parsing over real `Product` records.
   - Supports budget filtering (`under $350`, `between $100 and $400`), side-by-side product comparisons, and live stock/price/sentiment Q&A, persisting conversation history in `ai_assistant_sessions` and `ai_assistant_messages`.
2. **AI Sales & Demand Forecasting (`/admin/forecasting` & `GET /api/ai/forecasting/`)**
   - Uses `scikit-learn` `Ridge` regression + recency-weighted sales velocity over non-cancelled historical `OrderItem` records to predict 7-day and 30-day unit demand.
   - Computes projected stockout days, shortage risk (`CRITICAL`, `WARNING`, `HEALTHY`), and recommended restock quantities, persisted in `ai_demand_forecasts`.
3. **AI Customer Review Sentiment Analysis (`/admin/sentiment`, `GET/POST /api/ai/reviews/`, `GET /api/ai/sentiment/analytics/`)**
   - Classifies product reviews into `POSITIVE`, `NEUTRAL`, and `NEGATIVE` using a TF-IDF + `LogisticRegression` NLP pipeline.
   - Persists classified reviews in `product_reviews` and generates monthly satisfaction trends plus automated complaint topic clusters for the Admin Dashboard.
