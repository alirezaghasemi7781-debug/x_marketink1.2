-- 0012_setup_cron_jobs.sql
-- زمان‌بندی pg_cron برای اجرای دوره‌ای Edge Functions
-- از net.http_post برای فراخوانی Edge Functions استفاده می‌شود

-- ⚠️ نکته مهم: قبل از اجرا، مقادیر زیر را جایگزین کنید:
-- {PROJECT_REF} → شناسه واقعی پروژه Supabase (مثلاً abcdefghijklm)
-- {SUPABASE_ANON_KEY} → کلید anon واقعی پروژه
-- یا از vault.decrypted_secrets استفاده کنید

-- === جاب ۱: scrape-trigger — هر ۴ ساعت ===
SELECT cron.schedule(
    'scrape-trigger',
    '0 */4 * * *',
    $$
    SELECT net.http_post(
        url := 'https://{PROJECT_REF}.supabase.co/functions/v1/scrape-trigger',
        headers := jsonb_build_object(
            'Authorization', 'Bearer {SUPABASE_ANON_KEY}',
            'Content-Type', 'application/json'
        ),
        body := '{}'::jsonb
    );
    $$
);

-- === جاب ۲: scrape-results — هر ۲ دقیقه ===
SELECT cron.schedule(
    'scrape-results',
    '*/2 * * * *',
    $$
    SELECT net.http_post(
        url := 'https://{PROJECT_REF}.supabase.co/functions/v1/scrape-results',
        headers := jsonb_build_object(
            'Authorization', 'Bearer {SUPABASE_ANON_KEY}',
            'Content-Type', 'application/json'
        ),
        body := '{}'::jsonb
    );
    $$
);

-- === جاب ۳: ai-filter — هر ۱ دقیقه ===
SELECT cron.schedule(
    'ai-filter',
    '* * * * *',
    $$
    SELECT net.http_post(
        url := 'https://{PROJECT_REF}.supabase.co/functions/v1/ai-filter',
        headers := jsonb_build_object(
            'Authorization', 'Bearer {SUPABASE_ANON_KEY}',
            'Content-Type', 'application/json'
        ),
        body := '{}'::jsonb
    );
    $$
);

-- === جاب ۴: ai-reply-generator — هر ۱ دقیقه ===
SELECT cron.schedule(
    'ai-reply-generator',
    '* * * * *',
    $$
    SELECT net.http_post(
        url := 'https://{PROJECT_REF}.supabase.co/functions/v1/ai-reply-generator',
        headers := jsonb_build_object(
            'Authorization', 'Bearer {SUPABASE_ANON_KEY}',
            'Content-Type', 'application/json'
        ),
        body := '{}'::jsonb
    );
    $$
);

-- === جاب ۵: dispatch-telegram — هر ۱ دقیقه ===
SELECT cron.schedule(
    'dispatch-telegram',
    '* * * * *',
    $$
    SELECT net.http_post(
        url := 'https://{PROJECT_REF}.supabase.co/functions/v1/dispatch-telegram',
        headers := jsonb_build_object(
            'Authorization', 'Bearer {SUPABASE_ANON_KEY}',
            'Content-Type', 'application/json'
        ),
        body := '{}'::jsonb
    );
    $$
);

-- === جاب ۶: cleanup-rejected — روزانه ۰۰:۰۰ UTC ===
SELECT cron.schedule(
    'cleanup-rejected',
    '0 0 * * *',
    $$
    SELECT net.http_post(
        url := 'https://{PROJECT_REF}.supabase.co/functions/v1/cleanup-rejected',
        headers := jsonb_build_object(
            'Authorization', 'Bearer {SUPABASE_ANON_KEY}',
            'Content-Type', 'application/json'
        ),
        body := '{}'::jsonb
    );
    $$
);
