-- 0007_create_apify_usage_log.sql
-- ساخت جدول apify_usage_log — لاگ مصرف هر اجرای Apify

CREATE TABLE apify_usage_log (
    id                  uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    apify_actor_id      uuid            NOT NULL REFERENCES apify_actors(id) ON DELETE CASCADE,
    project_id          uuid            NOT NULL REFERENCES projects(id),
    run_id              text            NOT NULL,
    cost_usd            numeric(10,4)    NOT NULL,
    items_scraped       int,
    status              text            NOT NULL,
    started_at          timestamptz     NOT NULL DEFAULT now(),
    finished_at         timestamptz
);

-- کامنت‌ها
COMMENT ON TABLE apify_usage_log IS 'لاگ مصرف هر اجرای Apify برای مدیریت بودجه';
COMMENT ON COLUMN apify_usage_log.run_id IS 'شناسه اجرا در Apify';
COMMENT ON COLUMN apify_usage_log.cost_usd IS 'هزینه این اجرا (دلار)';
COMMENT ON COLUMN apify_usage_log.items_scraped IS 'تعداد توئیت‌های دریافت‌شده';
