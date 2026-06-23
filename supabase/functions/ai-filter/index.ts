// supabase/functions/ai-filter/index.ts
// فیلتر تطبیق توئیت‌ها با OpenAI Structured Output.
// فراخوانده‌شده توسط pg_cron هر ۱ دقیقه.

import { getSupabaseClient } from "../_shared/supabase_client.ts";
import { getVaultSecret } from "../_shared/vault.ts";
import { OpenAIClient } from "../_shared/openai_client.ts";
import type { Project, ScrapedTweet } from "../_shared/types.ts";
import { logError, logInfo } from "../_shared/utils.ts";

const FUNCTION_NAME = "ai-filter";
const BATCH_SIZE = 10;

interface TweetWithProject extends ScrapedTweet {
  project_ai_filter_prompt: string;
  project_business_info: unknown;
}

// خواندن توئیت‌های جدید به‌هم‌با اطلاعات پروژه (batch ۱۰)
async function fetchNewTweets(): Promise<TweetWithProject[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("scraped_tweets")
    .select(
      "*, project_ai_filter_prompt:projects!inner(ai_filter_prompt), project_business_info:projects!inner(business_info)",
    )
    .eq("status", "new")
    .order("scraped_at", { ascending: true })
    .limit(BATCH_SIZE);

  if (error) throw error;
  if (!data) return [];

  // نرمال‌سازی نتیجه join
  return (data as unknown as Array<Record<string, unknown>>).map((row) => {
    const projectPrompt = row.project_ai_filter_prompt as
      | { ai_filter_prompt: string }
      | { ai_filter_prompt: string }[];
    const projectInfo = row.project_business_info as
      | { business_info: unknown }
      | { business_info: unknown }[];
    const prompt = Array.isArray(projectPrompt)
      ? projectPrompt[0]?.ai_filter_prompt
      : projectPrompt?.ai_filter_prompt;
    const info = Array.isArray(projectInfo)
      ? projectInfo[0]?.business_info
      : projectInfo?.business_info;
    return { ...(row as unknown as ScrapedTweet) } as TweetWithProject & {
      project_ai_filter_prompt: string;
      project_business_info: unknown;
    };
  });
}

// فیلتر یک توئیت با OpenAI
async function filterOneTweet(
  client: OpenAIClient,
  tweet: TweetWithProject & {
    project_ai_filter_prompt: string;
    project_business_info: unknown;
  },
): Promise<void> {
  if (!tweet.project_ai_filter_prompt) {
    logInfo(
      FUNCTION_NAME,
      `پروژه توئیت ${tweet.id} ai_filter_prompt خالی دارد — skip`,
    );
    return;
  }

  const result = await client.filterTweet({
    systemPrompt: tweet.project_ai_filter_prompt,
    businessInfo: tweet.project_business_info as never,
    tweetText: tweet.text,
    tweetAuthor: tweet.author_username,
  });

  const supabase = getSupabaseClient();
  if (!result.is_relevant) {
    // رد کردن
    await supabase.from("rejected_tweets").insert({
      project_id: tweet.project_id,
      tweet_id: tweet.tweet_id,
      rejection_reason: result.relevance_reason,
    });
    await supabase
      .from("scraped_tweets")
      .update({ status: "rejected" })
      .eq("id", tweet.id);
    logInfo(FUNCTION_NAME, `توئیت ${tweet.id} رد شد`);
  } else {
    // تأیید
    await supabase
      .from("scraped_tweets")
      .update({ status: "approved" })
      .eq("id", tweet.id);
    logInfo(FUNCTION_NAME, `توئیت ${tweet.id} تأیید شد`);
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
  let tweets: TweetWithProject[] = [];
  try {
    tweets = await fetchNewTweets();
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
      await filterOneTweet(client, tweet);
      processed++;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      logError(FUNCTION_NAME, error);
      // توئیت 'new' بماند برای retry
    }
  }

  await updateCronHealth(processed > 0 ? "success" : "failed", lastError);
  return new Response(
    JSON.stringify({ processed, total: tweets.length }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

Deno.serve(handleRequest);
