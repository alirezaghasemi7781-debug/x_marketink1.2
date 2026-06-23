# ARCHITECTURE.md — لنگرگاه سیستمی

## نمای کلی جریان داده (Data Flow)

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          جریان اصلی سیستم                                │
│                                                                         │
│  pg_cron (هر N ساعت)                                                    │
│       │                                                                 │
│       ▼                                                                 │
│  Edge Function: scrape-trigger ──► Apify API (twitter-scraper-lite)     │
│       │                                      │                          │
│       │                                      ▼                          │
│       │                               Dataset (توئیت‌های خام)            │
│       │                                      │                          │
│       ▼                                      ▼                          │
│  جدول: scraped_tweets ◄──────── Edge Function: scrape-results          │
│       │                                                                 │
│       ▼                                                                 │
│  Edge Function: ai-filter ──► OpenAI API (Structured Output)            │
│       │                                      │                          │
│       ├──► [تطابق ندارد] ──► جدول: rejected_tweets (TTL 24h)           │
│       │                                                                 │
│       ├──► [تطابق دارد] ──► Edge Function: ai-reply-generator          │
│       │                          │                                      │
│       │                          ▼                                      │
│       │                     OpenAI API (ریپلای + CTA)                   │
│       │                          │                                      │
│       │                          ▼                                      │
│       │                     جدول: reply_queue (pgmq)                    │
│       │                          │                                      │
│       ▼                          ▼                                      │
│  Edge Function: dispatch-telegram ◄── pg_cron (هر ۱ دقیقه)              │
│       │                                                                 │
│       ├──► [حالت manual — پیش‌فرض]                                      │
│       │     Telegram Bot → متن قابل‌کپی + لینک توئیت اصلی                │
│       │     دکمه‌ها: [✅ پست کردم] [✏️ ویرایش] [❌ رد]                    │
│       │     کاربر متن را کپی می‌کند و خودش در توئیتر پست می‌کند           │
│       │                                                                 │
│       └──► [حالت auto — فقط mention/quote]                              │
│             Edge Function: twitter-post ──► X API v2                    │
│             (فقط اگر توئیت اکانت را mention/quote کرده باشد)              │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## اسکیمای دیتابیس (PostgreSQL / Supabase)

### جدول ۱: `projects`
هر پروژه مارکتینگ — یک کسب‌وکار با تنظیمات مستقل.

| فیلد | تایپ | محدودیت | توضیح |
|---|---|---|---|
| `id` | `uuid` | PK, default `gen_random_uuid()` | شناسه پروژه |
| `name` | `text` | NOT NULL | نام پروژه |
| `business_info` | `jsonb` | NOT NULL | اطلاعات کسب‌وکار (نام، صنعت، ارزش‌پیشنهادی، لحن برند) |
| `ai_filter_prompt` | `text` | NOT NULL | دستورالعمل هوش مصنوعی برای فیلتر تطبیق |
| `ai_reply_prompt` | `text` | NOT NULL | دستورالعمل هوش مصنوعی برای تولید ریپلای |
| `search_terms` | `text[]` | NOT NULL, DEFAULT `{}` | کلمات کلیدی برای اسکرپ |
| `twitter_handle` | `text` | UNIQUE | هندل اکانت توئیتر پروژه (برای تشخیص mention/quote) |
| `twitter_user_id` | `text` | | شناسه کاربر توئیتر (از API گرفته می‌شود) |
| `post_mode` | `text` | NOT NULL, DEFAULT `'manual'`, CHECK IN (`'manual'`, `'auto'`) | حالت پست: دستی یا خودکار |
| `scrape_interval_hours` | `int` | NOT NULL, DEFAULT `4` | فاصله هر دور اسکرپ (ساعت) |
| `is_active` | `boolean` | NOT NULL, DEFAULT `true` | پروژه فعال/غیرفعال |
| `telegram_chat_id` | `text` | | چت آیدی تلگرام کاربر برای تحویل |
| `has_keys` | `boolean` | NOT NULL, DEFAULT `false` | آیا کلیدهای سرویس‌ها (Apify, OpenAI, Telegram, Twitter) در Vault تنظیم شده‌اند |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | |

### جدول ۲: `apify_actors`
APIهای Apify لینک‌شده به هر پروژه. یک پروژه می‌تواند چند Actor داشته باشد.

| فیلد | تایپ | محدودیت | توضیح |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `project_id` | `uuid` | FK → `projects(id)` ON DELETE CASCADE | |
| `actor_id` | `text` | NOT NULL | شناسه Actor در Apify (مثلاً `apidojo~twitter-scraper-lite` — فرمت API با tilde) |
| `api_token` | `text` | | توکن Apify (در عمل از Vault خوانده می‌شود؛ این فیلد فقط مرجع است) |
| `label` | `text` | NOT NULL | نام نمایشی (مثلاً «اسکرپر اصلی») |
| `priority` | `int` | NOT NULL, DEFAULT `1` | ترتیب استفاده (۱ = اولویت بالا) |
| `monthly_budget_usd` | `numeric(10,2)` | NOT NULL, DEFAULT `5.00` | سقف ماهانه دلاری |
| `current_month_usage_usd` | `numeric(10,2)` | NOT NULL, DEFAULT `0.00` | مصرف جاری ماه |
| `usage_reset_date` | `date` | NOT NULL | تاریخ بازنشانی شمارنده ماهانه |
| `is_active` | `boolean` | NOT NULL, DEFAULT `true` | |
| `last_run_at` | `timestamptz` | | زمان آخرین اجرا |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | |

**ایندکس:** `(project_id, priority ASC)`

### جدول ۳: `scraped_tweets`
توئیت‌های خام دریافت‌شده از اسکرپر.

| فیلد | تایپ | محدودیت | توضیح |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `project_id` | `uuid` | FK → `projects(id)` ON DELETE CASCADE | |
| `apify_actor_id` | `uuid` | FK → `apify_actors(id)` | کدام Actor این توئیت را آورده |
| `tweet_id` | `text` | NOT NULL | شناسه توئیت در X (فیلد `id` از Apify output) |
| `tweet_url` | `text` | NOT NULL | لینک مستقیم توئیت (فیلد `url` از Apify output) |
| `text` | `text` | NOT NULL | متن توئیت (فیلد `text`) |
| `author_username` | `text` | NOT NULL | هندل نویسنده (فیلد `author.userName` — دقت: camelCase) |
| `author_id` | `text` | | شناسه نویسنده در X (فیلد `author.id`) |
| `author_followers` | `int` | | تعداد فالوور نویسنده (فیلد `author.followers`) |
| `created_at_tweet` | `timestamptz` | | زمان پست توئیت (فیلد `createdAt` — فرمت: "Fri Nov 24 17:49:36 +0000 2023") |
| `lang` | `text` | | زبان توئیت (فیلد `lang` — کد ISO 639-1) |
| `like_count` | `int` | DEFAULT `0` | فیلد `likeCount` |
| `retweet_count` | `int` | DEFAULT `0` | فیلد `retweetCount` |
| `reply_count` | `int` | DEFAULT `0` | فیلد `replyCount` |
| `quote_count` | `int` | DEFAULT `0` | فیلد `quoteCount` |
| `bookmark_count` | `int` | DEFAULT `0` | فیلد `bookmarkCount` |
| `is_reply` | `boolean` | DEFAULT `false` | فیلد `isReply` |
| `is_quote` | `boolean` | DEFAULT `false` | فیلد `isQuote` |
| `is_retweet` | `boolean` | DEFAULT `false` | فیلد `isRetweet` |
| `quote_id` | `text` | | شناسه توئیت quote‌شده (فیلد `quoteId` — فقط اگر isQuote=true) |
| `tweet_source` | `text` | | کلاینت پست‌کننده (فیلد `source:` — دقت: با کولن در نام فیلد) |
| `raw_data` | `jsonb` | | کل داده خام (کل ApifyDatasetItem) |
| `status` | `text` | NOT NULL, DEFAULT `'new'`, CHECK IN (`'new'`, `'filtering'`, `'approved'`, `'rejected'`, `'reply_generated'`, `'dispatched'`, `'posted'`, `'failed'`) | وضعیت پردازش |
| `scraped_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | زمان دریافت از اسکرپر |

**ایندکس‌ها:**
- `UNIQUE (project_id, tweet_id)` — جلوگیری از توئیت تکراری
- `(project_id, status)` — کوئری‌های فیلتر
- `(scraped_at DESC)` — مرتب‌سازی زمانی

### جدول ۴: `rejected_tweets`
توئیت‌های رد‌شده با TTL ۲۴ ساعته برای جلوگیری از پردازش مجدد.

| فیلد | تایپ | محدودیت | توضیح |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `project_id` | `uuid` | FK → `projects(id)` ON DELETE CASCADE | |
| `tweet_id` | `text` | NOT NULL | شناسه توئیت |
| `rejection_reason` | `text` | NOT NULL | دلیل رد (خروج AI filter) |
| `rejected_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | زمان رد |

**ایندکس:** `UNIQUE (project_id, tweet_id)`
**TTL:** یک `pg_cron` روزانه رکوردهای قدیمی‌تر از ۲۴ ساعت را حذف می‌کند.

### جدول ۵: `generated_replies`
ریپلای‌های تولیدشده توسط AI.

| فیلد | تایپ | محدودیت | توضیح |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `project_id` | `uuid` | FK → `projects(id)` ON DELETE CASCADE | |
| `scraped_tweet_id` | `uuid` | FK → `scraped_tweets(id)` ON DELETE CASCADE | |
| `reply_text` | `text` | NOT NULL | متن ریپلای تولیدشده |
| `cta_type` | `text` | | نوع CTA (مثلاً «لینک»، «سوال»، «دعوت») |
| `ai_confidence_score` | `numeric(3,2)` | | امتیاز اعتماد AI (۰ تا ۱) |
| `ai_reasoning` | `text` | | توضیح AI برای چرایی این ریپلای |
| `status` | `text` | NOT NULL, DEFAULT `'queued'`, CHECK IN (`'queued'`, `'dispatched'`, `'approved_by_user'`, `'rejected_by_user'`, `'posted'`, `'failed'`) | |
| `posted_tweet_id` | `text` | | شناسه توئیت پست‌شده در X (در صورت موفقیت) |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | |
| `posted_at` | `timestamptz` | | زمان پست موفق |

**ایندکس:** `(project_id, status)`, `(scraped_tweet_id)`

### جدول ۶: `apify_usage_log`
لاگ مصرف هر اجرای Apify برای مدیریت بودجه.

| فیلد | تایپ | محدودیت | توضیح |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `apify_actor_id` | `uuid` | FK → `apify_actors(id)` ON DELETE CASCADE | |
| `project_id` | `uuid` | FK → `projects(id)` | |
| `run_id` | `text` | NOT NULL | شناسه اجرا در Apify |
| `cost_usd` | `numeric(10,4)` | NOT NULL | هزینه این اجرا |
| `items_scraped` | `int` | | تعداد توئیت‌های دریافت‌شده |
| `status` | `text` | NOT NULL | وضعیت اجرا |
| `started_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | |
| `finished_at` | `timestamptz` | | |

### جدول ۷: `telegram_messages`
لاگ پیام‌های ارسال‌شده به تلگرام و وضعیت callback.

| فیلد | تایپ | محدودیت | توضیح |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `project_id` | `uuid` | FK → `projects(id)` ON DELETE CASCADE | |
| `generated_reply_id` | `uuid` | FK → `generated_replies(id)` | |
| `telegram_message_id` | `text` | NOT NULL | شناسه پیام در تلگرام |
| `chat_id` | `text` | NOT NULL | چت آیدی |
| `callback_action` | `text` | CHECK IN (`'post'`, `'edit'`, `'reject'`, `NULL`) | اقدام کاربر |
| `callback_at` | `timestamptz` | | زمان اقدام |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | |

### جدول ۸: `cron_health`
مانیتورینگ سلامت زمان‌بندی‌ها (الگوی self-healing).

| فیلد | تایپ | محدودیت | توضیح |
|---|---|---|---|
| `id` | `uuid` | PK | |
| `job_name` | `text` | NOT NULL, UNIQUE | نام کرون جاب |
| `last_run_at` | `timestamptz` | | |
| `last_success_at` | `timestamptz` | | |
| `status` | `text` | NOT NULL, DEFAULT `'idle'` | `idle`, `running`, `success`, `failed` |
| `error_message` | `text` | | |
| `retry_count` | `int` | NOT NULL, DEFAULT `0` | |

---

## مسیردهی API و جریان داده

### Edge Functions (Supabase)

| نام Edge Function | متد | مسیر | وظیفه |
|---|---|---|---|
| `scrape-trigger` | POST | `/functions/v1/scrape-trigger` | انتخاب Actor با کمترین مصرف، ساخت input، فراخوانی Apify async run |
| `scrape-results` | POST | `/functions/v1/scrape-results` | Poll کردن وضعیت run، دریافت dataset items، ذخیره در `scraped_tweets` |
| `ai-filter` | POST | `/functions/v1/ai-filter` | فراخوانی OpenAI با Structured Output برای فیلتر تطبیق |
| `ai-reply-generator` | POST | `/functions/v1/ai-reply-generator` | فراخوانی OpenAI برای تولید ریپلای + CTA |
| `dispatch-telegram` | POST | `/functions/v1/dispatch-telegram` | ارسال متن قابل‌کپی + لینک به تلگرام (حالت manual) یا فراخوانی twitter-post (حالت auto — فقط mention/quote) |
| `telegram-webhook` | POST | `/functions/v1/telegram-webhook` | دریافت callback_query از تلگرام (تأیید/رد/ویرایش) |
| `twitter-post` | POST | `/functions/v1/twitter-post` | پست خودکار ریپلای به X API v2 — **فقط حالت auto و فقط mention/quote** |
| `twitter-oauth-callback` | GET | `/functions/v1/twitter-oauth-callback` | دریافت توکن OAuth از X بعد از ریدایرکت کاربر |
| `manage-project-settings` | POST | `/functions/v1/manage-project-settings` | مدیریت کلیدها و تنظیمات پروژه (Apify token, OpenAI key, Twitter OAuth, Telegram token) — کاربر از محیط برنامه کلیدها را وارد می‌کند |
| `cleanup-rejected` | POST | `/functions/v1/cleanup-rejected` | حذف rejected_tweets قدیمی‌تر از ۲۴ ساعت |

### جریان داده گام‌به‌گام

```
گام ۱: pg_cron هر N ساعت (قابل تنظیم per project) → POST scrape-trigger
         scrape-trigger:
           - پروژه‌های فعال را می‌خواند
           - برای هر پروژه: Actor با کمترین current_month_usage_usd و اولویت بالا را انتخاب می‌کند
           - input می‌سازد: { searchTerms: project.search_terms, sort: "Latest", maxItems: 50 }
           - POST https://api.apify.com/v2/acts/apidojo~twitter-scraper-lite/runs?token={token} (async)
             body = input JSON (Content-Type: application/json)
           - run_id را از response بگیرد و در apify_usage_log ذخیره می‌کند
           - نکته: endpoint با /v2/acts/ و فرمت actorId با tilde (~) است

گام ۲: pg_cron هر ۲ دقیقه → POST scrape-results
         scrape-results:
           - runهای در حال اجرا را poll می‌کند: GET https://api.apify.com/v2/actor-runs/{runId}?token={token}
           - اگر RUNNING → skip
           - اگر SUCCEEDED → GET https://api.apify.com/v2/datasets/{datasetId}/items?token={token}&format=json
           - هر tweet را در scraped_tweets ذخیره می‌کند (UNIQUE روی tweet_id جلوی تکرار را می‌گیرد)
           - اگر tweet_id در rejected_tweets وجود دارد → skip
           - cost_usd را از run object می‌گیرد (فیلد usageTotalUsd — ~۱۰ ثانیه بعد از completion صبر کن تا نهایی شود)
             و در apify_usage_log و apify_actors.current_month_usage_usd آپدیت می‌کند
           - نکته پرایسینگ: هزینه شامل query cost ($16/1000 queries، هر query شامل ~40 توئیت رایگان)
             + dataset item tier cost ($0.40/1000 برای tier 1، تا $2.00/1000 برای tier 5)
           - اگر current_month_usage_usd >= monthly_budget_usd → Actor را is_active=false می‌کند و به بعدی می‌رود

گام ۳: pg_cron هر ۱ دقیقه → POST ai-filter
         ai-filter:
           - scraped_tweets با status='new' را می‌خواند (batch 10)
           - برای هر توئیت: OpenAI chat/completions با json_schema:
             {
               "is_relevant": boolean,
               "relevance_reason": string,
               "confidence": number
             }
           - system prompt = project.ai_filter_prompt + project.business_info
           - اگر is_relevant=false → در rejected_tweets ذخیره + status='rejected'
           - اگر is_relevant=true → status='approved'

گام ۴: pg_cron هر ۱ دقیقه → POST ai-reply-generator
         ai-reply-generator:
           - scraped_tweets با status='approved' را می‌خواند (batch 5)
           - برای هر توئیت: OpenAI chat/completions با json_schema:
             {
               "reply_text": string,
               "cta_type": string,
               "confidence": number,
               "reasoning": string
             }
           - system prompt = project.ai_reply_prompt + project.business_info + tweet text
           - نتیجه را در generated_replies ذخیره + status='queued'
           - scraped_tweets.status = 'reply_generated'

گام ۵: pg_cron هر ۱ دقیقه → POST dispatch-telegram
         dispatch-telegram:
           - generated_replies با status='queued' را می‌خواند
           - اگر project.post_mode='manual' (پیش‌فرض):
             - پیام تلگرام می‌سازد: متن توئیت اصلی + لینک + ریپلای پیشنهادی
             - متن ریپلای به‌صورت قابل‌کپی (در code block یا quote) ارسال می‌شود
             - InlineKeyboard: [✅ پست کردم] [✏️ ویرایش] [❌ رد]
               - دکمه «پست کردم» فقط status را آپدیت می‌کند (هیچ API توئیتری صدا زده نمی‌شود)
               - کاربر متن را کپی می‌کند و خودش در اپلیکیشن توئیتر پست می‌کند
             - callback_data = `posted:{reply_id}` / `edit:{reply_id}` / `reject:{reply_id}`
             - POST https://api.telegram.org/bot{token}/sendMessage
             - در telegram_messages ذخیره + status='dispatched'
           - اگر project.post_mode='auto':
             - بررسی isTweetMentioningHandle(tweet, project.twitter_handle)
             - اگر mention/quote بود → مستقیماً twitter-post را فراخوانی
             - اگر نبود → generated_replies.status='failed' با دلیل «توئیت اکانت را mention نکرده — حالت auto فقط برای mention/quote مجاز است»

گام ۶: کاربر در تلگرام دکمه می‌زند → Telegram Webhook → POST telegram-webhook
         telegram-webhook:
           - callback_query را parse می‌کند
           - اگر action='posted' → generated_replies.status='posted_by_user' (کاربر تأیید کرد که پست کرده)
           - اگر action='reject' → generated_replies.status='rejected_by_user' + در rejected_tweets
           - اگر action='edit' → کاربر متن جدید را در reply تلگرام می‌فرستد
           - answerCallbackQuery برای بستن loading

گام ۷: twitter-post (فقط حالت auto — mention/quote)
         twitter-post:
           - توکن OAuth 2.0 کاربر را از Vault می‌خواند
           - بررسی rate limit headers از آخرین فراخوانی
           - POST https://api.twitter.com/2/tweets
             body: { text: reply_text, reply: { in_reply_to_tweet_id: tweet_id } }
           - اگر موفق → generated_replies.status='posted' + posted_tweet_id ذخیره
           - اگر 429 → retry با احترام به x-rate-limit-reset
           - اگر 403 → generated_replies.status='failed' با دلیل «قانون mention/quote — توئیت اکانت را mention نکرده»

گام ۸: pg_cron روزانه (مثلا ۰۰:۰۰ UTC) → POST cleanup-rejected
         cleanup-rejected:
           - DELETE FROM rejected_tweets WHERE rejected_at < now() - interval '24 hours'
```

---

## قوانین درخت فایل (File Tree)

> این پروژه از صفر است (Zero-to-One). کل درخت فایل اولیه در زیر مپ شده است.

```
tweet-hunter/
│
├── doks/                              # فایل‌های مغز پروژه (همین فایل‌ها)
│   ├── PROJECT.md
│   ├── ARCHITECTURE.md
│   └── tasks.md
│
├── supabase/                          # کل بک‌اند Supabase
│   ├── config.toml                    # تنظیمات پروژه Supabase (پورت‌ها، سرویس‌ها)
│   ├── .env.example                   # نمونه متغیرهای محیطی (بدون مقدار واقعی)
│   │
│   ├── migrations/                    # مایگریشن‌های SQL — به ترتیب اجرا
│   │   ├── 0001_create_extensions.sql        # pg_cron, pg_net, pgmq, pgvector
│   │   ├── 0002_create_projects.sql          # جدول projects
│   │   ├── 0003_create_apify_actors.sql      # جدول apify_actors + ایندکس‌ها
│   │   ├── 0004_create_scraped_tweets.sql    # جدول scraped_tweets + ایندکس‌ها
│   │   ├── 0005_create_rejected_tweets.sql   # جدول rejected_tweets
│   │   ├── 0006_create_generated_replies.sql # جدول generated_replies
│   │   ├── 0007_create_apify_usage_log.sql   # جدول apify_usage_log
│   │   ├── 0008_create_telegram_messages.sql # جدول telegram_messages
│   │   ├── 0009_create_cron_health.sql       # جدول cron_health
│   │   ├── 0010_create_pgmq_queues.sql       # صف‌های pgmq: reply_queue, scrape_queue
│   │   ├── 0011_create_vault_secrets.sql     # تعریف کلیدهای Vault (بدون مقدار)
│   │   ├── 0012_setup_cron_jobs.sql          # زمان‌بندی pg_cron برای همه جاب‌ها
│   │   └── 0013_setup_rls_policies.sql       # Row Level Security برای همه جداول
│   │
│   ├── functions/                     # Edge Functions (Deno)
│   │   ├── _shared/                   # کد مشترک بین همه Edge Functions
│   │   │   ├── supabase_client.ts     # ساخت Supabase client با service role
│   │   │   ├── apify_client.ts        # کلاینت Apify API (run async, poll, get dataset)
│   │   │   ├── openai_client.ts       # کلاینت OpenAI (chat completions + structured output)
│   │   │   ├── twitter_client.ts      # کلاینت X API v2 (OAuth 2.0 PKCE, post tweet)
│   │   │   ├── telegram_client.ts     # کلاینت Telegram Bot API (sendMessage, callback)
│   │   │   ├── vault.ts               # خواندن اسرار از Supabase Vault
│   │   │   ├── types.ts               # تایپ‌های مشترک (Project, Tweet, Reply, etc.)
│   │   │   └── utils.ts               # توابع کمکی (logging, error handling, date)
│   │   │
│   │   ├── scrape-trigger/
│   │   │   └── index.ts               # انتخاب Actor، ساخت input، فراخوانی Apify
│   │   │
│   │   ├── scrape-results/
│   │   │   └── index.ts               # Poll run status، دریافت dataset، ذخیره tweets
│   │   │
│   │   ├── ai-filter/
│   │   │   └── index.ts               # فیلتر تطبیق با OpenAI Structured Output
│   │   │
│   │   ├── ai-reply-generator/
│   │   │   └── index.ts               # تولید ریپلای + CTA با OpenAI
│   │   │
│   │   ├── dispatch-telegram/
│   │   │   └── index.ts               # ارسال به تلگرام (manual) یا twitter-post (auto)
│   │   │
│   │   ├── telegram-webhook/
│   │   │   └── index.ts               # دریافت callback_query، اجرای اقدام
│   │   │
│   │   ├── twitter-post/
│   │   │   └── index.ts               # پست ریپلای به X API v2
│   │   │
│   │   ├── twitter-oauth-callback/
│   │   │   └── index.ts               # دریافت توکن OAuth از X
│   │   │
│   │   ├── manage-project-settings/
│   │   │   └── index.ts               # مدیریت کلیدها و تنظیمات پروژه (از محیط برنامه)
│   │   │
│   │   └── cleanup-rejected/
│   │       └── index.ts               # حذف rejected_tweets قدیمی
│   │
│   └── seed.sql                       # داده اولیه (پروژه نمونه، Actor نمونه)
│
├── package.json                       # مدیریت وابستگی‌های Deno/Supabase CLI
├── deno.json                          # تنظیمات Deno (import maps, paths)
└── .gitignore
```

### قوانین مسیردهی
- **همه مایگریشن‌های SQL** در `supabase/migrations/` با شماره‌گذاری ترتیبی `XXXX_` قرار می‌گیرند.
- **همه Edge Functions** در `supabase/functions/{function-name}/index.ts` — هر تابع در پوشه مستقل.
- **کد مشترک** در `supabase/functions/_shared/` — توسط همه Edge Functions با import نسبی استفاده می‌شود.
- **هیچ کد بک‌اند خارج از پوشه `supabase/` نوشته نمی‌شود.**
- **هیچ منطق بیزینسی در مایگریشن‌های SQL نیست** — فقط ساختار و داده.
- **تنظیمات cron** در `0012_setup_cron_jobs.sql` متمرکز شده — قابل تغییر بدون نیاز به کد.