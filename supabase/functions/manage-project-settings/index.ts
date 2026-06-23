// supabase/functions/manage-project-settings/index.ts
// مدیریت کلیدها و تنظیمات پروژه — از فرانت‌اند فراخوانی می‌شود.
// احراز هویت JWT الزامی — هیچ کلیدی در response برنگردانده نمی‌شود.

import { getSupabaseClient } from "../_shared/supabase_client.ts";
import { logError, logInfo } from "../_shared/utils.ts";

const FUNCTION_NAME = "manage-project-settings";

interface SaveKeysBody {
  project_id: string;
  apify_token?: string;
  openai_api_key?: string;
  telegram_bot_token?: string;
  twitter_client_id?: string;
  twitter_client_secret?: string;
}

interface UpdateSettingsBody {
  project_id: string;
  name?: string;
  business_info?: unknown;
  ai_filter_prompt?: string;
  ai_reply_prompt?: string;
  search_terms?: string[];
  post_mode?: "manual" | "auto";
  scrape_interval_hours?: number;
  telegram_chat_id?: string;
  twitter_handle?: string;
}

interface AddApifyActorBody {
  project_id: string;
  actor_id: string;
  label: string;
  priority?: number;
  monthly_budget_usd?: number;
}

interface RequestBody {
  action: "save_keys" | "get_key_status" | "update_settings" | "add_apify_actor";
  project_id?: string;
  apify_token?: string;
  openai_api_key?: string;
  telegram_bot_token?: string;
  twitter_client_id?: string;
  twitter_client_secret?: string;
  name?: string;
  business_info?: unknown;
  ai_filter_prompt?: string;
  ai_reply_prompt?: string;
  search_terms?: string[];
  post_mode?: "manual" | "auto";
  scrape_interval_hours?: number;
  telegram_chat_id?: string;
  twitter_handle?: string;
  actor_id?: string;
  label?: string;
  priority?: number;
  monthly_budget_usd?: number;
}

// استخراج توکن JWT از header Authorization
function extractJwt(req: Request): string | null {
  const header = req.headers.get("Authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1] : null;
}

// بررسی مالکیت پروژه با JWT کاربر
async function verifyProjectOwner(
  userJwt: string,
  projectId: string,
): Promise<boolean> {
  // ساخت یک کلاینت با JWT کاربر (نه service role) برای بررسی RLS
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const { createClient } = await import(
    "https://esm.sh/@supabase/supabase-js@2"
  );
  const userClient = createClient(supabaseUrl, userJwt, {
    auth: { persistSession: false },
  });
  const { data } = await userClient
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .maybeSingle();
  return !!data;
}

// ذخیره یک کلید در Vault (delete قبلی + create جدید = upsert)
async function upsertVaultSecret(
  key: string,
  value: string,
  description: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  // حذف کلید قبلی اگر وجود داشت (از جدول secrets)
  await supabase.from("vault.secrets").delete().eq("name", key);
  // ایجاد کلید جدید از طریق RPC توابع Vault
  await supabase.rpc("vault_create_secret", {
    new_secret: value,
    new_name: key,
    new_description: description,
  });
}

// action: save_keys
async function handleSaveKeys(body: SaveKeysBody): Promise<Response> {
  const { project_id } = body;
  const prefix = `project_${project_id}`;

  const tasks: Array<Promise<void>> = [];
  if (body.apify_token) {
    tasks.push(upsertVaultSecret(
      `${prefix}_apify_token`,
      body.apify_token,
      "Apify API token",
    ));
  }
  if (body.openai_api_key) {
    tasks.push(upsertVaultSecret(
      `${prefix}_openai_key`,
      body.openai_api_key,
      "OpenAI API key",
    ));
  }
  if (body.telegram_bot_token) {
    tasks.push(upsertVaultSecret(
      `${prefix}_telegram_token`,
      body.telegram_bot_token,
      "Telegram bot token",
    ));
  }
  if (body.twitter_client_id) {
    tasks.push(upsertVaultSecret(
      `${prefix}_twitter_client_id`,
      body.twitter_client_id,
      "Twitter OAuth client ID",
    ));
  }
  if (body.twitter_client_secret) {
    tasks.push(upsertVaultSecret(
      `${prefix}_twitter_client_secret`,
      body.twitter_client_secret,
      "Twitter OAuth client secret",
    ));
  }
  await Promise.all(tasks);

  const supabase = getSupabaseClient();
  await supabase
    .from("projects")
    .update({ has_keys: true })
    .eq("id", project_id);

  logInfo(FUNCTION_NAME, `کلیدهای پروژه ${project_id} ذخیره شد`);
  return new Response(
    JSON.stringify({ saved: true }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

// بررسی وجود یک کلید در Vault
async function secretExists(key: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { data } = await supabase
    .from("vault.decrypted_secrets")
    .select("name")
    .eq("name", key)
    .maybeSingle();
  return !!data;
}

// action: get_key_status
async function handleGetKeyStatus(
  projectId: string,
): Promise<Response> {
  const prefix = `project_${projectId}`;
  const status = {
    apify: await secretExists(`${prefix}_apify_token`),
    openai: await secretExists(`${prefix}_openai_key`),
    telegram: await secretExists(`${prefix}_telegram_token`),
    twitter: await secretExists(`${prefix}_twitter_client_id`),
  };
  return new Response(
    JSON.stringify(status),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

// action: update_settings
async function handleUpdateSettings(
  body: UpdateSettingsBody,
): Promise<Response> {
  const update: Record<string, unknown> = {};
  const fields = [
    "name", "ai_filter_prompt", "ai_reply_prompt", "search_terms",
    "post_mode", "scrape_interval_hours", "telegram_chat_id", "twitter_handle",
  ] as const;
  for (const f of fields) {
    if (body[f] !== undefined) update[f] = body[f];
  }
  if (body.business_info !== undefined) update.business_info = body.business_info;

  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("projects")
    .update(update)
    .eq("id", body.project_id);
  if (error) throw error;

  logInfo(FUNCTION_NAME, `تنظیمات پروژه ${body.project_id} آپدیت شد`);
  return new Response(
    JSON.stringify({ updated: true }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

// action: add_apify_actor
async function handleAddApifyActor(
  body: AddApifyActorBody,
): Promise<Response> {
  const supabase = getSupabaseClient();
  const vaultKey = `project_${body.project_id}_apify_token`;
  const { error } = await supabase.from("apify_actors").insert({
    project_id: body.project_id,
    actor_id: body.actor_id,
    vault_key: vaultKey,
    label: body.label,
    priority: body.priority ?? 1,
    monthly_budget_usd: body.monthly_budget_usd ?? 5.00,
    usage_reset_date: new Date().toISOString().slice(0, 10),
  });
  if (error) throw error;

  logInfo(FUNCTION_NAME, `Actor به پروژه ${body.project_id} اضافه شد`);
  return new Response(
    JSON.stringify({ added: true }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

async function handleRequest(req: Request): Promise<Response> {
  const jwt = extractJwt(req);
  if (!jwt) {
    return new Response(JSON.stringify({ error: "احراز هویت الزامی است" }), {
      status: 401,
    });
  }

  const body = await req.json().catch(() => null) as RequestBody | null;
  if (!body?.action || !body.project_id) {
    return new Response(JSON.stringify({ error: "action و project_id الزامی" }), {
      status: 400,
    });
  }

  // بررسی مالکیت پروژه
  const isOwner = await verifyProjectOwner(jwt, body.project_id);
  if (!isOwner) {
    return new Response(
      JSON.stringify({ error: "دسترسی غیرمجاز به پروژه" }),
      { status: 403 },
    );
  }

  try {
    switch (body.action) {
      case "save_keys":
        return await handleSaveKeys(body as SaveKeysBody);
      case "get_key_status":
        return await handleGetKeyStatus(body.project_id);
      case "update_settings":
        return await handleUpdateSettings(body as UpdateSettingsBody);
      case "add_apify_actor":
        return await handleAddApifyActor(body as AddApifyActorBody);
      default:
        return new Response(JSON.stringify({ error: "action نامعتبر" }), {
          status: 400,
        });
    }
  } catch (error) {
    logError(FUNCTION_NAME, error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "خطای داخلی",
      }),
      { status: 500 },
    );
  }
}

Deno.serve(handleRequest);
