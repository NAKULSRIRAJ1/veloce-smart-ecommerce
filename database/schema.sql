-- Smart E-Commerce Recommendation Engine
-- PostgreSQL / Supabase Normalized Relational Schema
-- Note: Django migrations manage schema creation automatically.
-- This SQL reference documents the exact tables, foreign keys, constraints, and indexes.

CREATE TABLE IF NOT EXISTS auth_users (
    id BIGSERIAL PRIMARY KEY,
    password VARCHAR(128) NOT NULL,
    last_login TIMESTAMPTZ NULL,
    is_superuser BOOLEAN NOT NULL DEFAULT FALSE,
    email VARCHAR(254) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'CUSTOMER',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_staff BOOLEAN NOT NULL DEFAULT FALSE,
    date_joined TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
    cust_id SERIAL PRIMARY KEY,
    user_id BIGINT NULL UNIQUE REFERENCES auth_users(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(254) NOT NULL UNIQUE,
    phone VARCHAR(30) NOT NULL DEFAULT '',
    city VARCHAR(100) NOT NULL DEFAULT '',
    preferred_language VARCHAR(10) NOT NULL DEFAULT 'en',
    voice_speed DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_customers_city ON customers(city);

CREATE TABLE IF NOT EXISTS categories (
    category_id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
    prod_id SERIAL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    sku VARCHAR(64) NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    category_id INTEGER NOT NULL REFERENCES categories(category_id) ON DELETE RESTRICT,
    image_url VARCHAR(500) NOT NULL DEFAULT '',
    rating NUMERIC(3, 2) NOT NULL DEFAULT 4.50,
    brand VARCHAR(120) NOT NULL DEFAULT '',
    specifications JSONB NOT NULL DEFAULT '{}'::jsonb,
    warranty_info VARCHAR(255) NOT NULL DEFAULT '',
    compatibility_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
    discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 90),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_cat_price ON products(category_id, price);
CREATE INDEX IF NOT EXISTS idx_products_stock ON products(stock);

CREATE TABLE IF NOT EXISTS inventory_logs (
    log_id SERIAL PRIMARY KEY,
    prod_id INTEGER NOT NULL REFERENCES products(prod_id) ON DELETE CASCADE,
    change_amount INTEGER NOT NULL,
    previous_stock INTEGER NOT NULL CHECK (previous_stock >= 0),
    new_stock INTEGER NOT NULL CHECK (new_stock >= 0),
    reason VARCHAR(40) NOT NULL,
    note VARCHAR(255) NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
    order_id SERIAL PRIMARY KEY,
    cust_id INTEGER NOT NULL REFERENCES customers(cust_id) ON DELETE RESTRICT,
    order_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    shipping_name VARCHAR(150) NOT NULL DEFAULT '',
    shipping_address TEXT NOT NULL DEFAULT '',
    shipping_city VARCHAR(100) NOT NULL DEFAULT '',
    shipping_phone VARCHAR(30) NOT NULL DEFAULT '',
    stock_deducted BOOLEAN NOT NULL DEFAULT FALSE,
    stock_restored BOOLEAN NOT NULL DEFAULT FALSE,
    is_sample BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_orders_cust_date ON orders(cust_id, order_date);
CREATE INDEX IF NOT EXISTS idx_orders_status_date ON orders(status, order_date);

CREATE TABLE IF NOT EXISTS order_items (
    item_id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    prod_id INTEGER NOT NULL REFERENCES products(prod_id) ON DELETE RESTRICT,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    price NUMERIC(12, 2) NOT NULL CHECK (price >= 0)
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items(prod_id);

CREATE TABLE IF NOT EXISTS payments (
    payment_id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(order_id) ON DELETE RESTRICT,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    method VARCHAR(20) NOT NULL DEFAULT 'CARD',
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    transaction_ref VARCHAR(100) NOT NULL DEFAULT '',
    is_sample BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_order_status ON payments(order_id, status);
CREATE INDEX IF NOT EXISTS idx_payments_method ON payments(method);

CREATE TABLE IF NOT EXISTS recommendation_logs (
    rec_id SERIAL PRIMARY KEY,
    cust_id INTEGER NULL REFERENCES customers(cust_id) ON DELETE CASCADE,
    prod_id INTEGER NOT NULL REFERENCES products(prod_id) ON DELETE CASCADE,
    algorithm_type VARCHAR(30) NOT NULL,
    score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    is_sample BOOLEAN NOT NULL DEFAULT FALSE,
    rec_date TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reclog_cust_algo ON recommendation_logs(cust_id, algorithm_type);
CREATE INDEX IF NOT EXISTS idx_reclog_date ON recommendation_logs(rec_date);

CREATE TABLE IF NOT EXISTS product_interactions (
    interaction_id SERIAL PRIMARY KEY,
    cust_id INTEGER NOT NULL REFERENCES customers(cust_id) ON DELETE CASCADE,
    prod_id INTEGER NOT NULL REFERENCES products(prod_id) ON DELETE CASCADE,
    interaction_type VARCHAR(20) NOT NULL,
    is_sample BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inter_cust_prod ON product_interactions(cust_id, prod_id);
CREATE INDEX IF NOT EXISTS idx_inter_type_date ON product_interactions(interaction_type, created_at);


-- AI Engine Tables (Shopping Assistant, Demand Forecasting, NLP Sentiment Reviews)

CREATE TABLE IF NOT EXISTS ai_assistant_sessions (
    session_id SERIAL PRIMARY KEY,
    cust_id INTEGER NULL REFERENCES customers(cust_id) ON DELETE CASCADE,
    session_key VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_assistant_messages (
    message_id SERIAL PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES ai_assistant_sessions(session_id) ON DELETE CASCADE,
    sender VARCHAR(20) NOT NULL,
    content TEXT NOT NULL,
    intent VARCHAR(40) NOT NULL DEFAULT '',
    referenced_products JSONB NOT NULL DEFAULT '[]'::jsonb,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_demand_forecasts (
    forecast_id SERIAL PRIMARY KEY,
    prod_id INTEGER NOT NULL REFERENCES products(prod_id) ON DELETE CASCADE,
    predicted_7d_units DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    predicted_30d_units DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    daily_velocity DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    historical_30d_units INTEGER NOT NULL DEFAULT 0,
    current_stock_snapshot INTEGER NOT NULL DEFAULT 0,
    projected_stockout_days DOUBLE PRECISION NULL,
    recommended_restock_qty INTEGER NOT NULL DEFAULT 0,
    shortage_risk VARCHAR(20) NOT NULL DEFAULT 'HEALTHY',
    trend_direction VARCHAR(20) NOT NULL DEFAULT 'STABLE',
    confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    insufficient_data BOOLEAN NOT NULL DEFAULT FALSE,
    explanation TEXT NOT NULL DEFAULT '',
    model_name VARCHAR(80) NOT NULL DEFAULT 'Ridge-Velocity-TimeSeries-v1',
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_forecast_prod_date ON ai_demand_forecasts(prod_id, generated_at);
CREATE INDEX IF NOT EXISTS idx_forecast_risk ON ai_demand_forecasts(shortage_risk);

CREATE TABLE IF NOT EXISTS product_reviews (
    review_id SERIAL PRIMARY KEY,
    prod_id INTEGER NOT NULL REFERENCES products(prod_id) ON DELETE CASCADE,
    cust_id INTEGER NOT NULL REFERENCES customers(cust_id) ON DELETE CASCADE,
    rating SMALLINT NOT NULL CHECK (rating >= 1 AND rating <= 5),
    title VARCHAR(180) NOT NULL DEFAULT '',
    comment TEXT NOT NULL,
    sentiment_label VARCHAR(20) NOT NULL,
    sentiment_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    key_phrases JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_sample BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reviews_prod_sent ON product_reviews(prod_id, sentiment_label);
CREATE INDEX IF NOT EXISTS idx_reviews_sent_date ON product_reviews(sentiment_label, created_at);
