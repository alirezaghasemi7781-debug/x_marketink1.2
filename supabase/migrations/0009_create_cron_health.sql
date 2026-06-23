-- 0009_create_cron_health.sql
-- ساخت جدول cron_health — مانیتورینگ سلامت زمان‌بندی‌ها (الگوی self-healing)

CREATE TABLE cron_health (
    id              uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    job_name        text            NOT NULL UNIQUE,
    last_run_at     timestamptz,
    last_success_at timestamptz,
    status          text            NOT NULL DEFAULT 'idle',
    error_message   text,
    retry_count     int             NOT NULL DEFAULT 0
);

-- کامنت‌ها
COMMENT ON TABLE cron_health IS 'مانیتورینگ سلامت زمان‌بندی‌ها — الگوی self-healing';
COMMENT ON COLUMN cron_health.job_name IS 'نام کرون جاب (مثلاً scrape-trigger, ai-filter)';
COMMENT ON COLUMN cron_health.status IS 'idle, running, success, failed';
COMMENT ON COLUMN cron_health.retry_count IS 'تعداد تلاش مجدد';
