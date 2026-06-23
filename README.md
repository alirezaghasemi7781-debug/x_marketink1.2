# TweetHunter 🐦

ابزار اتوماسیون مارکتینگ توئیتر مبتنی بر هوش مصنوعی — کلمات کلیدی تعریف می‌شوند، توئیت‌های مرتبط خودکار اسکرپ و با AI فیلتر می‌شوند، ریپلای‌های جذاب با CTA تولید می‌شوند و از طریق ربات تلگرام به‌صورت متن قابل‌کپی + لینک توئیت اصلی تحویل داده می‌شوند تا کاربر دستی در توئیتر پست کند. حالت خودکار (API) فقط برای توئیت‌هایی که اکانت پروژه را mention/quote کرده‌اند فعال است (قانون جدید X، فوریه ۲۰۲۶).

---

## 📋 پیش‌نیازها

| ابزار/سرویس | کاربرد | لینک |
|---|---|---|
| **Supabase CLI** | اجرای محلی دیتابیس و Edge Functions | https://supabase.com/docs/guides/cli |
| **Deno** (نسخه ۱.۳۸+) | اجرای Edge Functions | https://deno.com/ |
| **Docker Desktop** | پشتوانه Supabase محلی | https://www.docker.com/ |
| **Node.js** (نسخه ۱۸+) | اسکریپت‌های npm | https://nodejs.org/ |
| حساب **Apify** + توکن API | اسکرپ توئیتر (Actor `apidojo/twitter-scraper-lite`) | https://apify.com/ |
| کلید **OpenAI API** | فیلتر و تولید ریپلای | https://platform.openai.com/ |
| حساب توسعه‌دهنده **X/Twitter** | پست خودکار در حالت auto (OAuth 2.0) | https://developer.twitter.com/ |
| **Telegram Bot Token** | تحویل پیام‌ها | https://t.me/BotFather |

---

## 🚀 راه‌اندازی محلی

```bash
# ۱. نصب وابستگی‌ها
npm install

# ۲. ورود به Supabase
supabase login

# ۳. راه‌اندازی پروژه محلی (Docker باید در حال اجرا باشد)
supabase init      # فقط اولین بار
supabase start     # اجرای کانتینرها

# ۴. اعمال مایگریشن‌ها + داده اولیه
supabase db reset

# ۵. اجرای Edge Functions در حالت watch
supabase functions serve --no-verify-jwt
```

پس از اجرا، آدرس‌های محلی:
- Supabase Studio: http://localhost:54323
- API: http://localhost:54321
- Edge Functions: http://localhost:54321/functions/v1/{نام‌تابع}

---

## 🔐 تنظیم Vault Secrets

کلیدها را از طریق **Supabase Studio → Database → Vault** یا SQL تنظیم کنید. مقادیر placeholder در `supabase/migrations/0011_create_vault_secrets.sql` قرار داده شده‌اند — مقادیر واقعی را جایگزین کنید.

### کلیدهای سراسری (shared)

| نام کلید در Vault | مقدار واقعی |
|---|---|
| `openai_api_key` | کلید API OpenAI |
| `telegram_bot_token` | توکن ربات تلگرام (از BotFather) |
| `twitter_client_id` | Client ID اپلیکیشن X |
| `twitter_client_secret` | Client Secret اپلیکیشن X |
| `twitter_refresh_token` | Refresh Token اولیه OAuth 2.0 |

### کلیدهای per-project (با پیشوند `project_{project_id}_`)

این کلیدها توسط Edge Function `manage-project-settings` (از محیط برنامه) ذخیره می‌شوند:

```
project_{id}_apify_token          → توکن Apify
project_{id}_openai_key           → کلید OpenAI (اختیاری، اگر per-project است)
project_{id}_telegram_token       → توکن ربات تلگرام
project_{id}_twitter_client_id    → Client ID توئیتر
project_{id}_twitter_client_secret → Client Secret توئیتر
project_{id}_twitter_access_token  → Access Token (پس از OAuth flow)
project_{id}_twitter_refresh_token → Refresh Token (پس از OAuth flow)
```

> ⚠️ **هیچ کلیدی در کد یا فایل env ذخیره نمی‌شود** — فقط در Vault.

---

## 🤖 تنظیم Telegram Webhook

```bash
# تنظیم webhook (نشانی تابع Edge Function خود را جایگزین کنید)
curl -s "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  -d "url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-webhook"

# بررسی وضعیت
curl -s "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
```

> در حالت محلی از ngrok یا tunnel مشابه برای دریافت webhook استفاده کنید.

---

## 🐦 تنظیم Twitter OAuth (حالت auto)

۱. در https://developer.twitter.com یک اپلیکیشن با **OAuth 2.0 PKCE** بسازید.
۲. این پارامترها را تنظیم کنید:
   - **Type:** Web App, Automated
   - **App permissions:** Read and Write
   - **Callback URI:** `https://<PROJECT_REF>.supabase.co/functions/v1/twitter-oauth-callback`
   - **Website URL:** آدرس پروژه شما
۳. `Client ID` و `Client Secret` را در Vault با کلیدهای `twitter_client_id` و `twitter_client_secret` ذخیره کنید.
۴. اکانت متصل در تنظیمات X باید علامت «Automated» داشته باشد (الزام قانونی ۲۰۲۶).

> حالت پیش‌فرض `manual` است و نیازی به OAuth ندارد.

---

## 🧪 تست دستی Edge Functions

```bash
# فعال‌سازی scrape برای همه پروژه‌ها (یا با project_id برای یک پروژه)
curl -X POST http://localhost:54321/functions/v1/scrape-trigger \
  -H "Authorization: Bearer $ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{}'

# یک پروژه خاص
curl -X POST http://localhost:54321/functions/v1/scrape-trigger \
  -H "Authorization: Bearer $ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"project_id":"<UUID>"}'

# poll نتایج اسکرپ
curl -X POST http://localhost:54321/functions/v1/scrape-results \
  -H "Authorization: Bearer $ANON_KEY"

# فیلتر AI
curl -X POST http://localhost:54321/functions/v1/ai-filter \
  -H "Authorization: Bearer $ANON_KEY"

# تولید ریپلای
curl -X POST http://localhost:54321/functions/v1/ai-reply-generator \
  -H "Authorization: Bearer $ANON_KEY"

# تحویل به تلگرام
curl -X POST http://localhost:54321/functions/v1/dispatch-telegram \
  -H "Authorization: Bearer $ANON_KEY"

# پاکسازی روزانه
curl -X POST http://localhost:54321/functions/v1/cleanup-rejected \
  -H "Authorization: Bearer $ANON_KEY"

# twitter-post (فقط حالت auto — از dispatch-telegram صدا زده می‌شود)
curl -X POST http://localhost:54321/functions/v1/twitter-post \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"reply_id":"<UUID>"}'

# manage-project-settings (نیازمند JWT کاربر)
curl -X POST http://localhost:54321/functions/v1/manage-project-settings \
  -H "Authorization: Bearer <USER_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"action":"get_key_status","project_id":"<UUID>"}'
```

> متغیرهای محیطی: `$ANON_KEY`، `$SERVICE_ROLE_KEY` و `$USER_JWT` را از Supabase Studio بگیرید.

---

## 🗂 ساختار پروژه

```
X-app/
├── Docs/                       # مستندات معماری و تسک‌ها
├── supabase/
│   ├── config.toml             # تنظیمات Supabase CLI
│   ├── migrations/             # مایگریشن‌های SQL (۰۰۰۱-۰۰۱۳)
│   ├── functions/              # Edge Functions (Deno)
│   │   ├── _shared/            # کلاینت‌های مشترک
│   │   └── <function>/index.ts
│   └── seed.sql                # داده اولیه
├── deno.json
├── package.json
└── .gitignore
```

---

## ⚙️ جریان داده

```
pg_cron → scrape-trigger → Apify
              ↓
        scrape-results → scraped_tweets (status=new)
              ↓
           ai-filter → approved | rejected
              ↓
     ai-reply-generator → generated_replies (status=queued)
              ↓
      dispatch-telegram
         ├── manual → ربات تلگرام (متن قابل‌کپی + لینک)
         └── auto → twitter-post (فقط mention/quote) → X API
```

---

## ⚖️ نکات قانونی (۲۰۲۶)

- **حالت پیش‌فرض manual** — کاربر متن را از تلگرام کپی کرده و خودش دستی در توئیتر پست می‌کند. این حالت هیچ محدودیتی ندارد.
- **حالت auto** فقط برای توئیت‌هایی که اکانت پروژه را @mention یا quote کرده‌اند فعال است (قانون X از ۲۳ فوریه ۲۰۲۶).
- حداکثر ۱ ریپلای به هر تعامل — هیچ ریپلای تکراری به همان توئیت.

---

## 📜 لایسنس

این پروژه خصوصی است. © 2026 TweetHunter.
