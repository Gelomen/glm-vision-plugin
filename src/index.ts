/**
 * GLM 视觉模型插件的 host 半边：注册 `glm-vision` 设置段与 `analyze_image` 工具。
 *
 * host 半边在 harness 进程中运行，标准 ESM import 由 DSH flat fallback 解析。
 * 设计对齐 `@deepseek-ai/dsh-web-search-deepseek`（installSettingsSection +
 * credentials 域）与 `@deepseek-ai/dsh-tool-web`（defineTool 注册模型可见工具）。
 *
 * @module glm-vision-plugin
 */
import z from "@deepseek-ai/schemastery";
import { credentialRef } from "@deepseek-ai/dsh-credentials";
import { installSettingsSection, settingsNamespace } from "@deepseek-ai/dsh-settings";
import { launchEnvironmentOf } from "@deepseek-ai/dsh-launch-environment";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { analyzeImage, ZhipuError, type ZhipuOptions } from "./zhipu.js";
import { routeImagesInMessages, PASTE_QUESTION } from "./route.js";

/** Cordis 插件名（加载器诊断用）。 */
const name = "glm-vision";
/** host 半边注册进的系统 seam。 */
const inject = ["tools", "systemPrompt"];

/** 默认 credentials 引用名（卡片与工具共用）。 */
const DEFAULT_API_KEY_ENV = "ZHIPU_API_KEY";
/** 默认端点根（OpenAI 兼容，不含 /chat/completions）。 */
const DEFAULT_BASE_URL = "https://open.bigmodel.cn/api/paas/v4";
/** 默认视觉模型。 */
const DEFAULT_MODEL = "glm-4.6v-flash";
/** 默认采样温度。 */
const DEFAULT_TEMPERATURE = 0.3;
/** 单次视觉调用的协作超时预算（ms）：视觉模型较慢，给足 90s。 */
const TOOL_TIMEOUT_MS = 90_000;

/** 端点环境变量（与 DEEPSEEK 区分：不同服务、不同 key、不同 base）。 */
const GLM_BASE_URL_ENV = "ZHIPU_BASE_URL";

/** 承载端点/模型/温度/密钥引用的设置命名空间。 */
const GLM_VISION_SETTINGS_NAMESPACE = settingsNamespace("glm-vision");

/** 设置段 schema：API key（字面量，可选）、credentials 引用、端点、模型、温度。 */
const Config = z.object({
  /** 字面量 API key（可选；优先级低于 credentials 域，便于临时调试覆盖）。 */
  apiKey: z.string().role("secret"),
  /** credentials 域引用名（卡片写入此 ref）。 */
  apiKeyEnv: z.string().role("credential-ref").default(DEFAULT_API_KEY_ENV),
  /** 端点根。 */
  baseURL: z.string().default(DEFAULT_BASE_URL),
  /** 视觉模型名。 */
  model: z.string().default(DEFAULT_MODEL),
  /** 采样温度 0..2。 */
  temperature: z.number().min(0).max(2).default(DEFAULT_TEMPERATURE),
  /** 粘贴图片是否路由给 GLM(默认打开)。 */
  routePastedImages: z.boolean().default(true)
});

/**
 * 把一个已解析设置段投影成一次视觉调用所需的端点选项。
 * 环境兜底集中在此：读到的每个值都已带默认值。
 *
 * @param ctx - 提供 credentials 与环境平面的插件上下文。
 * @param config - 当前权威设置段。
 * @returns 一次调用所用的选项（apiKey 可能为 undefined，由工具在缺时给可操作诊断）。
 */
async function resolveOptions(ctx, config) {
  const apiKeyEnv = config.apiKeyEnv ?? DEFAULT_API_KEY_ENV;
  let apiKey = config.apiKey !== undefined && config.apiKey.length > 0 ? config.apiKey : undefined;
  if (apiKey === undefined) {
    const credentials = ctx.get("credentials");
    if (credentials !== undefined) {
      const resolved = (await credentials.resolve(credentialRef(apiKeyEnv)))?.value;
      if (resolved !== undefined && resolved.length > 0) apiKey = resolved;
    }
    if (apiKey === undefined) {
      const ambient = launchEnvironmentOf(ctx).get(apiKeyEnv);
      if (ambient !== undefined && ambient.value.length > 0) apiKey = ambient.value;
    }
  }
  const options = {
    ...apiKey === undefined ? {} : { apiKey },
    baseURL: config.baseURL ?? launchEnvironmentOf(ctx).get(GLM_BASE_URL_ENV)?.value ?? DEFAULT_BASE_URL,
    model: config.model ?? DEFAULT_MODEL,
    temperature: config.temperature ?? DEFAULT_TEMPERATURE,
    timeoutMs: TOOL_TIMEOUT_MS
  };
  return options;
}

/**
 * 解析并校验 analyze_image 的模型入参。空图片/空问题抛出普通 Error。
 *
 * @param args - schema 校验后的工具入参。
 * @returns 接受的入参（原样透传）。
 */
function parseAnalyzeArgs(args) {
  if (args.image.trim().length === 0) throw new Error("image must be a non-empty path or URL");
  if (args.question.trim().length === 0) throw new Error("question must be a non-empty string");
  return { image: args.image, question: args.question };
}

/**
 * 把一次 analyze_image 结果渲染成面向模型/用户的文本块。
 *
 * @param value - 规范的调用结果。
 * @returns 单个 text 内容块。
 */
function renderAnalyzeOutput(value) {
  const parts = [value.text.trim()];
  if (value.usage !== null && value.usage !== undefined) {
    parts.push("\n\n[model: " + value.model + "; usage " + JSON.stringify(value.usage) + "]");
  }
  return [{ type: "text", text: parts.join("") }];
}

/** 呈现挂起的 analyze_image 调用（运行中的卡片视图）。 */
function presentAnalyzeCall(args) {
  return { card: "generic", title: args.question, kind: "image", rawInput: args.image };
}

/** 呈现已完成的 analyze_image 调用（可重放的结构化元数据）。 */
function presentAnalyzeResult(_args, result) {
  return {
    card: "web",
    kind: "image",
    title: "GLM vision analysis",
    ...result.text !== undefined ? { answer: result.text } : {}
  };
}

/**
 * 注册 `glm-vision` 设置段与 `analyze_image` 工具。
 *
 * @param ctx - 接收 tools/systemPrompt/settings 注册的插件上下文。
 * @param config - 初始设置段（由安装器传入）。
 */
function apply(ctx, config) {
  let current = () => config;
  installSettingsSection(ctx, GLM_VISION_SETTINGS_NAMESPACE, Config, config, {
    setSource: (source) => {
      current = source;
    },
    onChange: () => {}
  });

  // 粘贴图片路由:在 prompt 构建前(agent/pre-step)把 image block 换成 GLM 文字描述。
  ctx.on("agent/pre-step", async (payload, next) => {
    const decision = await next();
    if (!decision || decision.kind !== "enter" || !Array.isArray(decision.messages)) return decision;
    const config = current();
    if (!config.routePastedImages) return decision;
    const attachments = ctx.get("attachments");
    if (attachments === undefined) return decision;
    const options = await resolveOptions(ctx, config);
    const analyze = async (attachment: { attachmentId: string; mediaType: string }, signal?: AbortSignal) => {
      const stored = await attachments.readImage(attachment, signal);
      const dataUri = "data:" + stored.ref.mediaType + ";base64," + Buffer.from(stored.data).toString("base64");
      const result = await analyzeImage(options, { image: dataUri, question: PASTE_QUESTION }, signal);
      return result.text;
    };
    const messages = await routeImagesInMessages(decision.messages, true, analyze, payload.signal);
    return { ...decision, messages };
  });

  ctx.systemPrompt.section({
    name: "tool:analyze_image",
    order: 130,
    text: "Use the analyze_image tool to inspect an image and answer a question about it. It accepts a local image file path or an http(s) image URL plus the question to ask. The GLM vision model returns a text analysis; prefer it when the user wants a description, OCR, comparison, or any visual reasoning."
  });

  ctx.tools.register(
    defineTool({
      name: "analyze_image",
      description:
        "Analyze an image with the GLM vision model. Accepts a local file path or http(s) URL and a question, returns a text analysis.",
      parameters: {
        image: {
          type: "string",
          required: true,
          description:
            "A local image file path (absolute or relative to the working directory) or an http(s) image URL."
        },
        question: {
          type: "string",
          required: true,
          description: "The question to ask about the image (e.g. describe, OCR, compare)."
        },
        temperature: {
          type: "number",
          description: "Optional sampling temperature override (0..2); defaults to the plugin setting."
        },
      },
      output: {
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            text: { type: "string", required: true },
            model: { type: "string", required: true },
            imageSource: { type: "string", required: true },
            usage: { oneOf: [{ type: "object", additionalProperties: true }, { type: "null" }], required: true }
          }
        },
        render: (_args, value) => renderAnalyzeOutput(value),
        presentationMeta: (_args, value) => ({
          text: value.text,
          model: value.model,
          imageSource: value.imageSource
        })
      },
      timeoutMs: TOOL_TIMEOUT_MS,
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const input = parseAnalyzeArgs(args);
        const options = await resolveOptions(ctx, current());
        if (args.temperature !== undefined && args.temperature !== null) {
          options.temperature = args.temperature;
        }
        try {
          const result = await analyzeImage(options, input, exec.signal);
          return {
            text: result.text,
            model: result.model,
            imageSource: result.imageSource,
            usage: result.usage
          };
        } catch (error) {
          if (error instanceof ZhipuError) throw error;
          throw new ZhipuError("GLM vision call failed: " + (error && error.message ? error.message : String(error)));
        }
      },
      presentCall: presentAnalyzeCall,
      presentResult: presentAnalyzeResult
    })
  );
}

export {
  Config,
  DEFAULT_API_KEY_ENV,
  DEFAULT_BASE_URL,
  DEFAULT_MODEL,
  GLM_VISION_SETTINGS_NAMESPACE,
  TOOL_TIMEOUT_MS,
  apply,
  inject,
  name,
  resolveOptions
};
