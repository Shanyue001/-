# 工作流01 Icon 处理与矢量化流程图

```mermaid
flowchart TD
  A["上传 PNG 照片"] --> B["浏览器预处理<br/>读取尺寸、居中到正方形画布"]
  B --> C{"处理模式"}
  C -->|千问图像编辑 API| D["DashScope / 千问<br/>提取透明线稿 Icon PNG"]
  C -->|本地预览| E["Canvas 生成粗略线稿 PNG"]
  D --> F["统一透明背景、尺寸、线稿颜色"]
  E --> F
  F --> G{"是否开启 SVG 输出"}
  G -->|开启 Potrace| H["浏览器将线稿 PNG<br/>提交到本地 /vectorize-png"]
  H --> I["Node 服务调用 Potrace<br/>位图描摹为 SVG"]
  I --> J["返回透明 SVG"]
  G -->|关闭| K["只保留 PNG"]
  J --> L["预览审核<br/>PNG + SVG 下载"]
  K --> L
  L --> M["批量导出 ZIP<br/>icons/*.png + svg/*.svg + manifest.json"]

  subgraph Local["本地/团队开发环境"]
    N["npm run web<br/>静态网页服务"]
    O["npm run proxy<br/>千问代理 + Potrace 矢量化服务"]
  end

  subgraph GitHub["后续 GitHub 上线"]
    P["GitHub Pages 只托管 HTML/CSS/JS"]
    Q["矢量化需连接可访问的后端服务<br/>不能在静态网页里直接运行 potrace 命令"]
  end
```

## 推荐部署拆分

- 前端：`outputs/workflow01-icon-processing.html`，可放到 GitHub Pages。
- 本地服务：`outputs/openai-image-proxy.mjs`，提供 `/qwen-image-edit` 和 `/vectorize-png`。
- 团队本地启动：一个终端运行 `npm run web`，另一个终端运行 `npm run proxy`。
- 后续线上版：把 `npm run proxy` 对应的能力部署成服务，再把网页里的接口地址改成线上服务地址。
