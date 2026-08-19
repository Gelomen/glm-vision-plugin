# @gelomen/glm-vision-plugin

DSH 插件：把智谱（Zhipu）GLM 视觉模型接进 DSH，提供 `analyze_image` 工具。

## 构建

```sh
pnpm install
pnpm build
```

## 安装

### 方式一：npm（推荐）

```sh
dsh plugin --profile web add @gelomen/glm-vision-plugin
```

装完重启 `dsh web` 生效。

### 方式二：手动装配

1. 在 `~/.dsh/profiles/web/package.json` 的 `dependencies` 加 `"@gelomen/glm-vision-plugin": "^0.1.0"`；
2. 在 `dsh.profile.bundles` 数组追加 `"@gelomen/glm-vision-plugin"`；
3. `cd ~/.dsh/profiles/web && pnpm install`，重启 `dsh web`。

### 方式三：git 直装

```sh
dsh plugin --profile web add Gelomen/glm-vision-plugin
```

## 默认值

| 项 | 默认 |
| --- | --- |
| 端点 | `https://open.bigmodel.cn/api/paas/v4` |
| 模型 | `glm-4.6v-flash` |
| 温度 | `0.3` |
| 超时 | 90s |
| credentials 引用 | `ZHIPU_API_KEY` |
