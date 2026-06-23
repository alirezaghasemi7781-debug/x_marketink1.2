// supabase/functions/twitter-post/index.ts
// پست خودکار ریپلای به X API v2 — فقط حالت auto و فقط mention/quote.
// فقط از dispatch-telegram (حالت auto) فراخوانی می‌شود.

import { getSupabaseClient } from "../_shared/supabase_client.ts";
import { getVaultSecret } from "../_shared/vault.ts";
import {
  ForbiddenError,
  RateLimitError,
  TokenExpiredError,
  TwitterClient,
} from "../_shared/twitter_client.ts";
import type {
  ApifyDatasetItem,
  GeneratedReply,
  Project,
  ScrapedTweet,
} from "../_shared/types.ts";
import { isTweetMentioningHandle, logError, logInfo } from "../_shared/utils.ts";

const FUNCTION_NAME = "twitter-post";

const MANUAL_ONLY_ERROR =
  "این تابع فقط در حالت auto قابل فراخوانی است";
const MENTION_FAIL_REASON =
  "قانون X (فوریه ۲۰۲۶): پست خودکار فقط برای mention/quote مجاز است. برای این توئیت از حالت manual استفاده کنید";
const FORBIDDEN_REASON = "Forbidden — قانون mention/quote";

interface TwitterPostRequest {
  reply_id: string;
}

interface ReplyContext extends GeneratedReply {
  post_mode: Project["post_mode"];
  twitter_handle: string | null;
  tweet_id: string;
  raw_data: ApifyDatasetItem | Record<string, unknown>;
}

// خواندن ریپلای + توئیت + پروژه با join
async function fetchContext(
  replyId: string,
): Promise<ReplyContext | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("generated_replies")
    .select(
      "*, post_mode:projects!inner(post_mode), twitter_handle:projects!inner(twitter_handle), tweet_id:scraped_tweets!inner(tweet_id), raw_data:scraped_tweets!inner(raw_data)",
    )
    .eq("id", replyId)
    .maybeSingle();

  if (error || !data) return null;
  const row = data as unknown as Record<string, unknown>;
  const pick = <T>(v: T | T[] | undefined): T =>
    (Array.isArray(v) ? v[0] : v) as T;
  return {
    ...(row as unknown as GeneratedReply),
    post_mode: pick(row.post_mode as { post_mode: Project["post_mode"] })
      .post_mode,
    twitter_handle: pick(row.twitter_handle as {
      twitter_handle: string | null;
    }).twitter_handle,
    tweet_id: pick(row.tweet_id as { tweet_id: string }).tweet_id,
    raw_data: pick(row.raw_data as {
      raw_data: ApifyDatasetItem | Record<string, unknown>;
    }).raw_data,
  } as ReplyContext;
}

// رفرش توکن OAuth و آپدیت در Vault
async function ensureFreshToken(
  client: TwitterClient,
  projectId: string,
): Promise<string> {
  const accessTokenKey = `project_${projectId}_twitter_access_token`;
  const refreshTokenKey = `project_${projectId}_twitter_refresh_token`;
  const clientId = await getVaultSecret(
    `project_${projectId}_twitter_client_id`,
  );
  const clientSecret = await getVaultSecret(
    `project_${projectId}_twitter_client_secret`,
  );
  const refreshToken = await getVaultSecret(refreshTokenKey);

  const refreshed = await client.refreshAccessToken({
    clientId,
    clientSecret,
    refreshToken,
  });

  // آپدیت توکن‌ها در Vault
  const supabase = getSupabaseClient();
  await supabase.rpc("vault_update_secret", {
    secret_name: accessTokenKey,
    new_secret: refreshed.accessToken,
  }).then(() => undefined, () => undefined);
  await supabase.rpc("vault_update_secret", {
    secret_name: refreshTokenKey,
    new_secret: refreshed.refreshToken,
  }).then(() => undefined, () => undefined);

  return refreshed.accessToken;
}

async function handleRequest(req: Request): Promise<Response> {
  const body = await req.json().catch(() => null) as
    | TwitterPostRequest
    | null;
  if (!body?.reply_id) {
    return new Response(JSON.stringify({ error: "reply_id الزامی است" }), {
      status: 400,
    });
  }

  const supabase = getSupabaseClient();
  const ctx = await fetchContext(body.reply_id);
  if (!ctx) {
    return new Response(JSON.stringify({ error: "ریپلای یافت نشد" }), {
      status: 404,
    });
  }

  // فقط حالت auto مجاز است
  if (ctx.post_mode !== "auto") {
    return new Response(
      JSON.stringify({ error: MANUAL_ONLY_ERROR }),
      { status: 403 },
    );
  }

  // بررسی قانون mention/quote (X فوریه ۲۰۲۶)
  const tweet = ctx.raw_data as ApifyDatasetItem;
  const handle = ctx.twitter_handle ?? "";
  if (!isTweetMentioningHandle(tweet, handle)) {
    await supabase
      .from("generated_replies")
      .update({ status: "failed", ai_reasoning: MENTION_FAIL_REASON })
      .eq("id", ctx.id);
    return new Response(
      JSON.stringify({ error: MENTION_FAIL_REASON }),
      { status: 403 },
    );
  }

  // پست به X
  const accessTokenKey = `project_${ctx.project_id}_twitter_access_token`;
  let accessToken = await getVaultSecret(accessTokenKey).catch(() => null);
  const client = new TwitterClient();

  try {
    if (!accessToken) {
      accessToken = await ensureFreshToken(client, ctx.project_id);
    }
    const result = await client.postTweet({
      text: ctx.reply_text,
      inReplyToTweetId: ctx.tweet_id,
      accessToken,
    });

    // موفق
    await supabase
      .from("generated_replies")
      .update({
        status: "posted",
        posted_tweet_id: result.id,
        posted_at: new Date().toISOString(),
      })
      .eq("id", ctx.id);
    await supabase
      .from("scraped_tweets")
      .update({ status: "posted" })
      .eq("id", ctx.scraped_tweet_id);
    logInfo(FUNCTION_NAME, `ریپلای ${ctx.id} پست شد (${result.id})`);
    return new Response(
      JSON.stringify({ posted: true, tweet_id: result.id }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  } catch (error) {
    if (error instanceof RateLimitError) {
      // retry بعدی
      const rl = client.getRateLimitInfo();
      await supabase
        .from("generated_replies")
        .update({ status: "queued" })
        .eq("id", ctx.id);
      logInfo(
        FUNCTION_NAME,
        `ریپلای ${ctx.id} rate-limited — retry در ${rl?.resetAt.toISOString()}`,
      );
      return new Response(
        JSON.stringify({ error: "rate-limited", retry: true }),
        { status: 429 },
      );
    }
    if (error instanceof ForbiddenError) {
      await supabase
        .from("generated_replies")
        .update({ status: "failed", ai_reasoning: FORBIDDEN_REASON })
        .eq("id", ctx.id);
      return new Response(
        JSON.stringify({ error: FORBIDDEN_REASON }),
        { status: 403 },
      );
    }
    if (error instanceof TokenExpiredError) {
      // رفرش و retry یک‌بار
      accessToken = await ensureFreshToken(client, ctx.project_id);
      const retryResult = await client.postTweet({
        text: ctx.reply_text,
        inReplyToTweetId: ctx.tweet_id,
        accessToken,
      });
      await supabase
        .from("generated_replies")
        .update({
          status: "posted",
          posted_tweet_id: retryResult.id,
          posted_at: new Date().toISOString(),
        })
        .eq("id", ctx.id);
      return new Response(
        JSON.stringify({ posted: true, tweet_id: retryResult.id }),
        { status: 200 },
      );
    }
    logError(FUNCTION_NAME, error);
    await supabase
      .from("generated_replies")
      .update({
        status: "failed",
        ai_reasoning: error instanceof Error ? error.message : "خطای ناشناخته",
      })
      .eq("id", ctx.id);
    return new Response(
      JSON.stringify({ error: "خطای پست" }),
      { status: 500 },
    );
  }
}

Deno.serve(handleRequest);
