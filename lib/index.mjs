import z from "@deepseek-ai/schemastery";
import { credentialRef } from "@deepseek-ai/dsh-credentials";
import { installSettingsSection, settingsNamespace } from "@deepseek-ai/dsh-settings";
import { launchEnvironmentOf } from "@deepseek-ai/dsh-launch-environment";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
//#region src/zhipu.ts
/**
* Zhipu GLM 视觉模型 API 客户端（纯函数，不依赖 cordis/DSH 运行时）。
*
* 端点：OpenAI 兼容的 chat/completions 多模态接口。图片来源支持 http(s) URL
* （交给模型端拉取）与本地文件路径（读成 base64 data URI）。
*
* @module glm-vision-plugin/zhipu
*/
/** 携带可操作诊断的 Zhipu 调用错误。 */
var ZhipuError = class extends Error {
	status;
	constructor(message, status) {
		super(message);
		this.name = "ZhipuError";
		this.status = status;
	}
};
/** 常见图片扩展名 → MIME。 */
const MIME_BY_EXT = {
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif",
	".bmp": "image/bmp"
};
/**
* 把 image 入参转成模型可消费的 image_url。
* http(s) URL 原样交给模型端拉取；本地文件路径读成 base64 data URI。
* @param image - 用户/模型给出的图片来源。
* @returns 可直接放进 image_url.url 的字符串。
*/
function toImageUrl(image) {
	if (/^https?:\/\//i.test(image)) return image;
	if (/^data:/i.test(image)) return image;
	const p = isAbsolute(image) ? image : resolve(process.cwd(), image);
	const dot = p.lastIndexOf(".");
	const ext = dot >= 0 ? p.slice(dot).toLowerCase() : "";
	const mime = MIME_BY_EXT[ext] ?? "image/png";
	let buf;
	try {
		buf = readFileSync(p);
	} catch (error) {
		throw new ZhipuError(`Could not read local image "${p}": ${error.message}. Pass an absolute path, or an http(s) URL.`);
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
function describeHttpError(status, payload, model) {
	const body = payload;
	const detail = body?.error?.message ?? body?.message ?? "";
	const code = body?.error?.code ?? body?.code ?? "";
	const base = `Zhipu API returned HTTP ${status}`;
	switch (status) {
		case 401:
		case 403: return `${base} (auth): the ZHIPU_API_KEY credential is missing or invalid. Re-save it on the plugin settings card. ${detail}`;
		case 404: return `${base}: model "${model}" not found or endpoint wrong. Check the model name and baseURL. ${detail}`;
		case 429: return `${base} (rate limit): ${detail || "too many requests or model busy (code 1305)"}. Wait a moment and retry.`;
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
async function analyzeImage(opts, input, signal) {
	if (!opts.apiKey || opts.apiKey.length === 0) throw new ZhipuError("No Zhipu API key. Save one on the glm-vision plugin settings card (credentials ref ZHIPU_API_KEY) or set the ZHIPU_API_KEY environment variable.");
	const url = `${opts.baseURL.replace(/\/+$/, "")}/chat/completions`;
	const body = {
		model: opts.model,
		temperature: opts.temperature ?? .3,
		messages: [{
			role: "user",
			content: [{
				type: "image_url",
				image_url: { url: toImageUrl(input.image) }
			}, {
				type: "text",
				text: input.question
			}]
		}]
	};
	let res;
	try {
		res = await fetch(url, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${opts.apiKey}`,
				"Content-Type": "application/json"
			},
			body: JSON.stringify(body),
			signal
		});
	} catch (error) {
		if ((error?.name ?? "") === "AbortError" || signal?.aborted) throw new ZhipuError(`Zhipu vision call timed out or was cancelled after the budget (model ${opts.model}).`);
		throw new ZhipuError(`Network error calling Zhipu at ${url}: ${error.message}`);
	}
	const text = await res.text();
	let payload;
	try {
		payload = JSON.parse(text);
	} catch {
		payload = null;
	}
	if (!res.ok) throw new ZhipuError(describeHttpError(res.status, payload, opts.model), res.status);
	const content = payload?.choices?.[0]?.message?.content;
	if (typeof content !== "string" || content.length === 0) throw new ZhipuError(`Zhipu API returned no text (model ${opts.model}).` + (payload && typeof payload === "object" ? ` Raw: ${JSON.stringify(payload).slice(0, 400)}` : ""));
	const usage = payload?.usage;
	return {
		text: content,
		model: opts.model,
		imageSource: input.image,
		usage: usage ?? null
	};
}
//#endregion
//#region src/route.ts
/**
* 粘贴图片路由的纯函数层：把消息 content 中的 image block 并发替换为 GLM 分析文字。
* 不依赖 cordis/DSH 运行时，便于单测。
*
* @module glm-vision-plugin/route
*/
/** 粘贴图片路由给 GLM 时使用的固定通用问题。 */
const PASTE_QUESTION = "详细描述这张图片的内容,包括任何文字、界面元素、数据、图表、代码或颜色,用中文,力求完整准确。";
/**
* 把 messages 中所有 image block 并发替换为 GLM 分析文字。
* 关闭时原样返回(浅拷贝数组)。每条消息保留原 id 与其它字段,仅 content 中
* image 位置被替换为 text block;失败降级为占位文字,不阻断其余。
*
* @param messages - agent/pre-step 的 decision.messages。
* @param enabled - 是否介入(设置开关 routePastedImages)。
* @param analyze - 钩子提供的图片分析回调(内部走 attachments.readImage + analyzeImage)。
* @param signal - 协作取消信号。
* @returns 替换后的新消息数组(未含图片的消息保留原引用)。
*/
async function routeImagesInMessages(messages, enabled, analyze, signal) {
	if (!enabled) return messages.slice();
	return Promise.all(messages.map(async (message) => {
		const images = message.content.filter((block) => block.type === "image");
		if (images.length === 0) return message;
		const results = await Promise.all(images.map(async (block, index) => {
			try {
				const text = await analyze(block.attachment, signal);
				return {
					type: "text",
					text: `[图片 ${index + 1}（GLM 分析）]: ${text}`
				};
			} catch (error) {
				const detail = error instanceof Error ? error.message : String(error);
				return {
					type: "text",
					text: `[图片 ${index + 1} 分析失败: ${detail}]`
				};
			}
		}));
		const content = [];
		let resultIndex = 0;
		for (const block of message.content) if (block.type === "image") content.push(results[resultIndex++]);
		else content.push(block);
		return {
			...message,
			content
		};
	}));
}
//#endregion
//#region src/index.ts
/**
* GLM 视觉模型插件的 host 半边：注册 `glm-vision` 设置段与 `analyze_image` 工具。
*
* host 半边在 harness 进程中运行，标准 ESM import 由 DSH flat fallback 解析。
* 设计对齐 `@deepseek-ai/dsh-web-search-deepseek`（installSettingsSection +
* credentials 域）与 `@deepseek-ai/dsh-tool-web`（defineTool 注册模型可见工具）。
*
* @module glm-vision-plugin
*/
/**
* 把字节数组编码为 base64 字符串。不引用未声明的 Buffer 全局(避免缺 @types/node 时
* 报 TS2591),与浏览器/Node 双环境兼容。
*
* @param bytes - 原始字节。
* @returns base64 文本。
*/
function bytesToBase64(bytes) {
	let binary = "";
	for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
	return btoa(binary);
}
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
const DEFAULT_TEMPERATURE = .3;
/** 单次视觉调用的协作超时预算（ms）：视觉模型较慢，给足 90s。 */
const TOOL_TIMEOUT_MS = 9e4;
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
	const apiKeyEnv = config.apiKeyEnv ?? "ZHIPU_API_KEY";
	let apiKey = config.apiKey !== void 0 && config.apiKey.length > 0 ? config.apiKey : void 0;
	if (apiKey === void 0) {
		const credentials = ctx.get("credentials");
		if (credentials !== void 0) {
			const resolved = (await credentials.resolve(credentialRef(apiKeyEnv)))?.value;
			if (resolved !== void 0 && resolved.length > 0) apiKey = resolved;
		}
		if (apiKey === void 0) {
			const ambient = launchEnvironmentOf(ctx).get(apiKeyEnv);
			if (ambient !== void 0 && ambient.value.length > 0) apiKey = ambient.value;
		}
	}
	return {
		...apiKey === void 0 ? {} : { apiKey },
		baseURL: config.baseURL ?? launchEnvironmentOf(ctx).get(GLM_BASE_URL_ENV)?.value ?? "https://open.bigmodel.cn/api/paas/v4",
		model: config.model ?? "glm-4.6v-flash",
		temperature: config.temperature ?? DEFAULT_TEMPERATURE,
		timeoutMs: TOOL_TIMEOUT_MS
	};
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
	return {
		image: args.image,
		question: args.question
	};
}
/**
* 把一次 analyze_image 结果渲染成面向模型/用户的文本块。
*
* @param value - 规范的调用结果。
* @returns 单个 text 内容块。
*/
function renderAnalyzeOutput(value) {
	const parts = [value.text.trim()];
	if (value.usage !== null && value.usage !== void 0) parts.push("\n\n[model: " + value.model + "; usage " + JSON.stringify(value.usage) + "]");
	return [{
		type: "text",
		text: parts.join("")
	}];
}
/** 呈现挂起的 analyze_image 调用（运行中的卡片视图）。 */
function presentAnalyzeCall(args) {
	return {
		card: "generic",
		title: args.question,
		kind: "image",
		rawInput: args.image
	};
}
/** 呈现已完成的 analyze_image 调用（可重放的结构化元数据）。 */
function presentAnalyzeResult(_args, result) {
	return {
		card: "web",
		kind: "image",
		title: "GLM vision analysis",
		...result.text !== void 0 ? { answer: result.text } : {}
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
	ctx.on("agent/pre-step", async (payload, next) => {
		const decision = await next();
		if (!decision || decision.kind !== "enter" || !Array.isArray(decision.messages)) return decision;
		const currentConfig = current();
		if (!currentConfig.routePastedImages) return decision;
		const attachments = ctx.get("attachments");
		if (attachments === void 0) return decision;
		const options = await resolveOptions(ctx, currentConfig);
		const analyze = async (attachment, signal) => {
			const stored = await attachments.readImage(attachment, signal);
			const dataUri = "data:" + stored.ref.mediaType + ";base64," + bytesToBase64(stored.data);
			return (await analyzeImage(options, {
				image: dataUri,
				question: PASTE_QUESTION
			}, signal)).text;
		};
		const messages = await routeImagesInMessages(decision.messages, true, analyze, payload.signal);
		return {
			...decision,
			messages
		};
	});
	ctx.systemPrompt.section({
		name: "tool:analyze_image",
		order: 130,
		text: "Use the analyze_image tool to inspect an image and answer a question about it. It accepts a local image file path or an http(s) image URL plus the question to ask. The GLM vision model returns a text analysis; prefer it when the user wants a description, OCR, comparison, or any visual reasoning."
	});
	ctx.tools.register(defineTool({
		name: "analyze_image",
		description: "Analyze an image with the GLM vision model. Accepts a local file path or http(s) URL and a question, returns a text analysis.",
		parameters: {
			image: {
				type: "string",
				required: true,
				description: "A local image file path (absolute or relative to the working directory) or an http(s) image URL."
			},
			question: {
				type: "string",
				required: true,
				description: "The question to ask about the image (e.g. describe, OCR, compare)."
			},
			temperature: {
				type: "number",
				description: "Optional sampling temperature override (0..2); defaults to the plugin setting."
			}
		},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					text: {
						type: "string",
						required: true
					},
					model: {
						type: "string",
						required: true
					},
					imageSource: {
						type: "string",
						required: true
					},
					usage: {
						oneOf: [{
							type: "object",
							additionalProperties: true
						}, { type: "null" }],
						required: true
					}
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
			if (args.temperature !== void 0 && args.temperature !== null) options.temperature = args.temperature;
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
	}));
}
//#endregion
export { Config, DEFAULT_API_KEY_ENV, DEFAULT_BASE_URL, DEFAULT_MODEL, GLM_VISION_SETTINGS_NAMESPACE, TOOL_TIMEOUT_MS, apply, inject, name, resolveOptions };
