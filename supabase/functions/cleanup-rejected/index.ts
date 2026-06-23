// supabase/functions/cleanup-rejected/index.ts
// پاکسازی روزانه rejected_tweets قدیمی‌تر از ۲۴ ساعت.
// فقط DELETE انجام می‌دهد — هیچ پردازش دیگری ندارد.
// فراخوانده‌شده توسط pg_cron روزانه ۰۰:۰۰ UTC.

import { getSupabaseClient } from "../_shared/supabase_client.ts";
import { logError, logInfo } from "../_shared/utils.ts";

const FUNCTION_NAME = "cleanup-rejected";
const TTL_HOURS = 24;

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
  const cutoff = new Date(Date.now() - TTL_HOURS * 60 * 60 * 1000).toISOString();

  const { count, error } = await supabase
    .from("rejected_tweets")
    .delete({ count: "exact" })
    .lt("rejected_at", cutoff);

  if (error) {
    logError(FUNCTION_NAME, error);
    await updateCronHealth("failed", error.message);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
    });
  }

  const deleted = count ?? 0;
  logInfo(FUNCTION_NAME, `${deleted} رکورد قدیمی حذف شد`);
  await updateCronHealth("success");
  return new Response(
    JSON.stringify({ deleted }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

Deno.serve(handleRequest);
