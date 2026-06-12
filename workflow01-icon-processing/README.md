# 工作流01 Icon 处理

批量 PNG 照片转透明线稿 icon，并通过 Potrace 导出 SVG。

当前线上版默认由用户自行填写 DashScope API Key，GitHub Pages 环境不再读取历史缓存里的 apiBase。

## 功能

- 上传多张 PNG
- 千问图像编辑 API 提取透明线稿 icon
- 输出统一尺寸 PNG
- Potrace 转 SVG
- SVG 线条粗细调节
- PNG / SVG 单张下载
- ZIP 批量导出

## 本地运行

安装依赖：

```bash
npm install
```

启动前端：

```bash
npm run web
```

启动本地后端：

```bash
npm run proxy
```

打开：

```text
http://127.0.0.1:8790
```

页面里填写用户自己的 DashScope API Key。

## 全功能线上部署

GitHub Pages 只能托管静态网页，不能运行千问代理和 Potrace。要让所有功能线上可用，推荐把这个 GitHub 仓库导入 Vercel。

Vercel 会部署：

- 前端页面：`outputs/workflow01-icon-processing.html`
- 千问转发接口：`/api/qwen-image-edit`
- Potrace 矢量化接口：`/api/vectorize-png`
- 健康检查：`/api/health`

线上使用时，用户在页面里填写自己的 DashScope API Key。后端只转发本次请求，不保存 Key。

## GitHub Pages 方案

如果只用 GitHub Pages，页面可以打开，但后端接口不可用。需要另外部署后端，然后用下面的方式打开页面：

```text
https://你的用户名.github.io/仓库名/?apiBase=https://你的后端域名
```

这样页面会把请求发到：

```text
https://你的后端域名/qwen-image-edit
https://你的后端域名/vectorize-png
```

## 安全说明

- 不要把 DashScope API Key 写进仓库。
- 当前线上方案要求用户在页面里自行填写 Key。
- 后端只使用请求头里的 Key 转发到 DashScope，不做持久化保存。
- 如果要开放给大团队，建议再加登录或访问码，避免公开接口被滥用。
