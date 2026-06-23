# tasks.md — نقشه راه مرجع

> تسک‌ها به ترتیب اجرا هستند. تسک‌هایی که روی فایل‌های یکسان تداخل R/W دارند موازی نشده‌اند.
> هر تسک شامل: عنوان، راهنمای پیاده‌سازی، محدودیت‌های اختصاصی، و آرایه کانتکست ماشین‌خوان.

---

## فاز ۱: زیرساخت دیتابیس و تنظیمات پایه

---

### تسک ۱: ایجاد اکستنشن‌ها و تنظیمات اولیه Postgres

**عنوان:** فعال‌سازی اکستنشن‌های مورد نیاز (pg_cron, pg_net, pgmq, pgvector)

**راهنمای پیاده‌سازی فنی:**
1. یک فایل مایگریشن `0001_create_extensions.sql` بساز.
2. اکستنشن‌های زیر را با `CREATE EXTENSION IF NOT EXISTS` فعال کن:
   - `pg_cron` — زمان‌بندی درون‌دیتابیس
   - `pg_net` — HTTP requests از Postgres
   - `pgmq` — صف پیام
   - `pgcrypto` — `gen_random_uuid()`
3. اگر `pg_cron` نیاز به `cron.database_name` دارد، با `ALTER DATABASE` تنظیم کن.
4. کامنت‌های فارسی برای هر بخش اضافه کن.

**محدودیت‌های اختصاصی تسک:**
- فقط اکستنشن‌ها را فعال کن — هیچ جدولی نساز.
- اگر اکستنشن‌ای در Supabase از قبل فعال است، `IF NOT EXISTS` کافی است.
- `pg_cron` فقط روی database owner قابل فعال‌سازی است — از `cron.schedule` استفاده نکن (تسک ۱۲).

**CONTEXT_FILES:** `[]`

---

### تسک ۲: ساخت جدول projects

**عنوان:** مایگریشن جدول projects با تمام فیلدها و محدودیت‌ها

**راهنمای پیاده‌سازی فنی:**
1. فایل `0002_create_projects.sql` بساز.
2. جدول `projects` را دقیقاً طبق اسکیمای ARCHITECTURE.md بساز.
3. `updated_at` را با یک trigger تابع `update_updated_at_column()` به‌صورت خودکار آپدیت کن.
4. `CHECK` constraint روی `post_mode` اضافه کن.
5. کامنت فارسی برای هر فیلد اضافه کن.

**محدودیت‌های اختصاصی تسک:**
- فقط جدول `projects` — جداول دیگر را نساز.
- تابع trigger `update_updated_at_column()` را در همین فایل تعریف کن.
- RLS را در این تسک فعال نکن (تسک ۱۳).

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md"]`

---

### تسک ۳: ساخت جدول apify_actors

**عنوان:** مایگریشن جدول apify_actors با مدیریت بودجه

**راهنمای پیاده‌سازی فنی:**
1. فایل `0003_create_apify_actors.sql` بساز.
2. جدول `apify_actors` را طبق ARCHITECTURE.md بساز.
3. FK به `projects(id)` با `ON DELETE CASCADE`.
4. ایندکس `(project_id, priority ASC)` بساز.
5. یک trigger برای آپدیت `updated_at` اضافه کن (اگر فیلد دارد).

**محدودیت‌های اختصاصی تسک:**
- فقط جدول `apify_actors`.
- `api_token` را در این جدول ذخیره نکن — فقط یک فیلد `vault_key` از نوع `text` بساز که نام کلید Vault را نگه می‌دارد.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/migrations/0002_create_projects.sql"]`

---

### تسک ۴: ساخت جدول scraped_tweets

**عنوان:** مایگریشن جدول scraped_tweets با ایندکس‌های بهینه

**راهنمای پیاده‌سازی فنی:**
1. فایل `0004_create_scraped_tweets.sql` بساز.
2. جدول `scraped_tweets` را طبق ARCHITECTURE.md بساز.
3. `UNIQUE (project_id, tweet_id)` برای جلوگیری از تکرار.
4. ایندکس‌های `(project_id, status)` و `(scraped_at DESC)` بساز.
5. FK به `projects` و `apify_actors`.

**محدودیت‌های اختصاصی تسک:**
- فقط جدول `scraped_tweets`.
- `raw_data` از نوع `jsonb` با `DEFAULT '{}'`.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/migrations/0002_create_projects.sql", "supabase/migrations/0003_create_apify_actors.sql"]`

---

### تسک ۵: ساخت جداول rejected_tweets و generated_replies

**عنوان:** مایگریشن جداول rejected_tweets و generated_replies

**راهنمای پیاده‌سازی فنی:**
1. فایل `0005_create_rejected_tweets.sql` بساز — جدول `rejected_tweets` با `UNIQUE (project_id, tweet_id)`.
2. فایل `0006_create_generated_replies.sql` بساز — جدول `generated_replies` با FK به `scraped_tweets`.
3. ایندکس‌های مشخص‌شده در ARCHITECTURE.md را برای هر دو جدول بساز.

**محدودیت‌های اختصاصی تسک:**
- دو فایل مجزا بساز — یکی برای هر جدول.
- `CHECK` constraint روی `status` هر دو جدول اضافه کن.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/migrations/0004_create_scraped_tweets.sql"]`

---

### تسک ۶: ساخت جداول apify_usage_log، telegram_messages و cron_health

**عنوان:** مایگریشن جداول لاگ و مانیتورینگ

**راهنمای پیاده‌سازی فنی:**
1. فایل `0007_create_apify_usage_log.sql` بساز.
2. فایل `0008_create_telegram_messages.sql` بساز.
3. فایل `0009_create_cron_health.sql` بساز — با `UNIQUE` روی `job_name`.
4. FKهای مناسب به جداول قبلی اضافه کن.

**محدودیت‌های اختصاصی تسک:**
- سه فایل مجزا — یکی برای هر جدول.
- `cron_health.job_name` باید `UNIQUE` باشد.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/migrations/0003_create_apify_actors.sql", "supabase/migrations/0006_create_generated_replies.sql"]`

---

### تسک ۷: ساخت صف‌های pgmq و تعریف Vault

**عنوان:** مایگریشن صف‌های pgmq و کلیدهای Vault

**راهنمای پیاده‌سازی فنی:**
1. فایل `0010_create_pgmq_queues.sql` بساز.
2. با `SELECT pgmq.create('scrape_queue')` و `SELECT pgmq.create('reply_queue')` صف‌ها را بساز.
3. فایل `0011_create_vault_secrets.sql` بساز.
4. با `vault.create_secret()` کلیدهای زیر را تعریف کن (مقادیر نمونه/placeholder — کاربر بعداً آپدیت می‌کند):
   - `openai_api_key`
   - `telegram_bot_token`
   - `twitter_client_id`
   - `twitter_client_secret`
   - `twitter_refresh_token` (per project — در جدول projects ذخیره می‌شود)

**محدودیت‌های اختصاصی تسک:**
- مقادیر واقعی کلیدها را در کد نگذار — placeholder استفاده کن.
- `vault.create_secret` فقط در Supabase کار می‌کند — کامنت اضافه کن که کاربر باید مقادیر را از Dashboard تنظیم کند.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md"]`

---

### تسک ۸: تنظیم cron jobs و RLS policies

**عنوان:** مایگریشن زمان‌بندی pg_cron و سیاست‌های RLS

**راهنمای پیاده‌سازی فنی:**
1. فایل `0012_setup_cron_jobs.sql` بساز.
2. با `cron.schedule()` جاب‌های زیر را تعریف کن:
   - `scrape-trigger`: هر ۴ ساعت (قابل تنظیم) → `net.http_post` به Edge Function
   - `scrape-results`: هر ۲ دقیقه → `net.http_post`
   - `ai-filter`: هر ۱ دقیقه → `net.http_post`
   - `ai-reply-generator`: هر ۱ دقیقه → `net.http_post`
   - `dispatch-telegram`: هر ۱ دقیقه → `net.http_post`
   - `cleanup-rejected`: روزانه ۰۰:۰۰ UTC → `net.http_post`
3. URL و apikey را از `vault.decrypted_secrets` بخوان (نه هاردکد).
4. فایل `0013_setup_rls_policies.sql` بساز.
5. `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` برای همه جداول.
6. سیاست‌های پایه: کاربر فقط رکوردهای پروژه‌های خودش را ببیند (بر اساس `auth.uid()`).

**محدودیت‌های اختصاصی تسک:**
- دو فایل مجزا: `0012` و `0013`.
- URLهای Edge Function را با placeholder `{PROJECT_REF}` بساز — کامنت بزن که با ref واقعی جایگزین شود.
- `net.http_post` نیاز به `pg_net` دارد (تسک ۱).

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/migrations/0001_create_extensions.sql", "supabase/migrations/0011_create_vault_secrets.sql"]`

---

### تسک ۹: فایل seed.sql و تنظیمات پروژه

**عنوان:** داده اولیه نمونه و فایل‌های پیکربندی

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/seed.sql` بساز — یک پروژه نمونه با:
   - یک پروژه با `name='دمو'`، `post_mode='manual'`، `search_terms='{"marketing", "growth hacking"}'`
   - یک `apify_actors` با `actor_id='apidojo/twitter-scraper-lite'`، `monthly_budget_usd=5.00`
   - یک رکورد `cron_health` برای هر جاب
2. فایل `supabase/config.toml` بساز — تنظیمات پایه Supabase CLI (project_id, ports).
3. فایل `supabase/.env.example` بساز — نام متغیرها بدون مقدار.
4. فایل `deno.json` در ریشه بساز — import map برای `_shared/` ماژول‌ها.
5. فایل `package.json` در ریشه بساز — اسکریپت‌های `supabase` CLI.

**محدودیت‌های اختصاصی تسک:**
- `seed.sql` فقط داده نمونه — نه منطق.
- `.env.example` هیچ مقدار واقعی نداشته باشد.
- `config.toml` با پورت‌های استاندارد Supabase محلی.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/migrations/0002_create_projects.sql", "supabase/migrations/0003_create_apify_actors.sql", "supabase/migrations/0009_create_cron_health.sql"]`

---

## فاز ۲: کد مشترک Edge Functions (_shared)

---

### تسک ۱۰: تایپ‌های مشترک و توابع کمکی

**عنوان:** ساخت types.ts و utils.ts در _shared

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/_shared/types.ts` بساز.
2. اینترفیس‌های TypeScript زیر را تعریف کن:
   - `Project` (مطابق جدول projects)
   - `ApifyActor` (مطابق جدول apify_actors)
   - `ScrapedTweet` (مطابق جدول scraped_tweets)
   - `GeneratedReply` (مطابق جدول generated_replies)
   - `RejectedTweet`
   - `TelegramMessage`
   - `ApifyRunInput` (input برای Apify actor: searchTerms, sort, maxItems, start, end)
   - `ApifyRunResponse` (run object از Apify API)
   - `ApifyDatasetItem` (tweet object از Apify — دقیقاً طبق output schema):
     ```typescript
     interface ApifyDatasetItem {
       type: string;              // "tweet"
       id: string;                // tweet ID
       url: string;               // "https://x.com/{handle}/status/{id}"
       twitterUrl: string;        // alternate URL
       text: string;              // tweet content
       retweetCount: number;
       replyCount: number;
       likeCount: number;
       quoteCount: number;
       bookmarkCount: number;
       createdAt: string;         // "Fri Nov 24 17:49:36 +0000 2023"
       lang: string;              // ISO 639-1 code
       quoteId?: string;          // only if isQuote=true
       isReply: boolean;
       isRetweet: boolean;
       isQuote: boolean;
       card: object;
       place: object;
       "source:": string;         // NOTE: field name has colon! e.g. "Twitter for Android"
       author: {
         type: string;            // "user"
         userName: string;        // handle (camelCase!)
         url: string;
         twitterUrl: string;
         id: string;
         name: string;            // display name
         isVerified: boolean;
         isBlueVerified: boolean;
         verifiedType?: string;
         profilePicture: string;
         followers: number;
         following: number;
       };
       article?: object;          // only if tweet contains article
     }
     ```
   - `AIFilterResult` (is_relevant, relevance_reason, confidence)
   - `AIReplyResult` (reply_text, cta_type, confidence, reasoning)
   - `TwitterPostResponse` (id, text)
   - `CronJobRequest` (body که pg_cron به Edge Function می‌فرستد)
3. فایل `supabase/functions/_shared/utils.ts` بساز:
   - `logError(functionName, error)` — لاگ ساختاریافته
   - `logInfo(functionName, message)` — لاگ اطلاعاتی
   - `safeJsonParse<T>(str): T | null`
   - `formatDateForApify(date: Date): string` — فرمت تاریخ برای input Apify
   - `isTweetMentioningHandle(tweet: ApifyDatasetItem, handle: string): boolean` — بررسی mention/quote

**محدودیت‌های اختصاصی تسک:**
- هیچ `any` استفاده نشود — همه تایپ‌ها صریح.
- توابع بیش از ۲۰ خط نشوند.
- از `Deno.serve` در این فایل استفاده نشود — فقط توابع کمکی.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md"]`

---

### تسک ۱۱: کلاینت Supabase و Vault

**عنوان:** ساخت supabase_client.ts و vault.ts

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/_shared/supabase_client.ts` بساز:
   - تابع `getSupabaseClient()` که یک `SupabaseClient` با `service_role` key بسازد.
   - توکن را از `Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')` بخواند.
   - URL را از `Deno.env.get('SUPABASE_URL')` بخواند.
   - اگر توکن موجود نبود، خطای واضح پرتاب کند.
2. فایل `supabase/functions/_shared/vault.ts` بساز:
   - تابع `getVaultSecret(key: string): Promise<string>` — از جدول `vault.decrypted_secrets` بخواند.
   - از Supabase client با service role استفاده کند.
   - اگر کلید پیدا نشد، خطای واضح با نام کلید پرتاب کند.

**محدودیت‌های اختصاصی تسک:**
- `service_role` key فقط در Edge Functions استفاده شود — هرگز در کلاینت.
- هیچ مقدار هاردکد نشود.
- توکن‌ها هرگز در log چاپ نشوند.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/utils.ts"]`

---

### تسک ۱۲: کلاینت Apify

**عنوان:** ساخت apify_client.ts — فراخوانی Apify API

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/_shared/apify_client.ts` بساز.
2. کلاس `ApifyClient` با متدهای زیر:
   - `startRun(actorId: string, input: ApifyRunInput, options?: { maxItems?: number, memory?: number }): Promise<{ runId: string, datasetId?: string }>`
     - POST `https://api.apify.com/v2/acts/{actorId}/runs?token={token}`
     - **نکته حیاتی:** فرمت actorId در URL با tilde است: `apidojo~twitter-scraper-lite` (نه slash)
     - body = input JSON (Content-Type: application/json)
     - runId را از response بگیرد
   - `getRunStatus(runId: string): Promise<{ status: string, datasetId?: string, stats?: { totalOutputItems?: number }, usage?: { totalUsd?: number } }>`
     - GET `https://api.apify.com/v2/actor-runs/{runId}?token={token}`
     - **نکته:** برای هزینه نهایی، ~۱۰ ثانیه بعد از completion صبر کن و دوباره fetch کن
   - `getDatasetItems(datasetId: string): Promise<ApifyDatasetItem[]>`
     - GET `https://api.apify.com/v2/datasets/{datasetId}/items?token={token}&format=json`
   - `getRunCost(runId: string): Promise<number>`
     - از `getRunStatus` فیلد `usageTotalUsd` (یا `usage.totalUsd`) را استخراج کند
3. توکن Apify از پارامتر constructor گرفته شود (از Vault در caller خوانده می‌شود).
4. از `fetch` بومی Deno استفاده شود.
5. خطاهای HTTP با retry ساده (حداکثر ۲ بار با ۳ ثانیه فاصله).

**محدودیت‌های اختصاصی تسک:**
- از Axios یا node-fetch استفاده نشود — فقط `fetch` بومی.
- `actorId` برای twitter-scraper-lite برابر `apidojo~twitter-scraper-lite` است — اما هاردکد نشود، از پارامتر بیاید.
- **پارامترهای ورودی Apify (دقیقاً طبق داکیومنت):**
  - `searchTerms` (array of strings) — کلمات کلیدی جستجو (پشتیبانی از Twitter Advanced Search syntax)
  - `sort` (string) — "Latest" | "Top" | "Latest + Top"
  - `maxItems` (number) — حداکثر تعداد توئیت (پیش‌فرض: Infinity)
  - `startUrls` (array) — URLهای توئیتر (نمی‌تواند با searchTerms همزمان استفاده شود)
  - `twitterHandles` (array) — هندل‌های خاص
  - `conversationIds` (array) — IDهای conversation
  - `tweetLanguage` (string) — کد ISO 639-1 (مثلاً "en"، "fa")
  - `start` / `end` (string) — فیلتر تاریخ (فقط با searchTerms)
  - `onlyVerifiedUsers` (boolean) — فقط کاربران verified
  - `onlyTwitterBlue` (boolean) — فقط Twitter Blue
  - `onlyImage` / `onlyVideo` (boolean) — فقط توئیت‌های با تصویر/ویدیو
  - `minimumRetweets` / `minimumFavorites` / `minimumReplies` (number) — حداقل engagement
  - `includeSearchTerms` (boolean) — شامل کردن search terms در خروجی
- **اگر run بیش از ۵ دقیقه طول کشید، `startRun` باید async باشد و فقط runId برگرداند.**
- **نکته پرایسینگ:** هزینه شامل query cost ($16/1000 queries، هر query شامل ~40 توئیت رایگان) + dataset item tier cost ($0.40/1000 تا $2.00/1000 بسته به تعداد query per run).

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/utils.ts"]`

---

### تسک ۱۳: کلاینت OpenAI

**عنوان:** ساخت openai_client.ts — فیلتر و تولید ریپلای

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/_shared/openai_client.ts` بساز.
2. کلاس `OpenAIClient` با متدهای زیر:
   - `filterTweet(params: { systemPrompt: string, businessInfo: object, tweetText: string, tweetAuthor: string }): Promise<AIFilterResult>`
     - POST `https://api.openai.com/v1/chat/completions`
     - model: `gpt-4o` (قابل تنظیم)
     - `response_format: { type: "json_schema", json_schema: { name: "filter_result", strict: true, schema: { type: "object", properties: { is_relevant: { type: "boolean" }, relevance_reason: { type: "string" }, confidence: { type: "number" } }, required: ["is_relevant", "relevance_reason", "confidence"], additionalProperties: false } } }`
     - system message = systemPrompt + JSON.stringify(businessInfo)
     - user message = `Tweet by @{author}: {tweetText}`
   - `generateReply(params: { systemPrompt: string, businessInfo: object, tweetText: string, tweetAuthor: string, tweetUrl: string }): Promise<AIReplyResult>`
     - همان endpoint با json_schema:
       `{ reply_text: string, cta_type: string, confidence: number, reasoning: string }`
     - system message = systemPrompt + businessInfo + دستورالعمل CTA
     - user message = tweet context
3. توکن از constructor (از Vault خوانده می‌شود).
4. از `fetch` بومی استفاده شود.
5. خطاها با throw و پیام واضح.

**محدودیت‌های اختصاصی تسک:**
- حتماً از Structured Outputs (`json_schema` با `strict: true`) استفاده شود — نه `json_object`.
- `reply_text` باید محدود به ۲۸۰ کاراکتر باشد — در system prompt ذکر شود.
- هیچ متن هاردکد در system prompt نباشد — همه از `project.ai_filter_prompt` و `project.ai_reply_prompt` بیاید.
- temperature برای filter: `0.1` (دقیق)، برای reply: `0.7` (خلاقانه).

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/utils.ts"]`

---

### تسک ۱۴: کلاینت Twitter/X API

**عنوان:** ساخت twitter_client.ts — پست ریپلای به X

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/_shared/twitter_client.ts` بساز.
2. کلاس `TwitterClient` با متدهای زیر:
   - `postTweet(params: { text: string, inReplyToTweetId?: string, accessToken: string }): Promise<{ id: string }>`
     - POST `https://api.twitter.com/2/tweets`
     - headers: `Authorization: Bearer {accessToken}`, `Content-Type: application/json`
     - body: `{ text: params.text, reply: { in_reply_to_tweet_id: params.inReplyToTweetId } }` (اگر inReplyToTweetId وجود دارد)
     - response: `{ data: { id: string, text: string } }`
   - `refreshAccessToken(params: { clientId: string, clientSecret: string, refreshToken: string }): Promise<{ accessToken: string, refreshToken: string, expiresIn: number }>`
     - POST `https://api.twitter.com/2/oauth2/token`
     - body: `grant_type=refresh_token&refresh_token={refreshToken}&client_id={clientId}`
     - با Basic Auth (`client_id:client_secret` base64)
   - `getRateLimitInfo(): { remaining: number, resetAt: Date } | null`
     - از هدرهای آخرین response: `x-rate-limit-remaining`, `x-rate-limit-reset`
3. مدیریت خطا:
   - `429 Too Many Requests` → throw `RateLimitError` با `resetAt`
   - `403 Forbidden` → throw `ForbiddenError` (احتمالاً قانون mention/quote)
   - `401 Unauthorized` → throw `TokenExpiredError` (نیاز به refresh)

**محدودیت‌های اختصاصی تسک:**
- فقط `POST /2/tweets` و `POST /2/oauth2/token` — هیچ endpoint دیگری.
- `in_reply_to_tweet_id` فقط اگر توئیت اصلی اکانت ما را mention/quote کرده باشد (caller بررسی می‌کند).
- هدرهای rate limit حتماً ذخیره و بررسی شوند.
- از `fetch` بومی استفاده شود.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/utils.ts"]`

---

### تسک ۱۵: کلاینت Telegram Bot

**عنوان:** ساخت telegram_client.ts — ارسال پیام و callback

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/_shared/telegram_client.ts` بساز.
2. کلاس `TelegramClient` با متدهای زیر:
   - `sendMessage(params: { chatId: string, text: string, replyMarkup?: object }): Promise<{ messageId: string }>`
     - POST `https://api.telegram.org/bot{token}/sendMessage`
     - body: `{ chat_id, text, parse_mode: "HTML", reply_markup: replyMarkup }`
     - response: `{ result: { message_id } }`
   - `sendReplyProposal(params: { chatId: string, originalTweetText: string, originalTweetUrl: string, replyText: string, replyId: string }): Promise<{ messageId: string }>`
     - پیام HTML بسازد:
       ```
       🐦 توئیت پیدا شد:
       
       "{originalTweetText}"
       
       🔗 لینک: {originalTweetUrl}
       
       ─────────────
       
       💬 ریپلای پیشنهادی:
       
       "{replyText}"
       ```
     - InlineKeyboard:
       ```json
       {
         "inline_keyboard": [
           [
             { "text": "✅ پست کردم", "callback_data": "posted:{replyId}" },
             { "text": "✏️ ویرایش", "callback_data": "edit:{replyId}" }
           ],
           [
             { "text": "❌ رد", "callback_data": "reject:{replyId}" }
           ]
         ]
       }
       ```
     - **نکته:** دکمه «پست کردم» فقط status را آپدیت می‌کند — هیچ API توئیتری صدا زده نمی‌شود. کاربر متن را کپی می‌کند و خودش در توئیتر پست می‌کند.
     - `sendMessage` را با این markup فراخوانی کند.
   - `answerCallbackQuery(callbackQueryId: string, text?: string): Promise<void>`
     - POST `https://api.telegram.org/bot{token}/answerCallbackQuery`
   - `editMessageText(params: { chatId: string, messageId: string, text: string }): Promise<void>`
     - POST `https://api.telegram.org/bot{token}/editMessageText`
3. توکن از constructor (از Vault خوانده می‌شود).

**محدودیت‌های اختصاصی تسک:**
- `callback_data` حداکثر ۶۴ بایت — `replyId` باید uuid کوتاه یا عدد باشد.
- `parse_mode: "HTML"` — متن‌ها با escape شوند.
- از `fetch` بومی استفاده شود.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/utils.ts"]`

---

## فاز ۳: Edge Functions — زنجیره اسکرپ

---

### تسک ۱۶: Edge Function scrape-trigger

**عنوان:** اجرای اسکرپر Apify با مدیریت بودجه Actor

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/scrape-trigger/index.ts` بساز.
2. `Deno.serve` با POST handler.
3. منطق:
   a. همه پروژه‌های `is_active=true` را از دیتابیس بخوان.
   b. برای هر پروژه:
      - Actorهای `is_active=true` مرتب‌شده با `priority ASC` را بخوان.
      - اولین Actor که `current_month_usage_usd < monthly_budget_usd` را انتخاب کن.
      - اگر هیچ Actorی سهمیه نداشت → لاگ کن و skip کن.
      - اگر `usage_reset_date` گذشته → `current_month_usage_usd` را ۰ کن و `usage_reset_date` را به ماه بعد ببر.
      - input بساز: `{ searchTerms: project.search_terms, sort: "Latest", maxItems: 50 }`
      - **نکته:** `searchTerms` و `startUrls` نمی‌توانند همزمان استفاده شوند — فقط `searchTerms`.
      - `ApifyClient.startRun(actor.actor_id, input)` را فراخوانی.
        - `actor.actor_id` فرمت: `apidojo~twitter-scraper-lite` (با tilde)
      - `runId` را در `apify_usage_log` با `status='running'` ذخیره کن.
      - `apify_actors.last_run_at = now()` آپدیت کن.
      - رکورد `cron_health` برای `scrape-trigger` را آپدیت کن.
4. اگر body شامل `project_id` بود، فقط همان پروژه را پردازش کن (برای تست دستی).

**محدودیت‌های اختصاصی تسک:**
- `maxItems` هاردکد نشود — از تنظیمات پروژه بیاید (فعلاً ۵۰ پیش‌فرض).
- اگر Apify API خطا داد، پروژه skip شود و ادامه دهد — کل پردازش متوقف نشود.
- `searchTerms` خالی نباشد — اگر خالی بود skip کن.
- توکن Apify از Vault خوانده شود — نه از env.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/apify_client.ts", "supabase/functions/_shared/supabase_client.ts", "supabase/functions/_shared/vault.ts", "supabase/functions/_shared/utils.ts"]`

---

### تسک ۱۷: Edge Function scrape-results

**عنوان:** Poll کردن Apify runs و ذخیره توئیت‌ها

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/scrape-results/index.ts` بساز.
2. `Deno.serve` با POST handler.
3. منطق:
   a. همه `apify_usage_log` با `status='running'` را بخوان.
   b. برای هر رکورد:
      - `ApifyClient.getRunStatus(runId)` فراخوانی کن.
      - اگر `status='RUNNING'` → skip.
      - اگر `status='SUCCEEDED'`:
        - `ApifyClient.getDatasetItems(datasetId)` فراخوانی کن.
        - **نکته:** برای هزینه نهایی، ~۱۰ ثانیه صبر کن بعد از completion و دوباره getRunStatus بزن.
        - برای هر tweet item (ApifyDatasetItem):
          - بررسی کن آیا `(project_id, tweet_id)` در `scraped_tweets` یا `rejected_tweets` وجود دارد → skip.
          - در غیر این صورت در `scraped_tweets` با `status='new'` درج کن.
          - فیلدها را از `ApifyDatasetItem` به ستون‌های جدول مپ کن:
            - `id` → `tweet_id`
            - `url` → `tweet_url`
            - `text` → `text`
            - `author.userName` → `author_username` (دقت: camelCase)
            - `author.id` → `author_id`
            - `author.followers` → `author_followers`
            - `createdAt` → `created_at_tweet` (parse فرمت "Fri Nov 24 17:49:36 +0000 2023")
            - `lang` → `lang`
            - `likeCount` → `like_count`
            - `retweetCount` → `retweet_count`
            - `replyCount` → `reply_count`
            - `quoteCount` → `quote_count`
            - `bookmarkCount` → `bookmark_count`
            - `isReply` → `is_reply`
            - `isQuote` → `is_quote`
            - `isRetweet` → `is_retweet`
            - `quoteId` → `quote_id` (nullable)
            - `"source:"` → `tweet_source` (دقت: نام فیلد با کولن است)
            - کل آبجکت → `raw_data` (jsonb)
        - `ApifyClient.getRunCost(runId)` فراخوانی کن.
        - `apify_usage_log.status='succeeded'`, `cost_usd`, `items_scraped`, `finished_at` آپدیت کن.
        - `apify_actors.current_month_usage_usd += cost_usd` آپدیت کن.
        - اگر `current_month_usage_usd >= monthly_budget_usd` → `is_active=false`.
      - اگر `status='FAILED'` یا `TIMED-OUT`:
        - `apify_usage_log.status='failed'` آپدیت کن.
   c. `cron_health` آپدیت کن.

**محدودیت‌های اختصاصی تسک:**
- اگر dataset items زیاد بود (بیش از ۱۰۰)، در batch ذخیره کن.
- `raw_data` شامل کل `ApifyDatasetItem` باشد.
- اگر tweet_id در `rejected_tweets` بود → skip کن (این هسته منطق ۲۴h dedup است).
- خطای Apify کل پردازش را متوقف نکند — به رکورد بعدی برو.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/apify_client.ts", "supabase/functions/_shared/supabase_client.ts", "supabase/functions/_shared/utils.ts", "supabase/functions/scrape-trigger/index.ts"]`

---

## فاز ۴: Edge Functions — زنجیره AI

---

### تسک ۱۸: Edge Function ai-filter

**عنوان:** فیلتر تطبیق توئیت‌ها با OpenAI

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/ai-filter/index.ts` بساز.
2. `Deno.serve` با POST handler.
3. منطق:
   a. `scraped_tweets` با `status='new'` را در batch ۱۰ تایی بخوان (ORDER BY scraped_at ASC).
   b. برای هر پروژه، `project.ai_filter_prompt` و `project.business_info` را بخوان.
   c. برای هر توئیت:
      - `OpenAIClient.filterTweet({ systemPrompt, businessInfo, tweetText, tweetAuthor })` فراخوانی.
      - اگر `is_relevant=false`:
        - در `rejected_tweets` درج کن با `rejection_reason = result.relevance_reason`.
        - `scraped_tweets.status = 'rejected'`.
      - اگر `is_relevant=true`:
        - `scraped_tweets.status = 'approved'`.
   d. `cron_health` آپدیت کن.

**محدودیت‌های اختصاصی تسک:**
- batch size = ۱۰ — نه بیشتر (جلوگیری از timeout).
- اگر OpenAI خطا داد، توئیت `status='new'` بماند برای retry بعدی.
- `confidence` در `raw_data` یا فیلد اضافی ذخیره نشود — فعلاً فقط تصمیم binary.
- اگر `ai_filter_prompt` خالی بود → skip پروژه.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/openai_client.ts", "supabase/functions/_shared/supabase_client.ts", "supabase/functions/_shared/vault.ts", "supabase/functions/_shared/utils.ts"]`

---

### تسک ۱۹: Edge Function ai-reply-generator

**عنوان:** تولید ریپلای با CTA توسط OpenAI

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/ai-reply-generator/index.ts` بساز.
2. `Deno.serve` با POST handler.
3. منطق:
   a. `scraped_tweets` با `status='approved'` را در batch ۵ تایی بخوان.
   b. برای هر پروژه، `project.ai_reply_prompt` و `project.business_info` را بخوان.
   c. برای هر توئیت:
      - `OpenAIClient.generateReply({ systemPrompt, businessInfo, tweetText, tweetAuthor, tweetUrl })` فراخوانی.
      - در `generated_replies` درج کن:
        - `reply_text = result.reply_text`
        - `cta_type = result.cta_type`
        - `ai_confidence_score = result.confidence`
        - `ai_reasoning = result.reasoning`
        - `status = 'queued'`
      - `scraped_tweets.status = 'reply_generated'`.
   d. `cron_health` آپدیت کن.

**محدودیت‌های اختصاصی تسک:**
- batch size = ۵.
- اگر OpenAI خطا داد، توئیت `status='approved'` بماند.
- `reply_text` باید ۲۸۰ کاراکتر یا کمتر باشد — اگر بیشتر بود، هشدار در log.
- اگر `ai_reply_prompt` خالی بود → skip.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/openai_client.ts", "supabase/functions/_shared/supabase_client.ts", "supabase/functions/_shared/vault.ts", "supabase/functions/_shared/utils.ts", "supabase/functions/ai-filter/index.ts"]`

---

## فاز ۵: Edge Functions — تحویل و پست

---

### تسک ۲۰: Edge Function dispatch-telegram

**عنوان:** تحویل متن قابل‌کپی + لینک به تلگرام (manual) یا پست خودکار (auto — فقط mention/quote)

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/dispatch-telegram/index.ts` بساز.
2. `Deno.serve` با POST handler.
3. منطق:
   a. `generated_replies` با `status='queued'` را در batch ۵ تایی بخوان.
   b. برای هر ریپلای، پروژه و توئیت اصلی را join کن.
   c. اگر `project.post_mode='manual'` (پیش‌فرض):
      - `TelegramClient.sendReplyProposal({ chatId, originalTweetText, originalTweetUrl, replyText, replyId })` فراخوانی.
      - **متن ریپلای باید قابل‌کپی باشد** — در code block یا quote ارسال شود.
      - **لینک توئیت اصلی باید در پیام باشد** تا کاربر مستقیماً به توئیت برود.
      - دکمه‌ها: [✅ پست کردم] [✏️ ویرایش] [❌ رد]
        - دکمه «پست کردم» فقط status را آپدیت می‌کند — **هیچ API توئیتری صدا زده نمی‌شود**.
        - کاربر متن را کپی می‌کند و خودش در اپلیکیشن توئیتر پست می‌کند.
      - در `telegram_messages` درج کن: `telegram_message_id`, `chat_id`, `generated_reply_id`.
      - `generated_replies.status = 'dispatched'`.
   d. اگر `project.post_mode='auto'`:
      - بررسی `isTweetMentioningHandle(tweet, project.twitter_handle)`.
      - اگر mention/quote بود → مستقیماً `postToTwitter(reply, tweet, project)` فراخوانی (تابع داخلی یا fetch به twitter-post).
      - اگر نبود → `generated_replies.status = 'failed'` با دلیل «توئیت اکانت را mention نکرده — حالت auto فقط برای mention/quote مجاز است».
   e. `cron_health` آپدیت کن.

**محدودیت‌های اختصاصی تسک:**
- اگر `telegram_chat_id` خالی بود → skip و لاگ خطا.
- اگر Telegram API خطا داد → `status='queued'` بماند.
- **در حالت manual هیچ فراخوانی API توئیتری انجام نشود** — فقط تلگرام.
- برای حالت auto، قبل از پست حتماً قانون mention/quote بررسی شود.
- `replyId` در `callback_data` باید کوتاه باشد — از `generated_replies.id` استفاده کن (uuid).

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/telegram_client.ts", "supabase/functions/_shared/twitter_client.ts", "supabase/functions/_shared/supabase_client.ts", "supabase/functions/_shared/vault.ts", "supabase/functions/_shared/utils.ts"]`

---

### تسک ۲۱: Edge Function telegram-webhook

**عنوان:** دریافت callback از تلگرام (تأیید/رد/ویرایش) — بدون فراخوانی API توئیتر در حالت manual

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/telegram-webhook/index.ts` بساز.
2. `Deno.serve` با POST handler.
3. منطق:
   a. body را parse کن — به دنبال `callback_query` بگرد.
   b. `callback_query.data` را parse کن — فرمت `action:replyId`.
   c. `callback_query.id` را استخراج کن.
   d. `TelegramClient.answerCallbackQuery(callbackQueryId)` فراخوانی (برای بستن loading).
   e. بر اساس action:
      - `posted` (کاربر تأیید کرد که پست کرده):
        - `generated_replies.status='posted_by_user'`.
        - `TelegramClient.editMessageText` با «✅ ثبت شد — پست شد».
        - **هیچ API توئیتری صدا زده نمی‌شود** — کاربر خودش دستی پست کرده.
      - `reject`:
        - `generated_replies.status='rejected_by_user'`.
        - در `rejected_tweets` درج کن.
        - `TelegramClient.editMessageText` با «❌ رد شد».
      - `edit`:
        - `TelegramClient.editMessageText` با پیام «لطفاً متن جدید را بفرستید».
        - `generated_replies.status` را موقتاً روی یک حالت انتظار بگذار (یا از reply در تلگرام استفاده کن).
   f. اگر body شامل `message` بود (نه callback) و این message یک reply به پیام ویرایش بود:
      - متن جدید را به‌عنوان ریپلای ویرایش‌شده ذخیره کن.
      - `generated_replies.reply_text` را آپدیت کن.
   g. اگر body شامل `message` معمولی بود → help text.

**محدودیت‌های اختصاصی تسک:**
- `callback_data` حداکثر ۶۴ بایت — uuid ممکن است طولانی باشد؛ اگر مشکل بود، از ID عددی استفاده کن.
- اگر action نامعتبر بود → `answerCallbackQuery` با پیام خطا.
- **در حالت manual هیچ فراخوانی API توئیتری انجام نشود.**
- اگر پروژه روی `auto` است و کاربر دکمه «پست کردم» زد → فقط status آپدیت شود.
- webhook URL باید در BotFather تنظیم شود — کامنت اضافه کن.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/telegram_client.ts", "supabase/functions/_shared/twitter_client.ts", "supabase/functions/_shared/supabase_client.ts", "supabase/functions/_shared/vault.ts", "supabase/functions/_shared/utils.ts", "supabase/functions/dispatch-telegram/index.ts"]`

---

### تسک ۲۲: Edge Function twitter-post

**عنوان:** پست خودکار ریپلای به X API v2 — فقط حالت auto و فقط mention/quote

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/twitter-post/index.ts` بساز.
2. `Deno.serve` با POST handler.
3. منطق:
   a. body شامل `reply_id` (از dispatch-telegram در حالت auto).
   b. `generated_replies` و `scraped_tweets` را join کن.
   c. پروژه را بخوان — **اگر `post_mode='manual'` → خطا: این تابع فقط در حالت auto قابل فراخوانی است**.
   d. توکن OAuth را از Vault بخوان — اگر expired، `TwitterClient.refreshAccessToken` فراخوانی.
   e. بررسی `isTweetMentioningHandle(tweet, project.twitter_handle)`.
   f. اگر mention/quote نبود → `generated_replies.status='failed'` با دلیل «قانون X (فوریه ۲۰۲۶): پست خودکار فقط برای mention/quote مجاز است. برای این توئیت از حالت manual استفاده کنید».
   g. `TwitterClient.postTweet({ text: reply.reply_text, inReplyToTweetId: tweet.tweet_id, accessToken })` فراخوانی.
   h. اگر موفق:
      - `generated_replies.status='posted'`, `posted_tweet_id`, `posted_at=now()`.
      - `scraped_tweets.status='posted'`.
   i. اگر ۴29:
      - `generated_replies.status='queued'` (برای retry بعدی).
      - لاگ `x-rate-limit-reset`.
   j. اگر 403:
      - `generated_replies.status='failed'` با دلیل «Forbidden — قانون mention/quote».
   k. `cron_health` آپدیت کن.

**محدودیت‌های اختصاصی تسک:**
- **این تابع فقط در حالت `auto` فراخوانی شود** — در حالت `manual` هیچ‌وقت صدا زده نمی‌شود.
- فقط از dispatch-telegram (auto mode) فراخوانی می‌شود.
- refresh token باید در Vault آپدیت شود بعد از refresh.
- هیچ پستی بدون بررسی mention/quote انجام نشود.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/twitter_client.ts", "supabase/functions/_shared/supabase_client.ts", "supabase/functions/_shared/vault.ts", "supabase/functions/_shared/utils.ts", "supabase/functions/dispatch-telegram/index.ts"]`

---

### تسک ۲۲.۵: Edge Function manage-project-settings

**عنوان:** مدیریت کلیدها و تنظیمات پروژه — کاربر از محیط برنامه کلیدها را وارد می‌کند

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/manage-project-settings/index.ts` بساز.
2. `Deno.serve` با POST handler.
3. این تابع از فرانت‌اند (محیط برنامه) فراخوانی می‌شود — نه از pg_cron.
4. عملیات‌ها بر اساس `action` در body:
   - `save_keys`: ذخیره کلیدهای پروژه در Vault
     - body شامل: `project_id`, `apify_token`, `openai_api_key`, `telegram_bot_token`, `twitter_client_id`, `twitter_client_secret`
     - هر کلید را با `vault.create_secret()` یا آپدیت در Vault ذخیره کن با کلید `project_{project_id}_{service_name}`
     - **هیچ کلیدی در دیتابیس plaintext ذخیره نشود** — فقط در Vault.
     - بعد از ذخیره، `projects.has_keys = true` را آپدیت کن.
   - `get_key_status`: بررسی اینکه کدام کلیدها تنظیم شده‌اند
     - برای هر سرویس بررسی کن آیا کلید در Vault وجود دارد.
     - برگردان: `{ apify: true/false, openai: true/false, telegram: true/false, twitter: true/false }`
     - **مقدار کلیدها را برنگردان** — فقط وجود/عدم وجود.
   - `update_settings`: آپدیت تنظیمات پروژه
     - body شامل: `project_id`, `name`, `business_info`, `ai_filter_prompt`, `ai_reply_prompt`, `search_terms`, `post_mode`, `scrape_interval_hours`, `telegram_chat_id`, `twitter_handle`
     - در جدول `projects` آپدیت کن.
   - `add_apify_actor`: اضافه کردن Actor جدید به پروژه
     - body شامل: `project_id`, `actor_id`, `label`, `priority`, `monthly_budget_usd`
     - در جدول `apify_actors` درج کن.
5. احراز هویت: بررسی `Authorization` header با Supabase JWT — فقط صاحب پروژه می‌تواند کلیدها را مدیریت کند.

**محدودیت‌های اختصاصی تسک:**
- **هیچ مقدار کلیدی در response برگردانده نشود** — فقط status.
- احراز هویت الزامی است — بدون JWT معتبر، درخواست رد شود.
- `apify_token` در Vault با کلید `project_{id}_apify_token` ذخیره شود.
- `openai_api_key` در Vault با کلید `project_{id}_openai_key` ذخیره شود.
- `telegram_bot_token` در Vault با کلید `project_{id}_telegram_token` ذخیره شود.
- Twitter OAuth credentials در Vault با کلید `project_{id}_twitter_client_id` و `project_{id}_twitter_client_secret` ذخیره شوند.
- Twitter access/refresh tokens بعد از OAuth flow در Vault با کلید `project_{id}_twitter_access_token` و `project_{id}_twitter_refresh_token` ذخیره شوند.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/supabase_client.ts", "supabase/functions/_shared/vault.ts", "supabase/functions/_shared/utils.ts"]`

---

### تسک ۲۳: Edge Function cleanup-rejected و twitter-oauth-callback

**عنوان:** پاکسازی روزانه و OAuth callback توئیتر

**راهنمای پیاده‌سازی فنی:**
1. فایل `supabase/functions/cleanup-rejected/index.ts` بساز:
   - `Deno.serve` با POST handler.
   - `DELETE FROM rejected_tweets WHERE rejected_at < now() - interval '24 hours'`.
   - تعداد رکوردهای حذف‌شده را لاگ کن.
   - `cron_health` آپدیت کن.
2. فایل `supabase/functions/twitter-oauth-callback/index.ts` بساز:
   - `Deno.serve` با GET handler.
   - `code` و `state` را از query params بخوان.
   - `state` شامل `project_id` باشد (برای مپ کردن توکن به پروژه).
   - POST `https://api.twitter.com/2/oauth2/token` با `grant_type=authorization_code`.
   - `access_token` و `refresh_token` را در Vault با کلید `twitter_token_{project_id}` ذخیره کن.
   - ریدایرکت کاربر به صفحه تأیید (یا پیام ساده HTML).

**محدودیت‌های اختصاصی تسک:**
- `cleanup-rejected` فقط DELETE انجام دهد — هیچ پردازش دیگری نکند.
- `twitter-oauth-callback` فقط GET باشد (redirect از Twitter).
- `state` باید قبل از استفاده validate شود (جلوگیری از CSRF).
- توکن‌ها در Vault ذخیره شوند — نه در جدول.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "supabase/functions/_shared/types.ts", "supabase/functions/_shared/twitter_client.ts", "supabase/functions/_shared/supabase_client.ts", "supabase/functions/_shared/vault.ts", "supabase/functions/_shared/utils.ts"]`

---

## فاز ۶: تست و استقرار

---

### تسک ۲۴: فایل‌های پیکربندی نهایی و README

**عنوان:** فایل‌های پیکربندی، gitignore و مستندات راه‌اندازی

**راهنمای پیاده‌سازی فنی:**
1. فایل `.gitignore` در ریشه بساز:
   - `node_modules/`, `.env`, `.env.local`, `supabase/.branches`, `.DS_Store`
   - `*.log`
2. فایل `README.md` در ریشه بساز با بخش‌های:
   - معرفی پروژه (۱ پاراگراف)
   - پیش‌نیازها (Supabase CLI, Deno, Apify account, OpenAI key, Twitter dev account, Telegram bot token)
   - راه‌اندازی محلی (`supabase init`, `supabase start`, `supabase db reset`)
   - تنظیم Vault secrets (لیست کلیدها و نحوه تنظیم از Dashboard)
   - تنظیم Telegram webhook (نحوه setWebhook با BotFather)
   - تنظیم Twitter OAuth (نحوه ساخت app و دریافت client_id/secret)
   - نحوه اجرای دستی هر Edge Function برای تست
3. فایل `deno.json` را با import map کامل کن:
   - مسیر `_shared/` ماژول‌ها
   - `supabase-js` و وابستگی‌ها

**محدودیت‌های اختصاصی تسک:**
- README به فارسی نوشته شود.
- هیچ کلید یا توکن واقعی در فایل‌ها نباشد.
- دستورات `supabase` CLI دقیق و قابل کپی باشند.

**CONTEXT_FILES:** `["doks/ARCHITECTURE.md", "doks/PROJECT.md", "supabase/config.toml", "supabase/.env.example"]`

---

## خلاصه ترتیب اجرا

| فاز | تسک‌ها | خروجی |
|---|---|---|
| ۱ | ۱ → ۹ | دیتابیس کامل، مایگریشن‌ها، seed، تنظیمات |
| ۲ | ۱۰ → ۱۵ | کلاینت‌های مشترک (Supabase, Apify, OpenAI, Twitter, Telegram, Vault) |
| ۳ | ۱۶ → ۱۷ | زنجیره اسکرپ (trigger + results) |
| ۴ | ۱۸ → ۱۹ | زنجیره AI (filter + reply generator) |
| ۵ | ۲۰ → ۲۳ | تحویل و پست (telegram dispatch, webhook, twitter post, cleanup, oauth) |
| ۶ | ۲۴ | پیکربندی نهایی و مستندات |

> **نکته:** تسک‌های ۱ تا ۹ ترتیبی هستند (هر کس به قبلی وابسته است). تسک‌های ۱۰ تا ۱۵ می‌توانند موازی شوند (فایل‌های مستقل در `_shared/`). تسک‌های ۱۶ به بعد ترتیبی بر اساس وابستگی به کلاینت‌ها.