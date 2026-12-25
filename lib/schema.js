/** Raise this whenever the tables below change. */
export const SCHEMA_VERSION = '2'

export const schema = `
SELECT pg_advisory_xact_lock(7421);
CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE IF NOT EXISTS admin (id int PRIMARY KEY CHECK (id = 1), shop text NOT NULL, username text NOT NULL, pass_hash text NOT NULL, token_version int NOT NULL DEFAULT 1);
ALTER TABLE admin ADD COLUMN IF NOT EXISTS phone text NOT NULL DEFAULT '';
ALTER TABLE admin ADD COLUMN IF NOT EXISTS address text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS categories (id serial PRIMARY KEY, name text NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS categories_name ON categories (lower(name));
CREATE TABLE IF NOT EXISTS products (id serial PRIMARY KEY, name text NOT NULL, category text NOT NULL, max_discount int NOT NULL DEFAULT 0, stitch_price int NOT NULL DEFAULT 0, tailor_cost int NOT NULL DEFAULT 0, photo text, photo_version int NOT NULL DEFAULT 0, archived boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS variants (id serial PRIMARY KEY, product_id int NOT NULL REFERENCES products(id), label text NOT NULL, cost int NOT NULL, price int NOT NULL, stock int NOT NULL DEFAULT 0, archived boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS customers (id serial PRIMARY KEY, name text NOT NULL, phone text NOT NULL, username text NOT NULL, pass_hash text NOT NULL, default_password boolean NOT NULL DEFAULT true, token_version int NOT NULL DEFAULT 1, link_token text, created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS customers_username ON customers (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS customers_link ON customers (link_token);
CREATE TABLE IF NOT EXISTS sales (id serial PRIMARY KEY, customer_id int NOT NULL REFERENCES customers(id), created_at timestamptz NOT NULL DEFAULT now(), due_date text NOT NULL DEFAULT '', status text NOT NULL, total int NOT NULL, request_id text NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS sale_items (id serial PRIMARY KEY, sale_id int NOT NULL REFERENCES sales(id) ON DELETE CASCADE, product_id int NOT NULL, variant_id int NOT NULL, name text NOT NULL, label text NOT NULL, qty int NOT NULL, stitched boolean NOT NULL, price int NOT NULL, stitch_price int NOT NULL, discount_pct int NOT NULL, discount int NOT NULL, cost int NOT NULL, tailor_cost int NOT NULL, total int NOT NULL);
CREATE TABLE IF NOT EXISTS payments (id serial PRIMARY KEY, customer_id int NOT NULL REFERENCES customers(id), sale_id int REFERENCES sales(id) ON DELETE CASCADE, amount int NOT NULL CHECK (amount <> 0), method text NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), request_id text NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS attempts (key text PRIMARY KEY, count int NOT NULL, reset_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS sales_customer ON sales (customer_id);
CREATE INDEX IF NOT EXISTS items_sale ON sale_items (sale_id);
CREATE INDEX IF NOT EXISTS items_product ON sale_items (product_id);
CREATE INDEX IF NOT EXISTS payments_customer ON payments (customer_id);
CREATE INDEX IF NOT EXISTS payments_sale ON payments (sale_id);
CREATE INDEX IF NOT EXISTS variants_product ON variants (product_id);
`
