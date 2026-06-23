// openai_client.ts — کلاینت OpenAI برای فیلتر و تولید ریپلای
// از Structured Outputs (json_schema با strict: true) استفاده می‌شود.
// از fetch بومی Deno استفاده می‌شود.

import type {
  AIFilterResult,
  AIReplyResult,
  BusinessInfo,
} from "./types.ts";

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

// ثابت‌های مدل — قابل تنظیم از constructor
const DEFAULT_MODEL = "gpt-4o";
const FILTER_TEMPERATURE = 0.1; // دقیق
const REPLY_TEMPERATURE = 0.7; // خلاقانه
const MAX_REPLY_CHARS = 280;

// دستورالعمل CTA که به system message ریپلای اضافه می‌شود
const CTA_INSTRUCTION =
  `دقت کن: متن ریپلای باید حداکثر ${MAX_REPLY_CHARS} کاراکتر باشد و یک دعوت به اقدام (CTA) واضح داشته باشد.`;

interface ChatResponse<T> {
  choices: Array<{
    message: { content: string };
  }>;
}

export class OpenAIClient {
  constructor(
    private readonly apiKey: string,
    private readonly model: string = DEFAULT_MODEL,
  ) {
    if (!apiKey) throw new Error("OpenAI API key الزامی است");
  }

  // فراخوانی پایه chat completions با Structured Output
  private async chat<T>(
    systemContent: string,
    userContent: string,
    schema: Record<string, unknown>,
    temperature: number,
  ): Promise<T> {
    const response = await fetch(OPENAI_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        temperature,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "result",
            strict: true,
            schema,
          },
        },
        messages: [
          { role: "system", content: systemContent },
          { role: "user", content: userContent },
        ],
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `OpenAI خطا (${response.status}): ${body.slice(0, 200)}`,
      );
    }

    const json = await response.json() as ChatResponse<T>;
    const content = json.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("OpenAI پاسخ خالی برگرداند");
    }
    return JSON.parse(content) as T;
  }

  // فیلتر تطبیق توئیت — خروجی: is_relevant, relevance_reason, confidence
  async filterTweet(params: {
    systemPrompt: string;
    businessInfo: BusinessInfo;
    tweetText: string;
    tweetAuthor: string;
  }): Promise<AIFilterResult> {
    const systemContent = `${params.systemPrompt}\n\nاطلاعات کسب‌وکار:\n${
      JSON.stringify(params.businessInfo)
    }`;
    const userContent = `Tweet by @${params.tweetAuthor}: ${params.tweetText}`;

    const schema = {
      type: "object",
      properties: {
        is_relevant: { type: "boolean" },
        relevance_reason: { type: "string" },
        confidence: { type: "number" },
      },
      required: ["is_relevant", "relevance_reason", "confidence"],
      additionalProperties: false,
    };

    return this.chat<AIFilterResult>(
      systemContent,
      userContent,
      schema,
      FILTER_TEMPERATURE,
    );
  }

  // تولید ریپلای با CTA — خروجی: reply_text, cta_type, confidence, reasoning
  async generateReply(params: {
    systemPrompt: string;
    businessInfo: BusinessInfo;
    tweetText: string;
    tweetAuthor: string;
    tweetUrl: string;
  }): Promise<AIReplyResult> {
    const systemContent = `${params.systemPrompt}\n\n${CTA_INSTRUCTION}\n\nاطلاعات کسب‌وکار:\n${
      JSON.stringify(params.businessInfo)
    }`;
    const userContent =
      `Tweet by @${params.tweetAuthor}: ${params.tweetText}\n\nTweet URL: ${params.tweetUrl}`;

    const schema = {
      type: "object",
      properties: {
        reply_text: { type: "string" },
        cta_type: { type: "string" },
        confidence: { type: "number" },
        reasoning: { type: "string" },
      },
      required: ["reply_text", "cta_type", "confidence", "reasoning"],
      additionalProperties: false,
    };

    const result = await this.chat<AIReplyResult>(
      systemContent,
      userContent,
      schema,
      REPLY_TEMPERATURE,
    );

    // هشدار اگر ریپلای بیشتر از ۲۸۰ کاراکتر بود
    if (result.reply_text.length > MAX_REPLY_CHARS) {
      console.warn(
        `هشدار: ریپلای ${result.reply_text.length} کاراکتر دارد (بیش از ${MAX_REPLY_CHARS})`,
      );
    }
    return result;
  }
}
