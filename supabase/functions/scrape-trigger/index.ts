// supabase/functions/scrape-trigger/index.ts
// انتخاب Actor با کمترین مصرف، ساخت input، فراخوانی Apify async run.
// فراخوانده‌شده توسط pg_cron هر N ساعت.

import { ApifyClient } from "../_shared/apify_client.ts";
import { getSupabaseClient } from "../_shared/supabase_client.ts";
import { getVaultSecret } from "../_shared/vault.ts";
import type {
  ApifyActor,
  ApifyRunInput,
  CronJobRequest,
  Project,
} from "../_shared/types.ts";
import { logError, logInfo } from "../_shared/utils.ts";

const FUNCTION_NAME = "scrape-trigger";
const DEFAULT_MAX_ITEMS = 50;

// پاکسازی شمارنده ماهانه اگر تاریخ بازنشانی گذشته
async function resetUsageIfExpired(actor: ApifyActor): Promise<boolean> {
  const resetDate = new Date(actor.usage_reset_date);
  if (resetDate > new Date()) return false;

  const nextReset = new Date(resetDate);
  nextReset.setMonth(nextReset.getMonth() + 1);

  const supabase = getSupabaseClient();
  await supabase
    .from("apify_actors")
    .update({
      current_month_usage_usd: 0,
      usage_reset_date: nextReset.toISOString().slice(0, 10),
    })
    .eq("id", actor.id);

  logInfo(FUNCTION_NAME, `شمارنده Actor ${actor.id} بازنشانی شد`);
  return true;
}

// انتخاب اولین Actor فعال که سهمیه دارد
async function pickAvailableActor(
  projectId: string,
): Promise<ApifyActor | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("apify_actors")
    .select("*")
    .eq("project_id", projectId)
    .eq("is_active", true)
    .order("priority", { ascending: true })
    .returns<ApifyActor[]>();

  if (error || !data) return null;

  for (const actor of data) {
    await resetUsageIfExpired(actor);
    // دوباره بخوان تا مقدار بازنشانی‌شده را بگیرد
    const refreshed = await supabase
      .from("apify_actors")
      .select("*")
      .eq("id", actor.id)
      .single<ApifyActor>();
    const current = refreshed.data ?? actor;
    if (current.current_month_usage_usd < current.monthly_budget_usd) {
      return current;
    }
  }
  return null;
}

// اجرای اسکرپ برای یک پروژه
async function processProject(project: Project): Promise<void> {
  if (!project.search_terms || project.search_terms.length === 0) {
    logInfo(FUNCTION_NAME, `پروژه ${project.id} searchTerms خالی — skip`);
    return;
  }

  const actor = await pickAvailableActor(project.id);
  if (!actor) {
    logInfo(FUNCTION_NAME, `پروژه ${project.id} هیچ Actor با سهمیه ندارد — skip`);
    return;
  }
  if (!actor.vault_key) {
    logError(FUNCTION_NAME, new Error(`Actor ${actor.id} vault_key ندارد`));
    return;
  }

  const apifyToken = await getVaultSecret(actor.vault_key);
  const client = new ApifyClient(apifyToken);

  const input: ApifyRunInput = {
    searchTerms: project.search_terms,
    sort: "Latest",
    maxItems: DEFAULT_MAX_ITEMS,
  };

  const { runId } = await client.startRun(actor.actor_id, input);

  const supabase = getSupabaseClient();
  // ذخیره runId در apify_usage_log
  await supabase.from("apify_usage_log").insert({
    apify_actor_id: actor.id,
    project_id: project.id,
    run_id: runId,
    cost_usd: 0,
    status: "running",
  });

  // آپدیت last_run_at
  await supabase
    .from("apify_actors")
    .update({ last_run_at: new Date().toISOString() })
    .eq("id", actor.id);

  logInfo(FUNCTION_NAME, `پروژه ${project.id} — run ${runId} شروع شد`);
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

// هندلر اصلی
async function handleRequest(req: Request): Promise<Response> {
  const supabase = getSupabaseClient();
  const body = await req.json().catch(() => ({}) as CronJobRequest);
  const requestBody = body as CronJobRequest;

  // اگر project_id در body بود، فقط همان پروژه
  let projectsQuery = supabase
    .from("projects")
    .select("*")
    .eq("is_active", true);
  if (requestBody.project_id) {
    projectsQuery = projectsQuery.eq("id", requestBody.project_id);
  }

  const { data: projects, error } = await projectsQuery.returns<Project[]>();
  if (error) {
    logError(FUNCTION_NAME, error);
    await updateCronHealth("failed", error.message);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
    });
  }

  let successCount = 0;
  let lastError = "";
  for (const project of projects ?? []) {
    try {
      await processProject(project);
      successCount++;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      logError(FUNCTION_NAME, error);
      // پروژه skip شود — ادامه بده
    }
  }

  await updateCronHealth(successCount > 0 ? "success" : "failed", lastError);
  return new Response(
    JSON.stringify({ processed: successCount, total: projects?.length ?? 0 }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

Deno.serve(handleRequest);
