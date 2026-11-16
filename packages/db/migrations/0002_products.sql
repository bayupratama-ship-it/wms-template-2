-- =============================================================
-- WMS v2 — migrasi 0002_products
-- Target: PostgreSQL 14+ · forward-only (0001 sudah dirilis & beku)
-- Isi: MASTER DATA untuk menu master_products — satuan (uom) & produk (product).
-- Data awal (menu, role, RBAC, daftar UOM) ada di seed/seed.sql (idempoten).
-- =============================================================

-- Pelacakan stok per produk: tanpa pelacakan, per batch/lot, atau per nomor seri.
CREATE TYPE product_traceability AS ENUM ('NONE', 'BATCH', 'SERIAL');

-- Satuan dasar (PCS, KG, ...). Dirujuk product.uom_id. `code` = kunci stabil yang dipakai API/FE.
CREATE TABLE uom (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code       VARCHAR(20) NOT NULL UNIQUE,
    name       VARCHAR(60) NOT NULL,
    is_active  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Product ID tampil (code) dibuat otomatis oleh DB: PRD-000001, PRD-000002, ...
-- (lebih dari 6 digit tetap utuh, mis. PRD-1000000 — lpad tidak memotong).
CREATE SEQUENCE product_code_seq;
CREATE OR REPLACE FUNCTION next_product_code()
RETURNS VARCHAR AS $$
  SELECT 'PRD-' || lpad(n::text, GREATEST(6, length(n::text)), '0')
  FROM nextval('product_code_seq') AS n;
$$ LANGUAGE sql;

CREATE TABLE product (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),       -- id internal (FK dari tabel lain)
    code         VARCHAR(30) NOT NULL UNIQUE DEFAULT next_product_code(), -- Product ID untuk manusia/label
    name         VARCHAR(150) NOT NULL,
    description  TEXT,
    -- Hanya URL gambar yang disimpan; file-nya di penyimpanan file (lihat FileStorage, UPLOAD_DIR).
    picture_url  VARCHAR(500),
    uom_id       UUID NOT NULL REFERENCES uom(id) ON DELETE RESTRICT,
    traceability product_traceability NOT NULL DEFAULT 'NONE',
    barcode      VARCHAR(64) UNIQUE,                               -- opsional; NULL boleh banyak
    created_by   UUID REFERENCES app_user(id) ON DELETE RESTRICT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_product_updated BEFORE UPDATE ON product
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX idx_product_uom ON product(uom_id);

-- Registri versi app — WAJIB baris terakhir setiap skrip migrasi.
INSERT INTO schema_migration(version, description) VALUES ('0002', 'master data: uom, product');
