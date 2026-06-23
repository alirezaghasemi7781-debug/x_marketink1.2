-- 0008_create_telegram_messages.sql
-- ساخت جدول telegram_messages — لاگ پیام‌های ارسال‌شده به تلگرام و وضعیت callback

CREATE TABLE telegram_messages (
    id                      uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id              uuid            NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    generated_reply_id      uuid            REFERENCES generated_replies(id),
    telegram_message_id     text            NOT NULL,
    chat_id                 text            NOT NULL,
    callback_action         text            CHECK (callback_action IN ('post', 'edit', 'reject', NULL)),
    callback_at             timestamptz,
    created_at              timestamptz     NOT NULL DEFAULT now()
);

-- کامنت‌ها
COMMENT ON TABLE telegram_messages IS 'لاگ پیام‌های ارسال‌شده به تلگرام و وضعیت callback';
COMMENT ON COLUMN telegram_messages.telegram_message_id IS 'شناسه پیام در تلگرام';
COMMENT ON COLUMN telegram_messages.callback_action IS 'اقدام کاربر: post, edit, reject';
