// apify_client.ts — کلاینت Apify API
// از fetch بومی Deno استفاده می‌شود — نه Axios یا node-fetch.

import type { ApifyDatasetItem, ApifyRunInput } from "./types.ts";
import { logInfo } from "./utils.ts";

const APIFY_BASE_URL = "https://api.apify.com/v2";
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 3000;

// helper: sleep
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// helper: retry ساده برای fetch
async function fetchWithRetry(
  url: string,
  options: RequestInit,
): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, options);
      // فقط روی خطای 5xx retry کن
      if (response.status >= 500 && attempt < MAX_RETRIES) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      return response;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < MAX_RETRIES) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
    }
  }
  throw lastError ?? new Error("خطای ناشناخته در fetchWithRetry");
}

export class ApifyClient {
  constructor(private readonly token: string) {
    if (!token) throw new Error("Apify token الزامی است");
  }

  // شروع اجرای async Actor — فقط runId برمی‌گرداند (نهایت ۵ دقیقه)
  async startRun(
    actorId: string,
    input: ApifyRunInput,
    _options?: { maxItems?: number; memory?: number },
  ): Promise<{ runId: string; datasetId?: string }> {
    // فرمت actorId با tilde است: apidojo~twitter-scraper-lite
    const url = `${APIFY_BASE_URL}/acts/${actorId}/runs?token=${this.token}`;
    const response = await fetchWithRetry(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `Apify startRun ناموفق (${response.status}): ${body.slice(0, 200)}`,
      );
    }

    const json = await response.json() as {
      data: { id: string; defaultDatasetId?: string };
    };
    return {
      runId: json.data.id,
      datasetId: json.data.defaultDatasetId,
    };
  }

  // وضعیت اجرا را poll می‌کند
  async getRunStatus(runId: string): Promise<{
    status: string;
    datasetId?: string;
    stats?: { totalOutputItems?: number };
    usageTotalUsd?: number;
  }> {
    const url = `${APIFY_BASE_URL}/actor-runs/${runId}?token=${this.token}`;
    const response = await fetchWithRetry(url, { method: "GET" });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `Apify getRunStatus ناموفق (${response.status}): ${body.slice(0, 200)}`,
      );
    }

    const json = await response.json() as {
      data: {
        status: string;
        defaultDatasetId?: string;
        stats?: { totalOutputItems?: number };
        usageTotalUsd?: number;
      };
    };
    return {
      status: json.data.status,
      datasetId: json.data.defaultDatasetId,
      stats: json.data.stats,
      usageTotalUsd: json.data.usageTotalUsd,
    };
  }

  // دریافت آیتم‌های dataset (توئیت‌ها)
  async getDatasetItems(datasetId: string): Promise<ApifyDatasetItem[]> {
    const url =
      `${APIFY_BASE_URL}/datasets/${datasetId}/items?token=${this.token}&format=json`;
    const response = await fetchWithRetry(url, { method: "GET" });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `Apify getDatasetItems ناموفق (${response.status}): ${body.slice(0, 200)}`,
      );
    }

    return await response.json() as ApifyDatasetItem[];
  }

  // استخراج هزینه نهایی — برای نهایی شدن ~۱۰ ثانیه صبر می‌کند و دوباره می‌خواند
  async getRunCost(runId: string): Promise<number> {
    // صبر ۱۰ ثانیه برای نهایی شدن هزینه
    await sleep(10000);
    const status = await this.getRunStatus(runId);
    logInfo("apify.getRunCost", `هزینه run ${runId}: $${status.usageTotalUsd ?? 0}`);
    return status.usageTotalUsd ?? 0;
  }
}
