// supabase/functions/dispatch-telegram/index.ts
// تحویل متن قابل‌کپی + لینک به تلگرام (manual) یا پست خودکار (auto — فقط mention/quote).
// فراخوانده‌شده توسط pg_cron هر ۱ دقیقه.

import { getSupabaseClient } from "../_shared/supabase_client.ts";
import { getVaultSecret } from "../_shared/vault.ts";
import { TelegramClient } from "../_shared/telegram_client.ts";
import type {
  ApifyDatasetItem,
  GeneratedReply,
  Project,
} from "../_shared/types.ts";
import { isTweetMentioningHandle, logError, logInfo } from "../_shared/utils.ts";

const FUNCTION_NAME = "dispatch-telegram";
const BATCH_SIZE = 5;

interface QueuedReply extends GeneratedReply {
  post_mode: Project["post_mode"];
  telegram_chat_id: string | null;
  twitter_handle: string | null;
  tweet_text: string;
  tweet_url: string;
  tweet_id: string;
  raw_data: ApifyDatasetItem | Record<string, unknown>;
}

const AUTO_MENTION_FAIL_REASON =
  "توئیت اکانت را mention نکرده — حالت auto فقط برای mention/quote مجاز است";

// خواندن ریپلای‌های queued به‌هم‌با پروژه و توئیت اصلی
async function fetchQueuedReplies(): Promise<QueuedReply[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("generated_replies")
    .select(
      "*, post_mode:projects!inner(post_mode), telegram_chat_id:projects!inner(telegram_chat_id), twitter_handle:projects!inner(twitter_handle), tweet_text:scraped_tweets!inner(text), tweet_url:scraped_tweets!inner(tweet_url), tweet_id:scraped_tweets!inner(tweet_id), raw_data:scraped_tweets!inner(raw_data)",
    )
    .eq("status", "queued")
    .order("created_at", { ascending: true })
    .limit(BATCH_SIZE);

  if (error) throw error;
  if (!data) return [];

  // نرمال‌سازی نتیجه join تخت
  return (data as unknown as Array<Record<string, unknown>>).map((row) => {
    const pick = <T>(v: T | T[] | undefined): T =>
      (Array.isArray(v) ? v[0] : v) as T;
    return {
      ...(row as unknown as GeneratedReply),
      post_mode: pick(row.post_mode as { post_mode: Project["post_mode"] })
        .post_mode,
      telegram_chat_id: pick(row.telegram_chat_id as {
        telegram_chat_id: string | null;
      }).telegram_chat_id,
      twitter_handle: pick(row.twitter_handle as {
        twitter_handle: string | null;
      }).twitter_handle,
      tweet_text: pick(row.tweet_text as { text: string }).text,
      tweet_url: pick(row.tweet_url as { tweet_url: string }).tweet_url,
      tweet_id: pick(row.tweet_id as { tweet_id: string }).tweet_id,
      raw_data: pick(row.raw_data as {
        raw_data: ApifyDatasetItem | Record<string, unknown>;
      }).raw_data,
    } as QueuedReply;
  });
}

// تحویل در حالت manual — فقط تلگرام، هیچ API توئیتری صدا زده نمی‌شود
async function dispatchManual(
  telegram: TelegramClient,
  reply: QueuedReply,
): Promise<void> {
  if (!reply.telegram_chat_id) {
    logInfo(
      FUNCTION_NAME,
      `ریپلای ${reply.id} — telegram_chat_id خالی — skip`,
    );
    return;
  }

  const { messageId } = await telegram.sendReplyProposal({
    chatId: reply.telegram_chat_id,
    originalTweetText: reply.tweet_text,
    originalTweetUrl: reply.tweet_url,
    replyText: reply.reply_text,
    replyId: reply.id,
  });

  const supabase = getSupabaseClient();
  // ثبت پیام تلگرام
  await supabase.from("telegram_messages").insert({
    project_id: reply.project_id,
    generated_reply_id: reply.id,
    telegram_message_id: messageId,
    chat_id: reply.telegram_chat_id,
  });
  // آپدیت status
  await supabase
    .from("generated_replies")
    .update({ status: "dispatched" })
    .eq("id", reply.id);

  logInfo(FUNCTION_NAME, `ریپلای ${reply.id} به تلگرام ارسال شد`);
}

// تحویل در حالت auto — فقط mention/quote، از طریق twitter-post
async function dispatchAuto(reply: QueuedReply): Promise<void> {
  // بررسی قانون mention/quote (X فوریه ۲۰۲۶)
  const tweet = reply.raw_data as ApifyDatasetItem;
  const handle = reply.twitter_handle ?? "";
  const isMention = isTweetMentioningHandle(tweet, handle);

  const supabase = getSupabaseClient();
  if (!isMention) {
    await supabase
      .from("generated_replies")
      .update({ status: "failed", ai_reasoning: AUTO_MENTION_FAIL_REASON })
      .eq("id", reply.id);
    logInfo(FUNCTION_NAME, `ریپلای ${reply.id} — ${AUTO_MENTION_FAIL_REASON}`);
    return;
  }

  // فراخوانی twitter-post Edge Function (داخلی)
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const response = await fetch(
    `${supabaseUrl}/functions/v1/twitter-post`,
    {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ reply_id: reply.id }),
    },
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `twitter-post ناموفق (${response.status}): ${body.slice(0, 200)}`,
    );
  }
  logInfo(FUNCTION_NAME, `ریپلای ${reply.id} به twitter-post ارسال شد (auto)`);
}

// پردازش یک ریپلای
async function processReply(
  telegram: TelegramClient,
  reply: QueuedReply,
): Promise<void> {
  if (reply.post_mode === "auto") {
    await dispatchAuto(reply);
  } else {
    await dispatchManual(telegram, reply);
  }
}

// آپدیت cron_health
async function updateCronHealth(
  status: string,
  errorMessage?: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();
  const update: Record<string, unknown> = {
    last_run_at: now,
    status,
    error_message: errorMessage ?? null,
  };
  if (status === "success") update.last_success_at = now;
  await supabase.from("cron_health").upsert(
    { job_name: FUNCTION_NAME, ...update },
    { onConflict: "job_name" },
  );
}

async function handleRequest(): Promise<Response> {
  let replies: QueuedReply[] = [];
  try {
    replies = await fetchQueuedReplies();
  } catch (error) {
    logError(FUNCTION_NAME, error);
    await updateCronHealth(
      "failed",
      error instanceof Error ? error.message : String(error),
    );
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "خطا" }),
      { status: 500 },
    );
  }

  if (replies.length === 0) {
    await updateCronHealth("idle");
    return new Response(JSON.stringify({ processed: 0 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const botToken = await getVaultSecret("telegram_bot_token");
  const telegram = new TelegramClient(botToken);

  let processed = 0;
  let lastError = "";
  for (const reply of replies) {
    try {
      await processReply(telegram, reply);
      processed++;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      logError(FUNCTION_NAME, error);
      // status='queued' بماند برای retry
    }
  }

  await updateCronHealth(processed > 0 ? "success" : "failed", lastError);
  return new Response(
    JSON.stringify({ processed, total: replies.length }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

Deno.serve(handleRequest);
