-- seed.sql
-- داده اولیه نمونه — فقط داده، نه منطق

-- پروژه نمونه «دمو»
INSERT INTO projects (name, business_info, ai_filter_prompt, ai_reply_prompt, search_terms, post_mode, scrape_interval_hours)
VALUES (
    'دمو',
    '{"name": "دمو", "industry": "تکنولوژی", "value_proposition": "ابزار اتوماشن مارکتینگ توئیتر", "brand_tone": "حرفه‌ای و دوستانه"}'::jsonb,
    'توئیت‌هایی را پیدا کن که درباره مارکتینگ، رشد کسب‌وکار، یا ابزارهای اتوماسیون صحبت می‌کنند و نیاز به پاسخ مفید دارند.',
    'یک ریپلای کوتاه و جذاب بنویس که ارزش پیشنهادی ابزار ما را نشان دهد و یک CTA (دعوت به اقدام) مناسب اضافه کن. ریپلای حداکثر ۲۸۰ کاراکتر باشد.',
    '{"marketing", "growth hacking"}'::text[],
    'manual',
    4
);

-- Actor نمونه برای پروژه دمو
INSERT INTO apify_actors (project_id, actor_id, label, priority, monthly_budget_usd, usage_reset_date)
SELECT
    id,
    'apidojo~twitter-scraper-lite',
    'اسکرپر اصلی',
    1,
    5.00,
    CURRENT_DATE + INTERVAL '1 month'
FROM projects WHERE name = 'دمو';

-- رکوردهای cron_health برای هر جاب
INSERT INTO cron_health (job_name, status)
VALUES
    ('scrape-trigger', 'idle'),
    ('scrape-results', 'idle'),
    ('ai-filter', 'idle'),
    ('ai-reply-generator', 'idle'),
    ('dispatch-telegram', 'idle'),
    ('cleanup-rejected', 'idle');
