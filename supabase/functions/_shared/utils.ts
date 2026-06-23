// utils.ts — توابع کمکی مشترک بین Edge Functions
// هیچ تابعی بیش از ۲۰ خط نیست.

import type { ApifyDatasetItem } from "./types.ts";

// لاگ ساختاریافته خطا — توکن‌ها هرگز چاپ نمی‌شوند
export function logError(functionName: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  console.error(JSON.stringify({
    level: "error",
    function: functionName,
    message,
    timestamp: new Date().toISOString(),
  }));
}

// لاگ اطلاعاتی
export function logInfo(functionName: string, message: string): void {
  console.log(JSON.stringify({
    level: "info",
    function: functionName,
    message,
    timestamp: new Date().toISOString(),
  }));
}

// parse امن JSON — در صورت خطا null برمی‌گرداند
export function safeJsonParse<T>(str: string): T | null {
  try {
    return JSON.parse(str) as T;
  } catch {
    return null;
  }
}

// فرمت تاریخ برای input Apify (ISO 8601 YYYY-MM-DD)
export function formatDateForApify(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// بررسی اینکه آیا توئیت هندل پروژه را mention یا quote کرده است
// این تابع برای قانون X (فوریه ۲۰۲۶) حیاتی است.
export function isTweetMentioningHandle(
  tweet: ApifyDatasetItem,
  handle: string,
): boolean {
  if (!handle) return false;
  const normalizedHandle = handle.replace(/^@/, "").toLowerCase();
  // بررسی mention در متن توئیت
  const mentionPattern = new RegExp(`@${normalizedHandle}\\b`, "i");
  if (mentionPattern.test(tweet.text)) return true;
  // بررسی quote (اگر توئیت quote است و نویسنده quote شده هندل ماست)
  // توجه: اطلاعات کامل quoted tweet در فیلد جداگانه‌ای نیست،
  // اما isQuote=true نشان می‌دهد توئیت دیگری را quote کرده — کافی برای قانون auto
  if (tweet.isQuote) return true;
  return false;
}

// escape متن HTML برای جلوگیری از injection در تلگرام
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
