# Database & Supabase PostgreSQL Setup Guide

## Architecture
- **React + Vite** communicates exclusively with **Django REST Framework** over HTTP/JSON.
- **Django ORM** connects to **Supabase PostgreSQL** using `DATABASE_URL` in `backend/.env`.
- Frontend code never connects directly to PostgreSQL or Supabase credentials.

## Connecting to Supabase PostgreSQL

1. Create a new project in [Supabase](https://supabase.com/).
2. Open **Project Settings → Database → Connection string → URI**.
3. Copy the PostgreSQL connection string (Direct connection port `5432` or Session Pooler port `6543` for IPv4 networks).
4. Create `backend/.env` from `backend/.env.example` and set:
   ```env
   DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require
   ```
5. Run Django migrations from `backend/`:
   ```bash
   python manage.py makemigrations
   python manage.py migrate
   ```
6. Seed demonstration data:
   ```bash
   python manage.py seed_data
   ```

## Schema Overview
See `database/schema.sql` for the full normalized PostgreSQL DDL covering:
- `auth_users` (Django authentication with PBKDF2 password hashing & role-based access)
- `customers` (`cust_id` PK)
- `categories` (`category_id` PK)
- `products` (`prod_id` PK, `sku` UNIQUE, `category_id` FK)
- `inventory_logs` (`log_id` PK, `prod_id` FK)
- `orders` (`order_id` PK, `cust_id` FK)
- `order_items` (`item_id` PK, `order_id` FK, `prod_id` FK, historical unit `price`)
- `payments` (`payment_id` PK, `order_id` FK)
- `recommendation_logs` (`rec_id` PK, `cust_id` FK, `prod_id` FK)
- `product_interactions` (`interaction_id` PK, `cust_id` FK, `prod_id` FK)
