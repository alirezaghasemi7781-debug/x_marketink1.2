// types.ts — تایپ‌های مشترک بین همه Edge Functions
// هیچ `any` استفاده نشده — همه تایپ‌ها صریح هستند.

// =================== جدول projects ===================
export interface Project {
  id: string;
  name: string;
  business_info: BusinessInfo;
  ai_filter_prompt: string;
  ai_reply_prompt: string;
  search_terms: string[];
  twitter_handle: string | null;
  twitter_user_id: string | null;
  post_mode: "manual" | "auto";
  scrape_interval_hours: number;
  is_active: boolean;
  telegram_chat_id: string | null;
  has_keys: boolean;
  created_at: string;
  updated_at: string;
}

export interface BusinessInfo {
  name: string;
  industry: string;
  value_proposition: string;
  brand_tone: string;
  [key: string]: unknown;
}

// =================== جدول apify_actors ===================
export interface ApifyActor {
  id: string;
  project_id: string;
  actor_id: string;
  vault_key: string | null;
  label: string;
  priority: number;
  monthly_budget_usd: number;
  current_month_usage_usd: number;
  usage_reset_date: string;
  is_active: boolean;
  last_run_at: string | null;
  created_at: string;
}

// =================== جدول scraped_tweets ===================
export type ScrapedTweetStatus =
  | "new"
  | "filtering"
  | "approved"
  | "rejected"
  | "reply_generated"
  | "dispatched"
  | "posted"
  | "failed";

export interface ScrapedTweet {
  id: string;
  project_id: string;
  apify_actor_id: string | null;
  tweet_id: string;
  tweet_url: string;
  text: string;
  author_username: string;
  author_id: string | null;
  author_followers: number | null;
  created_at_tweet: string | null;
  lang: string | null;
  like_count: number;
  retweet_count: number;
  reply_count: number;
  quote_count: number;
  bookmark_count: number;
  is_reply: boolean;
  is_quote: boolean;
  is_retweet: boolean;
  quote_id: string | null;
  tweet_source: string | null;
  raw_data: ApifyDatasetItem | Record<string, unknown>;
  status: ScrapedTweetStatus;
  scraped_at: string;
}

// =================== جدول generated_replies ===================
export type GeneratedReplyStatus =
  | "queued"
  | "dispatched"
  | "approved_by_user"
  | "rejected_by_user"
  | "posted"
  | "failed";

export interface GeneratedReply {
  id: string;
  project_id: string;
  scraped_tweet_id: string;
  reply_text: string;
  cta_type: string | null;
  ai_confidence_score: number | null;
  ai_reasoning: string | null;
  status: GeneratedReplyStatus;
  posted_tweet_id: string | null;
  created_at: string;
  posted_at: string | null;
}

// =================== جدول rejected_tweets ===================
export interface RejectedTweet {
  id: string;
  project_id: string;
  tweet_id: string;
  rejection_reason: string;
  rejected_at: string;
}

// =================== جدول telegram_messages ===================
export type TelegramCallbackAction = "post" | "edit" | "reject" | null;

export interface TelegramMessage {
  id: string;
  project_id: string;
  generated_reply_id: string | null;
  telegram_message_id: string;
  chat_id: string;
  callback_action: TelegramCallbackAction;
  callback_at: string | null;
  created_at: string;
}

// =================== Apify API ===================

// input برای Apify actor (twitter-scraper-lite)
export interface ApifyRunInput {
  searchTerms?: string[];
  sort?: "Latest" | "Top" | "Latest + Top";
  maxItems?: number;
  startUrls?: string[];
  twitterHandles?: string[];
  conversationIds?: string[];
  tweetLanguage?: string;
  start?: string;
  end?: string;
  onlyVerifiedUsers?: boolean;
  onlyTwitterBlue?: boolean;
  onlyImage?: boolean;
  onlyVideo?: boolean;
  minimumRetweets?: number;
  minimumFavorites?: number;
  minimumReplies?: number;
  includeSearchTerms?: boolean;
}

// نویسنده توئیت در خروجی Apify (دقت: camelCase)
export interface ApifyTweetAuthor {
  type: string;
  userName: string;
  url: string;
  twitterUrl: string;
  id: string;
  name: string;
  isVerified: boolean;
  isBlueVerified: boolean;
  verifiedType?: string;
  profilePicture: string;
  followers: number;
  following: number;
}

// یک آیتم dataset از Apify — دقیقاً طبق output schema
// نکته مهم: فیلد "source:" نام فیلد با کولن است!
export interface ApifyDatasetItem {
  type: string;
  id: string;
  url: string;
  twitterUrl: string;
  text: string;
  retweetCount: number;
  replyCount: number;
  likeCount: number;
  quoteCount: number;
  bookmarkCount: number;
  createdAt: string; // "Fri Nov 24 17:49:36 +0000 2023"
  lang: string;
  quoteId?: string;
  isReply: boolean;
  isRetweet: boolean;
  isQuote: boolean;
  card: Record<string, unknown>;
  place: Record<string, unknown>;
  "source:": string;
  author: ApifyTweetAuthor;
  article?: Record<string, unknown>;
}

// run object از Apify API (فیلدهای استفاده‌شده)
export interface ApifyRunResponse {
  data: {
    id: string;
    status: string;
    defaultDatasetId?: string;
    finishedAt?: string;
    stats?: {
      totalOutputItems?: number;
    };
    usage?: {
      totalUsd?: number;
    };
    usageTotalUsd?: number;
  };
}

// =================== OpenAI ===================
export interface AIFilterResult {
  is_relevant: boolean;
  relevance_reason: string;
  confidence: number;
}

export interface AIReplyResult {
  reply_text: string;
  cta_type: string;
  confidence: number;
  reasoning: string;
}

// =================== Twitter ===================
export interface TwitterPostResponse {
  id: string;
  text: string;
}

// =================== درخواست‌های pg_cron به Edge Functions ===================
export interface CronJobRequest {
  project_id?: string;
}
