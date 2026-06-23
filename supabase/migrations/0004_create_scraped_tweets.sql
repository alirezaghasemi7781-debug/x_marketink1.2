-- 0004_create_scraped_tweets.sql
-- ساخت جدول scraped_tweets — توئیت‌های خام دریافت‌شده از اسکرپر

CREATE TABLE scraped_tweets (
    id                  uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id          uuid            NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    apify_actor_id      uuid            REFERENCES apify_actors(id),
    tweet_id            text            NOT NULL,
    tweet_url           text            NOT NULL,
    text                text            NOT NULL,
    author_username     text            NOT NULL,
    author_id           text,
    author_followers    int,
    created_at_tweet     timestamptz,
    lang                text,
    like_count          int             DEFAULT 0,
    retweet_count       int             DEFAULT 0,
    reply_count         int             DEFAULT 0,
    quote_count         int             DEFAULT 0,
    bookmark_count      int             DEFAULT 0,
    is_reply            boolean         DEFAULT false,
    is_quote            boolean         DEFAULT false,
    is_retweet          boolean         DEFAULT false,
    quote_id            text,
    tweet_source        text,
    raw_data            jsonb           DEFAULT '{}',
    status              text            NOT NULL DEFAULT 'new'
        CHECK (status IN ('new', 'filtering', 'approved', 'rejected', 'reply_generated', 'dispatched', 'posted', 'failed')),
    scraped_at          timestamptz     NOT NULL DEFAULT now()
);

-- جلوگیری از توئیت تکراری
CREATE UNIQUE INDEX idx_scraped_tweets_unique ON scraped_tweets (project_id, tweet_id);

-- ایندکس کوئری فیلتر
CREATE INDEX idx_scraped_tweets_project_status ON scraped_tweets (project_id, status);

-- ایندکس مرتب‌سازی زمانی
CREATE INDEX idx_scraped_tweets_scraped_at ON scraped_tweets (scraped_at DESC);

-- کامنت‌ها
COMMENT ON TABLE scraped_tweets IS 'توئیت‌های خام دریافت‌شده از اسکرپر';
COMMENT ON COLUMN scraped_tweets.tweet_id IS 'شناسه توئیت در X (فیلد id از Apify output)';
COMMENT ON COLUMN scraped_tweets.tweet_url IS 'لینک مستقیم توئیت (فیلد url از Apify output)';
COMMENT ON COLUMN scraped_tweets.author_username IS 'هندل نویسنده (فیلد author.userName — camelCase)';
COMMENT ON COLUMN scraped_tweets.author_id IS 'شناسه نویسنده در X (فیلد author.id)';
COMMENT ON COLUMN scraped_tweets.author_followers IS 'تعداد فالوور نویسنده (فیلد author.followers)';
COMMENT ON COLUMN scraped_tweets.created_at_tweet IS 'زمان پست توئیت (فرمت: Fri Nov 24 17:49:36 +0000 2023)';
COMMENT ON COLUMN scraped_tweets.quote_id IS 'شناسه توئیت quote‌شده (فقط اگر isQuote=true)';
COMMENT ON COLUMN scraped_tweets.tweet_source IS 'کلاینت پست‌کننده (فیلد source: از Apify — نام فیلد با کولن)';
COMMENT ON COLUMN scraped_tweets.raw_data IS 'کل داده خام (ApifyDatasetItem)';
COMMENT ON COLUMN scraped_tweets.status IS 'وضعیت پردازش';
