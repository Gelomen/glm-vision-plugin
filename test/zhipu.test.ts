import { describe, it, expect } from "vitest";
import { toImageUrl } from "../src/zhipu.js";

describe("toImageUrl", () => {
  it("passes an http(s) URL through unchanged", () => {
    expect(toImageUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
  });
  it("passes a data: URI through unchanged (no file read)", () => {
    const uri = "data:image/png;base64,iVBORw0KGgo=";
    expect(toImageUrl(uri)).toBe(uri);
  });
});
