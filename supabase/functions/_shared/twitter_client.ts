// twitter_client.ts — کلاینت X API v2 (فقط حالت auto — mention/quote)
// فقط دو endpoint: POST /2/tweets و POST /2/oauth2/token.
// از fetch بومی Deno استفاده می‌شود.

const TWEETS_URL = "https://api.twitter.com/2/tweets";
const TOKEN_URL = "https://api.twitter.com/2/oauth2/token";

// === خطاهای اختصاصی ===
export class RateLimitError extends Error {
  constructor(public resetAt: Date) {
    super(`429 Too Many Requests — بازنشانی در ${resetAt.toISOString()}`);
    this.name = "RateLimitError";
  }
}

export class ForbiddenError extends Error {
  constructor(message: string) {
    super(`403 Forbidden — قانون mention/quote: ${message}`);
    this.name = "ForbiddenError";
  }
}

export class TokenExpiredError extends Error {
  constructor() {
    super("401 Unauthorized — توکن منقضی شده، نیاز به refresh");
    this.name = "TokenExpiredError";
  }
}

interface TweetResponseData {
  data: { id: string; text: string };
}

interface RefreshTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

export class TwitterClient {
  // هدرهای rate limit آخرین response را نگه می‌دارد
  private lastRateLimit: { remaining: number; resetAt: Date } | null = null;

  // ذخیره هدرهای rate limit از آخرین response
  private updateRateLimits(headers: Headers): void {
    const remaining = headers.get("x-rate-limit-remaining");
    const reset = headers.get("x-rate-limit-reset");
    if (remaining && reset) {
      this.lastRateLimit = {
        remaining: parseInt(remaining, 10),
        resetAt: new Date(parseInt(reset, 10) * 1000),
      };
    }
  }

  // اطلاعات rate limit آخرین فراخوانی
  getRateLimitInfo(): { remaining: number; resetAt: Date } | null {
    return this.lastRateLimit;
  }

  // مدیریت خطاهای HTTP مشترک
  private handleHttpError(status: number, body: string): never {
    if (status === 429) {
      const resetAt = this.lastRateLimit?.resetAt ?? new Date(Date.now() + 900000);
      throw new RateLimitError(resetAt);
    }
    if (status === 403) {
      throw new ForbiddenError(body.slice(0, 200));
    }
    if (status === 401) {
      throw new TokenExpiredError();
    }
    throw new Error(`X API خطا (${status}): ${body.slice(0, 200)}`);
  }

  // پست توئیت/ریپلای — فقط اگر توئیت اصلی اکانت ما را mention/quote کرده باشد.
  async postTweet(params: {
    text: string;
    inReplyToTweetId?: string;
    accessToken: string;
  }): Promise<{ id: string }> {
    const body: Record<string, unknown> = { text: params.text };
    if (params.inReplyToTweetId) {
      body.reply = { in_reply_to_tweet_id: params.inReplyToTweetId };
    }

    const response = await fetch(TWEETS_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    this.updateRateLimits(response.headers);

    if (!response.ok) {
      const errorBody = await response.text();
      this.handleHttpError(response.status, errorBody);
    }

    const json = await response.json() as TweetResponseData;
    return { id: json.data.id };
  }

  // رفرش توکن OAuth 2.0 — با Basic Auth
  async refreshAccessToken(params: {
    clientId: string;
    clientSecret: string;
    refreshToken: string;
  }): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
    const basicAuth = btoa(`${params.clientId}:${params.clientSecret}`);
    const formBody =
      `grant_type=refresh_token&refresh_token=${encodeURIComponent(params.refreshToken)}&client_id=${encodeURIComponent(params.clientId)}`;

    const response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        "Authorization": `Basic ${basicAuth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formBody,
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `X OAuth refresh خطا (${response.status}): ${errorBody.slice(0, 200)}`,
      );
    }

    const json = await response.json() as RefreshTokenResponse;
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token,
      expiresIn: json.expires_in,
    };
  }
}
