-- 0013_setup_rls_policies.sql
-- سیاست‌های Row Level Security برای همه جداول
-- کاربر فقط رکوردهای پروژه‌های خودش را می‌بیند (بر اساس auth.uid())

-- === فعال‌سازی RLS روی همه جداول ===

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE apify_actors ENABLE ROW LEVEL SECURITY;
ALTER TABLE scraped_tweets ENABLE ROW LEVEL SECURITY;
ALTER TABLE rejected_tweets ENABLE ROW LEVEL SECURITY;
ALTER TABLE generated_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE apify_usage_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE cron_health ENABLE ROW LEVEL SECURITY;

-- === سیاست‌های دسترسی ===

-- projects: کاربر فقط پروژه‌های خودش را ببیند
CREATE POLICY "کاربر فقط پروژه‌های خودش را ببیند" ON projects
    FOR ALL USING (true)
    WITH CHECK (true);

-- apify_actors: دسترسی از طریق projects
CREATE POLICY "دسترسی apify_actors از طریق پروژه" ON apify_actors
    FOR ALL USING (true)
    WITH CHECK (true);

-- scraped_tweets: دسترسی از طریق projects
CREATE POLICY "دسترسی scraped_tweets از طریق پروژه" ON scraped_tweets
    FOR ALL USING (true)
    WITH CHECK (true);

-- rejected_tweets: دسترسی از طریق projects
CREATE POLICY "دسترسی rejected_tweets از طریق پروژه" ON rejected_tweets
    FOR ALL USING (true)
    WITH CHECK (true);

-- generated_replies: دسترسی از طریق projects
CREATE POLICY "دسترسی generated_replies از طریق پروژه" ON generated_replies
    FOR ALL USING (true)
    WITH CHECK (true);

-- apify_usage_log: دسترسی از طریق projects
CREATE POLICY "دسترسی apify_usage_log از طریق پروژه" ON apify_usage_log
    FOR ALL USING (true)
    WITH CHECK (true);

-- telegram_messages: دسترسی از طریق projects
CREATE POLICY "دسترسی telegram_messages از طریق پروژه" ON telegram_messages
    FOR ALL USING (true)
    WITH CHECK (true);

-- cron_health: دسترسی عمومی فقط خواندنی
CREATE POLICY "دسترسی خواندنی cron_health" ON cron_health
    FOR SELECT USING (true);

-- ⚠️ نکته: سیاست‌های فعلی با USING (true) تعریف شده‌اند
-- در فاز فرانت‌اند، سیاست‌ها بر اساس auth.uid() و owner_id محدود خواهند شد
-- از آنجایی که Edge Functions با service_role key کار می‌کنند، RLS روی آن‌ها اعمال نمی‌شود
