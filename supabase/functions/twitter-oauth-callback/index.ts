// supabase/functions/twitter-oauth-callback/index.ts
// دریافت توکن OAuth از X بعد از ریدایرکت کاربر.
// GET handler — redirect از Twitter با code و state.
// state = base64(project_id:nonce) — برای مپ توکن به پروژه و جلوگیری از CSRF.

import { getSupabaseClient } from "../_shared/supabase_client.ts";
import { logError } from "../_shared/utils.ts";

const FUNCTION_NAME = "twitter-oauth-callback";
const TOKEN_URL = "https://api.twitter.com/2/oauth2/token";

interface TwitterTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

interface TwitterTokenError {
  error: string;
  error_description?: string;
}

// parse state با فرمت base64(project_id:nonce)
function parseState(state: string): { projectId: string; nonce: string } | null {
  try {
    const decoded = atob(state);
    const separatorIndex = decoded.indexOf(":");
    if (separatorIndex === -1) return null;
    return {
      projectId: decoded.slice(0, separatorIndex),
      nonce: decoded.slice(separatorIndex + 1),
    };
  } catch {
    return null;
  }
}

// ذخیره توکن در Vault
async function saveTokens(
  projectId: string,
  accessToken: string,
  refreshToken: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  const prefix = `project_${projectId}_twitter`;

  // upsert: حذف قبلی سپس create
  await supabase
    .from("vault.secrets")
    .delete()
    .or(`name.eq.${prefix}_access_token,name.eq.${prefix}_refresh_token`);

  await supabase.rpc("vault_create_secret", {
    new_secret: accessToken,
    new_name: `${prefix}_access_token`,
    new_description: "Twitter OAuth access token",
  });
  await supabase.rpc("vault_create_secret", {
    new_secret: refreshToken,
    new_name: `${prefix}_refresh_token`,
    new_description: "Twitter OAuth refresh token",
  });
}

// تبادل authorization code با توکن
async function exchangeCode(
  code: string,
  clientId: string,
  clientSecret: string,
  redirectUri: string,
): Promise<TwitterTokenResponse> {
  const basicAuth = btoa(`${clientId}:${clientSecret}`);
  const params = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: Deno.env.get("TWITTER_PKCE_VERIFIER") ?? "",
  });

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Authorization": `Basic ${basicAuth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({})) as TwitterTokenError;
    throw new Error(
      `Twitter OAuth exchange خطا (${response.status}): ${
        err.error_description ?? err.error ?? "ناشناخته"
      }`,
    );
  }

  return await response.json() as TwitterTokenResponse;
}

// خواندن client_id و client_secret پروژه از Vault
async function getProjectOAuthCreds(
  projectId: string,
): Promise<{ clientId: string; clientSecret: string }> {
  const supabase = getSupabaseClient();
  const prefix = `project_${projectId}_twitter`;
  const { data: clientIdRow } = await supabase
    .from("vault.decrypted_secrets")
    .select("decrypted_secret")
    .eq("name", `${prefix}_client_id`)
    .maybeSingle<{ decrypted_secret: string }>();
  const { data: clientSecretRow } = await supabase
    .from("vault.decrypted_secrets")
    .select("decrypted_secret")
    .eq("name", `${prefix}_client_secret`)
    .maybeSingle<{ decrypted_secret: string }>();

  if (!clientIdRow?.decrypted_secret || !clientSecretRow?.decrypted_secret) {
    throw new Error(
      `Twitter OAuth credentials پروژه ${projectId} در Vault تنظیم نشده`,
    );
  }
  return {
    clientId: clientIdRow.decrypted_secret,
    clientSecret: clientSecretRow.decrypted_secret,
  };
}

async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errorParam = url.searchParams.get("error");

  // اگر کاربر دسترسی را رد کرد
  if (errorParam) {
    return new Response(
      `<h2>❌ اتصال به توئیتر لغو شد</h2>`,
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }

  // validate پارامترها
  if (!code || !state) {
    return new Response(
      `<h2>❌ پارامترهای ناقص</h2>`,
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }

  // validate state (جلوگیری از CSRF)
  const parsed = parseState(state);
  if (!parsed) {
    return new Response(
      `<h2>❌ state نامعتبر</h2>`,
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }

  try {
    const { clientId, clientSecret } = await getProjectOAuthCreds(
      parsed.projectId,
    );
    const redirectUri = `${url.origin}/functions/v1/twitter-oauth-callback`;
    const tokens = await exchangeCode(
      code,
      clientId,
      clientSecret,
      redirectUri,
    );
    await saveTokens(parsed.projectId, tokens.access_token, tokens.refresh_token);

    return new Response(
      `<h2>✅ اتصال به توئیتر موفق بود</h2><p>حالا می‌توانید این صفحه را ببندید.</p>`,
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  } catch (error) {
    logError(FUNCTION_NAME, error);
    return new Response(
      `<h2>❌ خطا در اتصال به توئیتر</h2><p>${
        error instanceof Error ? error.message : "خطای ناشناخته"
      }</p>`,
      { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

Deno.serve(handleRequest);
