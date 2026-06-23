-- 0001_create_extensions.sql
-- فعال‌سازی اکستنشن‌های مورد نیاز پروژه TweetHunter
-- این مایگریشن فقط اکستنشن‌ها را فعال می‌کند — هیچ جدولی نمی‌سازد.

-- pg_cron: زمان‌بندی درون‌دیتابیس (برای اجرای دوره‌ای Edge Functions)
CREATE EXTENSION IF NOT EXISTS pg_cron SCHEMA extensions;

-- pg_net: HTTP requests از Postgres (برای فراخوانی Edge Functions توسط pg_cron)
CREATE EXTENSION IF NOT EXISTS pg_net SCHEMA extensions;

-- pgmq: صف پیام Postgres (مدیریت صف reply_queue و scrape_queue)
CREATE EXTENSION IF NOT EXISTS pgmq SCHEMA extensions;

-- pgcrypto: تولید UUID تصادفی (gen_random_uuid)
CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA extensions;
