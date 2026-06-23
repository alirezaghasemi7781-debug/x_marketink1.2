// supabase/functions/ai-reply-generator/index.ts
// تولید ریپلای با CTA توسط OpenAI.
// فراخوانده‌شده توسط pg_cron هر ۱ دقیقه.

import { getSupabaseClient } from "../_shared/supabase_client.ts";
import { getVaultSecret } from "../_shared/vault.ts";
import { OpenAIClient } from "../_shared/openai_client.ts";
import type { ScrapedTweet } from "../_shared/types.ts";
import { logError, logInfo } from "../_shared/utils.ts";

const FUNCTION_NAME = "ai-reply-generator";
const BATCH_SIZE = 5;
const MAX_REPLY_CHARS = 280;

interface ApprovedTweet extends ScrapedTweet {
  ai_reply_prompt: string;
  business_info: unknown;
}

// خواندن توئیت‌های تأییدشده به‌هم‌با اطلاعات پروژه (batch ۵)
async function fetchApprovedTweets(): Promise<ApprovedTweet[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("scraped_tweets")
    .select(
      "*, ai_reply_prompt:projects!inner(ai_reply_prompt), business_info:projects!inner(business_info)",
    )
    .eq("status", "approved")
    .order("scraped_at", { ascending: true })
    .limit(BATCH_SIZE);

  if (error) throw error;
  if (!data) return [];

  return (data as unknown as Array<Record<string, unknown>>).map((row) => {
    const promptRow = row.ai_reply_prompt as
      | { ai_reply_prompt: string }
      | { ai_reply_prompt: string }[];
    const infoRow = row.business_info as
      | { business_info: unknown }
      | { business_info: unknown }[];
    return {
      ...(row as unknown as ScrapedTweet),
      ai_reply_prompt: Array.isArray(promptRow)
        ? promptRow[0]?.ai_reply_prompt
        : promptRow?.ai_reply_prompt,
      business_info: Array.isArray(infoRow)
        ? infoRow[0]?.business_info
        : infoRow?.business_info,
    } as ApprovedTweet;
  });
}

// تولید ریپلای برای یک توئیت
async function generateForTweet(
  client: OpenAIClient,
  tweet: ApprovedTweet,
): Promise<void> {
  if (!tweet.ai_reply_prompt) {
    logInfo(
      FUNCTION_NAME,
      `پروژه توئیت ${tweet.id} ai_reply_prompt خالی دارد — skip`,
    );
    return;
  }

  const result = await client.generateReply({
    systemPrompt: tweet.ai_reply_prompt,
    businessInfo: tweet.business_info as never,
    tweetText: tweet.text,
    tweetAuthor: tweet.author_username,
    tweetUrl: tweet.tweet_url,
  });

  if (result.reply_text.length > MAX_REPLY_CHARS) {
    console.warn(
      `هشدار: ریپلای برای توئیت ${tweet.id} بیش از ${MAX_REPLY_CHARS} کاراکتر است`,
    );
  }

  const supabase = getSupabaseClient();
  await supabase.from("generated_replies").insert({
    project_id: tweet.project_id,
    scraped_tweet_id: tweet.id,
    reply_text: result.reply_text,
    cta_type: result.cta_type,
    ai_confidence_score: result.confidence,
    ai_reasoning: result.reasoning,
    status: "queued",
  });

  await supabase
    .from("scraped_tweets")
    .update({ status: "reply_generated" })
    .eq("id", tweet.id);

  logInfo(FUNCTION_NAME, `ریپلای برای توئیت ${tweet.id} تولید شد`);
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
  let tweets: ApprovedTweet[] = [];
  try {
    tweets = await fetchApprovedTweets();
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

  if (tweets.length === 0) {
    await updateCronHealth("idle");
    return new Response(JSON.stringify({ processed: 0 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const apiKey = await getVaultSecret("openai_api_key");
  const client = new OpenAIClient(apiKey);

  let processed = 0;
  let lastError = "";
  for (const tweet of tweets) {
    try {
      await generateForTweet(client, tweet);
      processed++;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      logError(FUNCTION_NAME, error);
      // توئیت 'approved' بماند برای retry
    }
  }

  await updateCronHealth(processed > 0 ? "success" : "failed", lastError);
  return new Response(
    JSON.stringify({ processed, total: tweets.length }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

Deno.serve(handleRequest);
