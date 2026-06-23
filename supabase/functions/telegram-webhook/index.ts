// supabase/functions/telegram-webhook/index.ts
// دریافت callback_query از تلگرام (تأیید/رد/ویرایش).
// نکته: در حالت manual هیچ API توئیتری صدا زده نمی‌شود — کاربر خودش دستی پست می‌کند.
// راه‌اندازی: webhook URL این تابع را در BotFather با setWebhook تنظیم کنید.

import { getSupabaseClient } from "../_shared/supabase_client.ts";
import { getVaultSecret } from "../_shared/vault.ts";
import { TelegramClient } from "../_shared/telegram_client.ts";
import type { GeneratedReply } from "../_shared/types.ts";
import { logError, logInfo } from "../_shared/utils.ts";

const FUNCTION_NAME = "telegram-webhook";

interface CallbackQuery {
  id: string;
  data?: string;
  message?: { chat: { id: number }; message_id: number };
}

interface TelegramUpdate {
  callback_query?: CallbackQuery;
  message?: {
    chat: { id: number };
    message_id: number;
    reply_to_message?: { message_id: number; text?: string };
    text?: string;
  };
}

// parse callback_data با فرمت action:replyId
function parseCallbackData(
  data: string,
): { action: string; replyId: string } | null {
  const separatorIndex = data.indexOf(":");
  if (separatorIndex === -1) return null;
  const action = data.slice(0, separatorIndex);
  const replyId = data.slice(separatorIndex + 1);
  if (!action || !replyId) return null;
  return { action, replyId };
}

// handle اکشن posted — کاربر تأیید کرد که دستی پست کرده
async function handlePosted(
  telegram: TelegramClient,
  chatId: string,
  messageId: string,
  replyId: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  // اگر پروژه روی auto هم باشد، فقط status آپدیت شود (هیچ API توئیتری صدا زده نمی‌شود)
  await supabase
    .from("generated_replies")
    .update({ status: "posted_by_user" })
    .eq("id", replyId);
  await telegram.editMessageText({
    chatId,
    messageId,
    text: "✅ ثبت شد — پست شد",
  });
  logInfo(FUNCTION_NAME, `ریپلای ${replyId} توسط کاربر پست شد`);
}

// handle اکشن reject
async function handleReject(
  telegram: TelegramClient,
  chatId: string,
  messageId: string,
  replyId: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  const { data: reply } = await supabase
    .from("generated_replies")
    .select("*")
    .eq("id", replyId)
    .single<GeneratedReply>();

  if (reply) {
    // ثبت در rejected_tweets
    const { data: tweet } = await supabase
      .from("scraped_tweets")
      .select("tweet_id")
      .eq("id", reply.scraped_tweet_id)
      .maybeSingle<{ tweet_id: string }>();
    if (tweet) {
      await supabase.from("rejected_tweets").insert({
        project_id: reply.project_id,
        tweet_id: tweet.tweet_id,
        rejection_reason: "رد توسط کاربر در تلگرام",
      }).then();
    }
    await supabase
      .from("generated_replies")
      .update({ status: "rejected_by_user" })
      .eq("id", replyId);
  }
  await telegram.editMessageText({
    chatId,
    messageId,
    text: "❌ رد شد",
  });
  logInfo(FUNCTION_NAME, `ریپلای ${replyId} توسط کاربر رد شد`);
}

// handle اکشن edit — درخواست متن جدید
async function handleEdit(
  telegram: TelegramClient,
  chatId: string,
  messageId: string,
  replyId: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  // ذخیره state انتظار در ai_reasoning برای تشخیص در reply بعدی
  await supabase
    .from("generated_replies")
    .update({ ai_reasoning: "__AWAITING_EDIT__" })
    .eq("id", replyId);
  await telegram.editMessageText({
    chatId,
    messageId,
    text: "✏️ لطفاً متن جدید را به‌صورت reply به این پیام بفرستید.",
  });
  logInfo(FUNCTION_NAME, `ریپلای ${replyId} در انتظار ویرایش`);
}

// پردازش یک callback_query
async function processCallback(
  telegram: TelegramClient,
  callback: CallbackQuery,
): Promise<void> {
  await telegram.answerCallbackQuery(callback.id);

  if (!callback.data || !callback.message) return;
  const parsed = parseCallbackData(callback.data);
  if (!parsed) {
    await telegram.answerCallbackQuery(callback.id, "اقدام نامعتبر");
    return;
  }

  const chatId = String(callback.message.chat.id);
  const messageId = String(callback.message.message_id);
  const { action, replyId } = parsed;

  switch (action) {
    case "posted":
      await handlePosted(telegram, chatId, messageId, replyId);
      break;
    case "reject":
      await handleReject(telegram, chatId, messageId, replyId);
      break;
    case "edit":
      await handleEdit(telegram, chatId, messageId, replyId);
      break;
    default:
      await telegram.answerCallbackQuery(callback.id, "اقدام ناشناخته");
  }
}

// پردازش یک message (reply برای ویرایش یا پیام معمولی)
async function processMessage(
  telegram: TelegramClient,
  message: NonNullable<TelegramUpdate["message"]>,
): Promise<void> {
  const chatId = String(message.chat.id);

  // اگر reply به پیام ویرایش بود → ذخیره متن جدید
  if (message.reply_to_message?.text?.includes("__AWAITING_EDIT__") ||
      message.reply_to_message?.text?.includes("متن جدید را")) {
    const newText = message.text;
    if (!newText) return;
    const supabase = getSupabaseClient();
    // یافتن ریپلای در حالت انتظار برای این چت
    const { data: reply } = await supabase
      .from("generated_replies")
      .select("*")
      .eq("ai_reasoning", "__AWAITING_EDIT__")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle<GeneratedReply>();
    if (reply) {
      await supabase
        .from("generated_replies")
        .update({ reply_text: newText, ai_reasoning: "ویرایش توسط کاربر" })
        .eq("id", reply.id);
      await telegram.sendMessage({
        chatId,
        text: "✅ متن ویرایش شد.",
      });
      logInfo(FUNCTION_NAME, `ریپلای ${reply.id} ویرایش شد`);
    }
    return;
  }

  // پیام معمولی → help
  await telegram.sendMessage({
    chatId,
    text: "👋 ربات TweetHunter. توئیت‌های مرتبط به‌صورت خودکار برای شما ارسال می‌شوند.",
  });
}

async function handleRequest(req: Request): Promise<Response> {
  const update = await req.json().catch(() => null) as TelegramUpdate | null;
  if (!update) {
    return new Response("invalid", { status: 400 });
  }

  const botToken = await getVaultSecret("telegram_bot_token");
  const telegram = new TelegramClient(botToken);

  try {
    if (update.callback_query) {
      await processCallback(telegram, update.callback_query);
    } else if (update.message) {
      await processMessage(telegram, update.message);
    }
  } catch (error) {
    logError(FUNCTION_NAME, error);
  }

  return new Response("ok", { status: 200 });
}

Deno.serve(handleRequest);
