-- 0006_create_generated_replies.sql
-- ساخت جدول generated_replies — ریپلای‌های تولیدشده توسط AI

CREATE TABLE generated_replies (
    id                      uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id              uuid            NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    scraped_tweet_id        uuid            NOT NULL REFERENCES scraped_tweets(id) ON DELETE CASCADE,
    reply_text              text            NOT NULL,
    cta_type                text,
    ai_confidence_score     numeric(3,2),
    ai_reasoning            text,
    status                  text            NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'dispatched', 'approved_by_user', 'rejected_by_user', 'posted', 'failed')),
    posted_tweet_id         text,
    created_at              timestamptz     NOT NULL DEFAULT now(),
    posted_at               timestamptz
);

-- ایندکس‌ها
CREATE INDEX idx_generated_replies_project_status ON generated_replies (project_id, status);
CREATE INDEX idx_generated_replies_scraped_tweet ON generated_replies (scraped_tweet_id);

-- کامنت‌ها
COMMENT ON TABLE generated_replies IS 'ریپلای‌های تولیدشده توسط AI';
COMMENT ON COLUMN generated_replies.reply_text IS 'متن ریپلای تولیدشده';
COMMENT ON COLUMN generated_replies.cta_type IS 'نوع CTA (لینک، سوال، دعوت)';
COMMENT ON COLUMN generated_replies.ai_confidence_score IS 'امتیاز اعتماد AI (۰ تا ۱)';
COMMENT ON COLUMN generated_replies.ai_reasoning IS 'توضیح AI برای چرایی این ریپلای';
COMMENT ON COLUMN generated_replies.posted_tweet_id IS 'شناسه توئیت پست‌شده در X (در صورت موفقیت)';
