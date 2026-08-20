/**
 * 粘贴图片路由的纯函数层：把消息 content 中的 image block 并发替换为 GLM 分析文字。
 * 不依赖 cordis/DSH 运行时，便于单测。
 *
 * @module glm-vision-plugin/route
 */

/** 粘贴图片路由给 GLM 时使用的固定通用问题。 */
export const PASTE_QUESTION =
  "详细描述这张图片的内容,包括任何文字、界面元素、数据、图表、代码或颜色,用中文,力求完整准确。";

/** 轻量结构类型:一个内容块(text 或 image)。 */
export interface RouteBlock {
  type: string;
  text?: string;
  attachment?: { attachmentId: string; mediaType: string };
  [key: string]: unknown;
}
/** 轻量结构类型:一条消息(只关心 id 与 content)。 */
export interface RouteMessage {
  id: string;
  content: RouteBlock[];
  [key: string]: unknown;
}
/** 分析一个 image block 的回调:接收 attachment ref,返回 GLM 文字(失败时抛出)。 */
export type AnalyzeImageBlock = (attachment: NonNullable<RouteBlock["attachment"]>, signal?: AbortSignal) => Promise<string>;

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
export async function routeImagesInMessages(
  messages: ReadonlyArray<RouteMessage>,
  enabled: boolean,
  analyze: AnalyzeImageBlock,
  signal?: AbortSignal,
): Promise<RouteMessage[]> {
  if (!enabled) return messages.slice();
  return Promise.all(
    messages.map(async (message) => {
      const images = message.content.filter((block) => block.type === "image");
      if (images.length === 0) return message;
      const results = await Promise.all(
        images.map(async (block, index) => {
          try {
            const text = await analyze(block.attachment as NonNullable<RouteBlock["attachment"]>, signal);
            return { type: "text" as const, text: `[图片 ${index + 1}（GLM 分析）]: ${text}` };
          } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            return { type: "text" as const, text: `[图片 ${index + 1} 分析失败: ${detail}]` };
          }
        }),
      );
      const content: RouteBlock[] = [];
      let resultIndex = 0;
      for (const block of message.content) {
        if (block.type === "image") content.push(results[resultIndex++]);
        else content.push(block);
      }
      return { ...message, content };
    }),
  );
}
