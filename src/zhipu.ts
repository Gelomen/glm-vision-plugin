/**
 * Zhipu GLM 视觉模型 API 客户端（纯函数，不依赖 cordis/DSH 运行时）。
 *
 * 端点：OpenAI 兼容的 chat/completions 多模态接口。图片来源支持 http(s) URL
 * （交给模型端拉取）与本地文件路径（读成 base64 data URI）。
 *
 * @module glm-vision-plugin/zhipu
 */
import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";

/** 一次 analyze_image 调用所需的解析后的端点选项。 */
export interface ZhipuOptions {
  /** Bearer token。 */
  apiKey: string;
  /** API 根（不含 /chat/completions）。默认 https://open.bigmodel.cn/api/paas/v4 */
  baseURL: string;
  /** 模型名。默认 glm-4.6v-flash */
  model: string;
  /** 采样温度。默认 0.3 */
  temperature?: number;
  /** 协作超时预算（ms）。 */
  timeoutMs?: number;
}

/** 一次 analyze_image 的入参（image 路径或 URL + 问题）。 */
export interface AnalyzeImageInput {
  image: string;
  question: string;
}

/** 一次成功的 analyze_image 结果（规范值，匹配工具 output.schema）。 */
export interface AnalyzeImageResult {
  text: string;
  model: string;
  imageSource: string;
  usage: unknown;
}

/** 携带可操作诊断的 Zhipu 调用错误。 */
export class ZhipuError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "ZhipuError";
    this.status = status;
  }
}

/** 常见图片扩展名 → MIME。 */
const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
};

/**
 * 把 image 入参转成模型可消费的 image_url。
 * http(s) URL 原样交给模型端拉取；本地文件路径读成 base64 data URI。
 * @param image - 用户/模型给出的图片来源。
 * @returns 可直接放进 image_url.url 的字符串。
 */
export function toImageUrl(image: string): string {
  if (/^https?:\/\//i.test(image)) return image;
  if (/^data:/i.test(image)) return image;
  const p = isAbsolute(image) ? image : resolve(process.cwd(), image);
  const dot = p.lastIndexOf(".");
  const ext = dot >= 0 ? p.slice(dot).toLowerCase() : "";
  const mime = MIME_BY_EXT[ext] ?? "image/png";
  let buf: Buffer;
  try {
    buf = readFileSync(p);
  } catch (error) {
    throw new ZhipuError(
      `Could not read local image "${p}": ${(error as Error).message}. Pass an absolute path, or an http(s) URL.`,
    );
  }
  return `data:${mime};base64,` + buf.toString("base64");
}

/**
 * 把 HTTP 状态码与响应体映射成一条可操作的错误消息。
 * @param status - HTTP 状态码。
 * @param payload - 已解析的响应体（可能携带 error 字段）。
 * @param model - 请求的模型名。
 * @returns 面向模型/用户的诊断文本。
 */
function describeHttpError(status: number, payload: unknown, model: string): string {
  const body = payload as { error?: { code?: string; message?: string }; code?: string; message?: string } | null;
  const detail = body?.error?.message ?? body?.message ?? "";
  const code = body?.error?.code ?? body?.code ?? "";
  const base = `Zhipu API returned HTTP ${status}`;
  switch (status) {
    case 401:
    case 403:
      return `${base} (auth): the ZHIPU_API_KEY credential is missing or invalid. Re-save it on the plugin settings card. ${detail}`;
    case 404:
      return `${base}: model "${model}" not found or endpoint wrong. Check the model name and baseURL. ${detail}`;
    case 429:
      return `${base} (rate limit): ${detail || "too many requests or model busy (code 1305)"}. Wait a moment and retry.`;
    default:
      if (status >= 500) return `${base} (server): the Zhipu service is having trouble. Retry shortly. ${detail}`;
      return `${base}: ${detail || code || "unknown error"}`;
  }
}

/**
 * 调用一次 Zhipu 视觉模型，返回它的文本分析。
 * @param opts - 解析后的端点选项。
 * @param input - 图片来源与问题。
 * @param signal - 协作取消信号（工具超时/调用取消时 abort）。
 * @returns 成功结果（文本 + 用量）。
 * @throws ZhipuError 携带可操作诊断。
 */
export async function analyzeImage(
  opts: ZhipuOptions,
  input: AnalyzeImageInput,
  signal?: AbortSignal,
): Promise<AnalyzeImageResult> {
  if (!opts.apiKey || opts.apiKey.length === 0) {
    throw new ZhipuError(
      "No Zhipu API key. Save one on the glm-vision plugin settings card (credentials ref ZHIPU_API_KEY) or set the ZHIPU_API_KEY environment variable.",
    );
  }
  const url = `${opts.baseURL.replace(/\/+$/, "")}/chat/completions`;
  const body = {
    model: opts.model,
    temperature: opts.temperature ?? 0.3,
    messages: [
      {
        role: "user",
        content: [
          { type: "image_url", image_url: { url: toImageUrl(input.image) } },
          { type: "text", text: input.question },
        ],
      },
    ],
  };

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    const name = (error as Error)?.name ?? "";
    if (name === "AbortError" || signal?.aborted) {
      throw new ZhipuError(`Zhipu vision call timed out or was cancelled after the budget (model ${opts.model}).`);
    }
    throw new ZhipuError(`Network error calling Zhipu at ${url}: ${(error as Error).message}`);
  }

  const text = await res.text();
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }

  if (!res.ok) throw new ZhipuError(describeHttpError(res.status, payload, opts.model), res.status);

  const content = (payload as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.length === 0) {
    throw new ZhipuError(
      `Zhipu API returned no text (model ${opts.model}).` +
        (payload && typeof payload === "object" ? ` Raw: ${JSON.stringify(payload).slice(0, 400)}` : ""),
    );
  }
  const usage = (payload as { usage?: unknown })?.usage;
  return { text: content, model: opts.model, imageSource: input.image, usage: usage ?? null };
}
