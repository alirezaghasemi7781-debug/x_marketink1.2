// vault.ts — خواندن اسرار از Supabase Vault
// Vault یک view با نام vault.decrypted_secrets فراهم می‌کند.

import { getSupabaseClient } from "./supabase_client.ts";
import { logError } from "./utils.ts";

interface VaultSecretRow {
  decrypted_secret: string;
}

// خواندن یک سِکرت از Vault بر اساس نام (key).
// اگر کلید پیدا نشد، خطای واضح با نام کلید پرتاب می‌کند.
// توکن‌ها هرگز در log چاپ نمی‌شوند.
export async function getVaultSecret(key: string): Promise<string> {
  const supabase = getSupabaseClient();

  const { data, error } = await supabase
    .from("vault.decrypted_secrets")
    .select("decrypted_secret")
    .eq("name", key)
    .maybeSingle<VaultSecretRow>();

  if (error) {
    logError("vault.getVaultSecret", error);
    throw new Error(`خطا در خواندن سِکرت Vault با کلید «${key}»`);
  }

  if (!data || !data.decrypted_secret) {
    throw new Error(
      `سِکرت «${key}» در Vault یافت نشد — آن را از Supabase Dashboard تنظیم کنید.`,
    );
  }

  return data.decrypted_secret;
}
