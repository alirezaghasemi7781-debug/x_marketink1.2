-- 0011_create_vault_secrets.sql
-- تعریف کلیدهای Vault — مقادیر placeholder
-- کاربر باید مقادیر واقعی را از Supabase Dashboard تنظیم کند

-- کلید OpenAI API
SELECT vault.create_secret('openai_api_key_placeholder', 'openai_api_key', 'OpenAI API Key — مقدار واقعی را از Dashboard تنظیم کنید');

-- توکن ربات تلگرام
SELECT vault.create_secret('telegram_bot_token_placeholder', 'telegram_bot_token', 'Telegram Bot Token — مقدار واقعی را از Dashboard تنظیم کنید');

-- کلاینت ID توئیتر (OAuth)
SELECT vault.create_secret('twitter_client_id_placeholder', 'twitter_client_id', 'Twitter OAuth Client ID — مقدار واقعی را از Dashboard تنظیم کنید');

-- کلاینت سکرت توئیتر (OAuth)
SELECT vault.create_secret('twitter_client_secret_placeholder', 'twitter_client_secret', 'Twitter OAuth Client Secret — مقدار واقعی را از Dashboard تنظیم کنید');

-- توکن رفرش توئیتر (per project — در جدول projects ذخیره می‌شود)
SELECT vault.create_secret('twitter_refresh_token_placeholder', 'twitter_refresh_token', 'Twitter OAuth Refresh Token — مقدار واقعی را از Dashboard تنظیم کنید');
