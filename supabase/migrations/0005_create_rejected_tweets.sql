-- 0005_create_rejected_tweets.sql
-- ساخت جدول rejected_tweets — توئیت‌های رد‌شده با TTL ۲۴ ساعته

CREATE TABLE rejected_tweets (
    id                  uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id          uuid            NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    tweet_id            text            NOT NULL,
    rejection_reason    text            NOT NULL,
    rejected_at         timestamptz     NOT NULL DEFAULT now()
);

-- جلوگیری از تکرار
CREATE UNIQUE INDEX idx_rejected_tweets_unique ON rejected_tweets (project_id, tweet_id);

-- کامنت‌ها
COMMENT ON TABLE rejected_tweets IS 'توئیت‌های رد‌شده با TTL ۲۴ ساعته — pg_cron روزانه قدیمی‌ها را حذف می‌کند';
COMMENT ON COLUMN rejected_tweets.rejection_reason IS 'دلیل رد (خروجی AI filter)';
