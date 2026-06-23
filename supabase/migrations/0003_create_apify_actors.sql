-- 0003_create_apify_actors.sql
-- ساخت جدول apify_actors — APIهای Apify لینک‌شده به هر پروژه

CREATE TABLE apify_actors (
    id                      uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id              uuid            NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    actor_id                text            NOT NULL,
    vault_key               text,
    label                   text            NOT NULL,
    priority                int             NOT NULL DEFAULT 1,
    monthly_budget_usd      numeric(10,2)   NOT NULL DEFAULT 5.00,
    current_month_usage_usd numeric(10,2)   NOT NULL DEFAULT 0.00,
    usage_reset_date       date            NOT NULL DEFAULT (CURRENT_DATE),
    is_active               boolean         NOT NULL DEFAULT true,
    last_run_at             timestamptz,
    created_at              timestamptz     NOT NULL DEFAULT now()
);

-- ایندکس برای انتخاب Actor با اولویت بالا
CREATE INDEX idx_apify_actors_project_priority ON apify_actors (project_id, priority ASC);

-- کامنت‌ها
COMMENT ON TABLE apify_actors IS 'APIهای Apify لینک‌شده به هر پروژه — یک پروژه می‌تواند چند Actor داشته باشد';
COMMENT ON COLUMN apify_actors.actor_id IS 'شناسه Actor در Apify (مثلاً apidojo~twitter-scraper-lite)';
COMMENT ON COLUMN apify_actors.vault_key IS 'نام کلید Vault برای توکن Apify — توکن واقعی در Vault ذخیره می‌شود';
COMMENT ON COLUMN apify_actors.label IS 'نام نمایشی Actor';
COMMENT ON COLUMN apify_actors.priority IS 'ترتیب استفاده (۱ = اولویت بالا)';
COMMENT ON COLUMN apify_actors.monthly_budget_usd IS 'سقف ماهانه دلاری';
COMMENT ON COLUMN apify_actors.current_month_usage_usd IS 'مصرف جاری ماه';
COMMENT ON COLUMN apify_actors.usage_reset_date IS 'تاریخ بازنشانی شمارنده ماهانه';
