// supabase/functions/scrape-results/index.ts
// Poll کردن وضعیت Apify runs، دریافت dataset items، ذخیره توئیت‌ها.
// فراخوانده‌شده توسط pg_cron هر ۲ دقیقه.

import { ApifyClient } from "../_shared/apify_client.ts";
import { getSupabaseClient } from "../_shared/supabase_client.ts";
import { getVaultSecret } from "../_shared/vault.ts";
import type {
  ApifyActor,
  ApifyDatasetItem,
} from "../_shared/types.ts";
import { logError, logInfo } from "../_shared/utils.ts";

const FUNCTION_NAME = "scrape-results";
const BATCH_SIZE = 100;

interface UsageLogRow {
  id: string;
  apify_actor_id: string;
  project_id: string;
  run_id: string;
}

// parse تاریخ Apify ("Fri Nov 24 17:49:36 +0000 2023")
function parseApifyDate(raw: string): string | null {
  const parsed = new Date(raw);
  return isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

// تبدیل ApifyDatasetItem به ردیف scraped_tweets
function mapTweetToRow(
  item: ApifyDatasetItem,
  projectId: string,
  apifyActorId: string,
): Record<string, unknown> {
  return {
    project_id: projectId,
    apify_actor_id: apifyActorId,
    tweet_id: item.id,
    tweet_url: item.url,
    text: item.text,
    author_username: item.author?.userName ?? "",
    author_id: item.author?.id ?? null,
    author_followers: item.author?.followers ?? null,
    created_at_tweet: parseApifyDate(item.createdAt),
    lang: item.lang ?? null,
    like_count: item.likeCount ?? 0,
    retweet_count: item.retweetCount ?? 0,
    reply_count: item.replyCount ?? 0,
    quote_count: item.quoteCount ?? 0,
    bookmark_count: item.bookmarkCount ?? 0,
    is_reply: item.isReply ?? false,
    is_quote: item.isQuote ?? false,
    is_retweet: item.isRetweet ?? false,
    quote_id: item.quoteId ?? null,
    tweet_source: item["source:"] ?? null,
    raw_data: item,
    status: "new",
  };
}

// بررسی اینکه آیا توئیت قبلاً ذخیره یا رد شده
async function isTweetAlreadyProcessed(
  projectId: string,
  tweetId: string,
): Promise<boolean> {
  const supabase = getSupabaseClient();
  // بررسی scraped_tweets
  const { data: scraped } = await supabase
    .from("scraped_tweets")
    .select("id")
    .eq("project_id", projectId)
    .eq("tweet_id", tweetId)
    .maybeSingle();
  if (scraped) return true;
  // بررسی rejected_tweets (dedup 24h)
  const { data: rejected } = await supabase
    .from("rejected_tweets")
    .select("id")
    .eq("project_id", projectId)
    .eq("tweet_id", tweetId)
    .maybeSingle();
  return !!rejected;
}

// ذخیره توئیت‌ها در batch
async function saveTweets(
  items: ApifyDatasetItem[],
  projectId: string,
  apifyActorId: string,
): Promise<number> {
  const supabase = getSupabaseClient();
  let saved = 0;
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    const rows: Record<string, unknown>[] = [];
    for (const item of batch) {
      const exists = await isTweetAlreadyProcessed(projectId, item.id);
      if (exists) continue;
      rows.push(mapTweetToRow(item, projectId, apifyActorId));
    }
    if (rows.length > 0) {
      const { error } = await supabase.from("scraped_tweets").insert(rows);
      if (error) {
        // خطای duplicate key بی‌خطر است (UNIQUE constraint) — بقیه را ادامه بده
        if (!error.message.includes("duplicate")) {
          logError(FUNCTION_NAME, error);
        }
      }
      saved += rows.length;
    }
  }
  return saved;
}

// آپدیت بودجه Actor بعد از موفقیت
async function updateActorUsage(
  actorId: string,
  costUsd: number,
): Promise<void> {
  const supabase = getSupabaseClient();
  // دریافت بودجه فعلی برای مقایسه
  const { data: actor } = await supabase
    .from("apify_actors")
    .select("monthly_budget_usd, current_month_usage_usd")
    .eq("id", actorId)
    .single<ApifyActor>();

  const newUsage = (actor?.current_month_usage_usd ?? 0) + costUsd;
  const update: Record<string, unknown> = {
    current_month_usage_usd: newUsage,
  };
  // اگر بودجه تمام شد، Actor غیرفعال شود
  if (actor && newUsage >= actor.monthly_budget_usd) {
    update.is_active = false;
    logInfo(FUNCTION_NAME, `Actor ${actorId} بودجه را تمام کرد — غیرفعال شد`);
  }
  await supabase.from("apify_actors").update(update).eq("id", actorId);
}

// پردازش یک run در حال اجرا
async function processRun(log: UsageLogRow): Promise<void> {
  const supabase = getSupabaseClient();
  // دریافت Actor برای vault_key
  const { data: actor } = await supabase
    .from("apify_actors")
    .select("*")
    .eq("id", log.apify_actor_id)
    .single<ApifyActor>();

  if (!actor?.vault_key) {
    logError(
      FUNCTION_NAME,
      new Error(`Actor ${log.apify_actor_id} vault_key ندارد`),
    );
    return;
  }

  const token = await getVaultSecret(actor.vault_key);
  const client = new ApifyClient(token);
  const status = await client.getRunStatus(log.run_id);

  if (status.status === "RUNNING" || status.status === "READY") {
    logInfo(FUNCTION_NAME, `run ${log.run_id} هنوز اجراست — skip`);
    return;
  }

  if (status.status !== "SUCCEEDED") {
    // FAILED/TIMED-OUT/ABORTED
    await supabase
      .from("apify_usage_log")
      .update({ status: "failed", finished_at: new Date().toISOString() })
      .eq("id", log.id);
    logInfo(FUNCTION_NAME, `run ${log.run_id} ناموفق (${status.status})`);
    return;
  }

  // موفق — دریافت dataset items
  if (!status.datasetId) {
    logError(
      FUNCTION_NAME,
      new Error(`run ${log.run_id} datasetId ندارد`),
    );
    return;
  }
  const items = await client.getDatasetItems(status.datasetId);
  const savedCount = await saveTweets(items, log.project_id, log.apify_actor_id);

  // هزینه نهایی
  const costUsd = await client.getRunCost(log.run_id);

  await supabase
    .from("apify_usage_log")
    .update({
      status: "succeeded",
      cost_usd: costUsd,
      items_scraped: items.length,
      finished_at: new Date().toISOString(),
    })
    .eq("id", log.id);

  await updateActorUsage(log.apify_actor_id, costUsd);
  logInfo(
    FUNCTION_NAME,
    `run ${log.run_id} موفق — ${savedCount} توئیت ذخیره شد، هزینه $${costUsd}`,
  );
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
  const supabase = getSupabaseClient();
  const { data: logs, error } = await supabase
    .from("apify_usage_log")
    .select("id, apify_actor_id, project_id, run_id")
    .eq("status", "running")
    .returns<UsageLogRow[]>();

  if (error) {
    logError(FUNCTION_NAME, error);
    await updateCronHealth("failed", error.message);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
    });
  }

  let processed = 0;
  let lastError = "";
  for (const log of logs ?? []) {
    try {
      await processRun(log);
      processed++;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      logError(FUNCTION_NAME, error);
      // ادامه به run بعدی
    }
  }

  await updateCronHealth(processed > 0 ? "success" : "idle", lastError);
  return new Response(
    JSON.stringify({ processed, total: logs?.length ?? 0 }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

Deno.serve(handleRequest);
