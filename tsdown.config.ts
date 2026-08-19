import { defineConfig } from "tsdown";

export default [
  // host 半边：标准 ESM，import 的 @deepseek-ai/* 包由 DSH flat fallback 在运行时解析。
  defineConfig({
    entry: { index: "src/index.ts" },
    format: "esm",
    dts: false,
    clean: true,
    outDir: "lib"
  }),
  // browser 半边：CJS bundle，banner/footer 包成 window.__ModuleLoader__.load 形态。
  defineConfig({
    entry: { client: "src/client.tsx" },
    format: "cjs",
    dts: false,
    clean: false,
    outDir: "lib",
    external: ["react", "react/jsx-runtime"],
    banner: {
      js: 'window.__ModuleLoader__.load({ id: "@gelomen/glm-vision-plugin", factory: (require) => { var module = { exports: {} }; var exports = module.exports; Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });'
    },
    footer: {
      js: "return module.exports; } });"
    }
  })
];
