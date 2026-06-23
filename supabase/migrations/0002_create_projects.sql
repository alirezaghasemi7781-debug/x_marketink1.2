-- 0002_create_projects.sql
-- ساخت جدول projects — هر پروژه مارکتینگ یک کسب‌وکار با تنظیمات مستقل

-- تابع trigger برای آپدیت خودکار updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- جدول اصلی پروژه‌ها
CREATE TABLE projects (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    name            text        NOT NULL,
    business_info   jsonb       NOT NULL,
    ai_filter_prompt  text       NOT NULL,
    ai_reply_prompt  text        NOT NULL,
    search_terms    text[]      NOT NULL DEFAULT '{}',
    twitter_handle  text        UNIQUE,
    twitter_user_id text,
    post_mode       text        NOT NULL DEFAULT 'manual' CHECK (post_mode IN ('manual', 'auto')),
    scrape_interval_hours int   NOT NULL DEFAULT 4,
    is_active       boolean     NOT NULL DEFAULT true,
    telegram_chat_id text,
    has_keys        boolean     NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

-- trigger آپدیت خودکار updated_at
CREATE TRIGGER projects_updated_at
    BEFORE UPDATE ON projects
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- کامنت‌ها برای مستندسازی
COMMENT ON TABLE projects IS 'پروژه‌های مارکتینگ — هر کسب‌وکار با تنظیمات مستقل';
COMMENT ON COLUMN projects.business_info IS 'اطلاعات کسب‌وکار (نام، صنعت، ارزش‌پیشنهادی، لحن برند)';
COMMENT ON COLUMN projects.ai_filter_prompt IS 'دستورالعمل هوش مصنوعی برای فیلتر تطبیق';
COMMENT ON COLUMN projects.ai_reply_prompt IS 'دستورالعمل هوش مصنوعی برای تولید ریپلای';
COMMENT ON COLUMN projects.search_terms IS 'کلمات کلیدی برای اسکرپ';
COMMENT ON COLUMN projects.twitter_handle IS 'هندل اکانت توئیتر پروژه (برای تشخیص mention/quote)';
COMMENT ON COLUMN projects.twitter_user_id IS 'شناسه کاربر توئیتر (از API گرفته می‌شود)';
COMMENT ON COLUMN projects.post_mode IS 'حالت پست: manual (دستی) یا auto (خودکار — فقط mention/quote)';
COMMENT ON COLUMN projects.scrape_interval_hours IS 'فاصله هر دور اسکرپ (ساعت)';
COMMENT ON COLUMN projects.telegram_chat_id IS 'چت آیدی تلگرام کاربر برای تحویل';
COMMENT ON COLUMN projects.has_keys IS 'آیا کلیدهای سرویس‌ها در Vault تنظیم شده‌اند';
