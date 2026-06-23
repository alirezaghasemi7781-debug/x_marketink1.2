// telegram_client.ts — کلاینت Telegram Bot API
// پیام با parse_mode: HTML — متن‌ها escape می‌شوند.
// از fetch بومی Deno استفاده می‌شود.

import { escapeHtml } from "./utils.ts";

const TELEGRAM_API_BASE = "https://api.telegram.org";

interface SendMessageResponse {
  result: { message_id: number };
}

// ساخت InlineKeyboard برای دکمه‌های [✅ پست کردم] [✏️ ویرایش] [❌ رد]
function buildReplyKeyboard(replyId: string): object {
  return {
    inline_keyboard: [
      [
        { text: "✅ پست کردم", callback_data: `posted:${replyId}` },
        { text: "✏️ ویرایش", callback_data: `edit:${replyId}` },
      ],
      [
        { text: "❌ رد", callback_data: `reject:${replyId}` },
      ],
    ],
  };
}

// ساخت متن HTML پیام پیشنهاد ریپلای
function buildReplyProposalText(params: {
  originalTweetText: string;
  originalTweetUrl: string;
  replyText: string;
}): string {
  return (
    `🐦 توئیت پیدا شد:\n\n` +
    `"<i>${escapeHtml(params.originalTweetText)}</i>"\n\n` +
    `🔗 لینک: ${escapeHtml(params.originalTweetUrl)}\n\n` +
    `─────────────\n\n` +
    `💬 ریپلای پیشنهادی:\n\n` +
    `"<code>${escapeHtml(params.replyText)}</code>"`
  );
}

export class TelegramClient {
  constructor(private readonly token: string) {
    if (!token) throw new Error("Telegram bot token الزامی است");
  }

  // helper: ساخت URL کامل برای یک متد
  private endpoint(method: string): string {
    return `${TELEGRAM_API_BASE}/bot${this.token}/${method}`;
  }

  // ارسال پیام ساده با HTML
  async sendMessage(params: {
    chatId: string;
    text: string;
    replyMarkup?: object;
  }): Promise<{ messageId: string }> {
    const body: Record<string, unknown> = {
      chat_id: params.chatId,
      text: params.text,
      parse_mode: "HTML",
    };
    if (params.replyMarkup) {
      body.reply_markup = params.replyMarkup;
    }

    const response = await fetch(this.endpoint("sendMessage"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Telegram sendMessage خطا (${response.status}): ${errorBody.slice(0, 200)}`,
      );
    }

    const json = await response.json() as SendMessageResponse;
    return { messageId: String(json.result.message_id) };
  }

  // ارسال پیشنهاد ریپلای با دکمه‌ها
  // نکته: دکمه «پست کردم» فقط status را آپدیت می‌کند — هیچ API توئیتری صدا زده نمی‌شود.
  async sendReplyProposal(params: {
    chatId: string;
    originalTweetText: string;
    originalTweetUrl: string;
    replyText: string;
    replyId: string;
  }): Promise<{ messageId: string }> {
    const text = buildReplyProposalText({
      originalTweetText: params.originalTweetText,
      originalTweetUrl: params.originalTweetUrl,
      replyText: params.replyText,
    });
    const replyMarkup = buildReplyKeyboard(params.replyId);
    return this.sendMessage({
      chatId: params.chatId,
      text,
      replyMarkup,
    });
  }

  // پاسخ به callback_query (بستن loading تلگرام)
  async answerCallbackQuery(
    callbackQueryId: string,
    text?: string,
  ): Promise<void> {
    const body: Record<string, unknown> = {
      callback_query_id: callbackQueryId,
    };
    if (text) body.text = text;

    const response = await fetch(this.endpoint("answerCallbackQuery"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Telegram answerCallbackQuery خطا (${response.status}): ${errorBody.slice(0, 200)}`,
      );
    }
  }

  // ویرایش متن یک پیام قبلی
  async editMessageText(params: {
    chatId: string;
    messageId: string;
    text: string;
  }): Promise<void> {
    const response = await fetch(this.endpoint("editMessageText"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: params.chatId,
        message_id: params.messageId,
        text: params.text,
        parse_mode: "HTML",
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Telegram editMessageText خطا (${response.status}): ${errorBody.slice(0, 200)}`,
      );
    }
  }
}
