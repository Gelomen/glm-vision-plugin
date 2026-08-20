import { describe, it, expect, vi } from "vitest";
import { routeImagesInMessages, PASTE_QUESTION } from "../src/route.js";

type Block = { type: "text"; text: string } | { type: "image"; attachment: { id: string } };
type Msg = { id: string; role: "user"; content: Block[] };

const img = (id: string): Block => ({ type: "image", attachment: { id } });
const txt = (text: string): Block => ({ type: "text", text });
const msg = (id: string, content: Block[]): Msg => ({ id, role: "user", content });

describe("routeImagesInMessages", () => {
  it("returns messages untouched when disabled", async () => {
    const messages = [msg("m1", [img("a"), txt("hi")])];
    const out = await routeImagesInMessages(messages as any, false, () => Promise.resolve("x") as any);
    expect(out).toHaveLength(1);
    expect(out[0].content).toHaveLength(2);
    expect(out[0].content[0]).toBe(messages[0].content[0]); // 原对象引用不变
  });

  it("replaces each image block with GLM text, preserving text blocks and order", async () => {
    const analyze = vi.fn(async (_att: any) => "GLM says");
    const messages = [msg("m1", [img("a"), txt("hi"), img("b")])];
    const out = await routeImagesInMessages(messages as any, true, analyze as any);
    expect(analyze).toHaveBeenCalledTimes(2);
    const c = out[0].content;
    expect(c[0]).toEqual({ type: "text", text: "[图片 1（GLM 分析）]: GLM says" });
    expect(c[1]).toEqual({ type: "text", text: "hi" });
    expect(c[2]).toEqual({ type: "text", text: "[图片 2（GLM 分析）]: GLM says" });
  });

  it("keeps the original message id", async () => {
    const messages = [msg("m1", [img("a")])];
    const out = await routeImagesInMessages(messages as any, true, (async () => "x") as any);
    expect(out[0].id).toBe("m1");
  });

  it("downgrades a failed image to a placeholder text without breaking siblings", async () => {
    const analyze = vi.fn(async (att: any) => {
      if (att.id === "boom") throw new Error("no key");
      return "ok";
    });
    const messages = [msg("m1", [img("a"), img("boom")])];
    const out = await routeImagesInMessages(messages as any, true, analyze as any);
    const c = out[0].content;
    expect(c[0]).toEqual({ type: "text", text: "[图片 1（GLM 分析）]: ok" });
    expect(c[1]).toEqual({ type: "text", text: "[图片 2 分析失败: no key]" });
  });

  it("exposes a non-empty default question constant", () => {
    expect(typeof PASTE_QUESTION).toBe("string");
    expect(PASTE_QUESTION.trim().length).toBeGreaterThan(0);
  });
});
