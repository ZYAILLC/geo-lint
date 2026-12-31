[English](README.md) | 简体中文

# geo-lint

<p>
  <a href="https://github.com/ZYAILLC/geo-lint/actions/workflows/ci.yml"><img src="https://github.com/ZYAILLC/geo-lint/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://github.com/ZYAILLC/geo-lint/releases/latest"><img src="https://img.shields.io/github/v/release/ZYAILLC/geo-lint" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D18.18-brightgreen" alt="Node >= 18.18">
  <img src="https://img.shields.io/badge/dependencies-0-informational" alt="零运行时依赖">
</p>

**零运行时依赖的开源 CLI 与 GitHub Action，用来一键体检网站是否真正对 AI 搜索与主流检索爬虫友好。**

许多 AI 搜索检索器（`OAI-SearchBot`、`PerplexityBot`、`ClaudeBot`、`Bytespider`、`Baiduspider` 等）不会执行重型前端 JS，也会被误配的 `robots.txt` 或返回 HTML 壳子的假 200 `/llms.txt` 挡在门外。`geo-lint` 在几秒内完成 **6 大 GEO / AEO 基础设施检查**，输出 0–100 分体检报告，并支持直接接入 CI 门禁。

## 检查项说明（满分 100）

| 检查项 | 分值 | 检测内容 |
| --- | :---: | --- |
| **无 JS 静态 HTML 可读性** | 25 | 不执行 JavaScript 直接抓取原始 HTML，校验 HTTP 200、中英文正文密度、`<title>`、`<meta description>`、`<h1>`，并识别空壳 SPA 与登录跳转 `?redirect=` 陷阱 |
| **robots.txt AI 爬虫放行情况** | 20 | 按 RFC 9309 规则解析 **11 个国内外主流爬虫**（`GPTBot`、`OAI-SearchBot`、`ChatGPT-User`、`ClaudeBot`、`Claude-SearchBot`、`PerplexityBot`、`Google-Extended`、`Googlebot`、`Bytespider`、`Baiduspider`、`YisouSpider`）的放行策略与 `Sitemap:` 声明 |
| **llms.txt 站点索引健康度** | 20 | 检测 `/llms.txt` 可达性、纯文本/Markdown 响应头（拦截 SPA 路由回退假 200）、`# 标题`、`> 摘要`、分节与有效外链 |
| **Canonical、索引权限与多语言** | 15 | 校验 `X-Robots-Tag` 与 `<meta name="robots">`（拦截误设 `noindex`）、唯一 `<link rel="canonical">`、`<html lang>` 以及多语言 `hreflang` / `x-default` |
| **JSON-LD 结构化数据与实体图谱** | 10 | 校验 `<script type="application/ld+json">` 语法，识别核心实体（`Organization`、`WebSite`、`Product`、`SoftwareApplication`、`FAQPage`、`Article`）与 `sameAs` 品牌互认链接 |
| **XML Sitemap 健康度** | 10 | 读取 `robots.txt` 声明（或 `/sitemap.xml`），验证 HTTP 200 及合法 `<urlset>` / `<sitemapindex>` 与 `<loc>` 条目数 |

## 快速开始

需要 **Node.js >= 18.18**（零第三方 npm 依赖）。

```bash
# 直接通过 GitHub 运行
npx github:ZYAILLC/geo-lint https://z-y.ai

# 或克隆到本地运行
git clone https://github.com/ZYAILLC/geo-lint.git
cd geo-lint
node ./bin/geo-lint.mjs https://example.com
```

### 参数说明

```bash
geo-lint <url> [more-urls...] [options]

Options:
  --format <pretty|json|markdown>  输出格式（默认 pretty）
  --lang <en|zh>                   输出语言（默认 en，支持 zh）
  --fail-under <0-100>             任一 URL 低于阈值则返回退出码 1（适合 CI 门禁）
  --timeout <ms>                   单次请求超时毫秒数（默认 10000）
  -h, --help                       查看帮助
  -v, --version                    查看版本
```

## 接入 GitHub Actions

在每次发布后自动校验上线页面的 AI 可读性，并把 Markdown 报告写入 Job Summary：

```yaml
name: GEO Crawl Check

on:
  workflow_dispatch:
  schedule:
    - cron: '0 8 * * 1'

jobs:
  geo-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: ZYAILLC/geo-lint@v1
        with:
          url: https://example.com
          fail-under: '80'
          write-summary: 'true'
```

## 延伸阅读与工具

- **完整排查清单**：[如何检查你的网站能否被 AI 爬虫正常读取](https://z-y.ai/zh/articles/check-if-ai-crawlers-can-read-your-site)
- **跨平台 AI 品牌可见度实测**：[Z-Y GEO 监测方法论](https://geo.z-y.ai/zh/method)——覆盖海外 4 大与中国 7 大主流 AI 引擎（ChatGPT、Gemini、Perplexity、Grok、豆包、DeepSeek、通义千问、文心一言、腾讯元宝、Kimi、智谱清言）的提及率、排位与引用信源
- **原生 GEO 友好的静态模板库**：[Z-Y Site 免费多语言静态 HTML 模板](https://site.z-y.ai/cases)
- **网络与出口诊断**：[Z-Y IPCheck](https://ipcheck.z-y.ai/zh)

## 参与贡献

欢迎提交 Issue 或 Pull Request。提交前请运行内置测试套件：

```bash
npm test
```

## 许可证

[MIT](LICENSE)

---

Made by [Z-Y](https://z-y.ai/zh)
