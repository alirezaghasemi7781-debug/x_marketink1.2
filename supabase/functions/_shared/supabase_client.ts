// supabase_client.ts — ساخت Supabase client با service_role
// این کلاینت فقط در Edge Functions استفاده می‌شود — هرگز در کلاینت.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

// یک نمونه (singleton) برای استفاده مجدد در هر فراخوانی
let cachedClient: SupabaseClient | null = null;

// ساخت Supabase client با service_role key
// خطای واضح اگر متغیرهای محیطی موجود نباشند.
export function getSupabaseClient(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl) {
    throw new Error(
      "SUPABASE_URL تنظیم نشده است — متغیر محیطی مورد نیاز است.",
    );
  }
  if (!serviceRoleKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY تنظیم نشده است — متغیر محیطی مورد نیاز است.",
    );
  }

  cachedClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return cachedClient;
}
