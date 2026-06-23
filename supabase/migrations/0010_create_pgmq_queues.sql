-- 0010_create_pgmq_queues.sql
-- ساخت صف‌های pgmq — مدیریت صف ریپلای‌ها و پردازش‌ها

-- صف اسکرپ: استفاده برای مدیریت اجرای اسکرپرها
SELECT pgmq.create('scrape_queue');

-- صف ریپلای: استفاده برای مدیریت ریپلای‌های در انتظار تحویل
SELECT pgmq.create('reply_queue');

-- کامنت
COMMENT ON SCHEMA pgmq IS 'صف پیام Postgres — مدیریت صف‌های scrape_queue و reply_queue';
