English | [简体中文](README-zh.md)

# geo-lint

<p>
  <a href="https://github.com/ZYAILLC/geo-lint/actions/workflows/ci.yml"><img src="https://github.com/ZYAILLC/geo-lint/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://github.com/ZYAILLC/geo-lint/releases/latest"><img src="https://img.shields.io/github/v/release/ZYAILLC/geo-lint" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D18.18-brightgreen" alt="Node >= 18.18">
  <img src="https://img.shields.io/badge/dependencies-0-informational" alt="Zero runtime dependencies">
</p>

**Zero-dependency CLI & GitHub Action to check whether AI search crawlers can actually read, parse, and cite your website.**

Most AI search fetchers (`OAI-SearchBot`, `PerplexityBot`, `ClaudeBot`, `Bytespider`, `Baiduspider`, etc.) skip heavy client-side JavaScript or stop at misconfigured `robots.txt` / SPA-fallback `/llms.txt` routes. `geo-lint` audits any public URL across **6 core GEO / AEO infrastructure checks** in seconds and gives you a CI-ready 0–100 score.

## What it checks (100 points)

| Check | Weight | What `geo-lint` verifies |
| --- | :---: | --- |
| **No-JS Static HTML Readability** | 25 | Fetches raw HTML without executing JS; verifies HTTP 200, readable English + CJK word count, `<title>`, `<meta description>`, `<h1>`, and detects empty SPA shells or auth-wall `?redirect=` traps |
| **robots.txt AI Crawler Access** | 20 | Parses RFC 9309 rules across **11 Global & China crawlers** (`GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `Claude-SearchBot`, `PerplexityBot`, `Google-Extended`, `Googlebot`, `Bytespider`, `Baiduspider`, `YisouSpider`) + `Sitemap:` declarations |
| **llms.txt AI Site Index** | 20 | Checks `/llms.txt` availability, plain-text/Markdown `Content-Type` (catching SPA HTML-fallback false `200`s), `# Title`, `> Summary`, sections, and curated Markdown links |
| **Canonical, Indexability & Language** | 15 | Checks `X-Robots-Tag` & `<meta name="robots">` (`noindex`), single `<link rel="canonical">`, `<html lang>`, and multilingual `hreflang` + `x-default` |
| **JSON-LD Structured Data & Entity Graph** | 10 | Validates `<script type="application/ld+json">` syntax, detects key entity schemas (`Organization`, `WebSite`, `Product`, `SoftwareApplication`, `FAQPage`, `Article`), and checks `sameAs` links |
| **XML Sitemap Health** | 10 | Resolves the sitemap from `robots.txt` (or `/sitemap.xml`), verifies HTTP 200 and valid `<urlset>` / `<sitemapindex>` XML with `<loc>` entries |

## Quick start

Requires **Node.js >= 18.18** (zero npm dependencies).

```bash
# Run directly from GitHub
npx github:ZYAILLC/geo-lint https://z-y.ai

# Or clone and run locally
git clone https://github.com/ZYAILLC/geo-lint.git
cd geo-lint
node ./bin/geo-lint.mjs https://example.com
```

### Example output

```text
geo-lint report for https://z-y.ai/
Score: 100/100 (Grade A)
────────────────────────────────────────────────────────────────────────
[PASS] No-JS Static HTML Readability (25/25)
       HTTP 200, 1316 readable words without JS, title/description/H1 present
[PASS] robots.txt AI Crawler Access (20/20)
       11/11 Global & China AI crawlers allowed, 1 sitemap(s) declared
[PASS] llms.txt AI Site Index (20/20)
       Found /llms.txt (3230 bytes, 4 section(s), 25 link(s))
[PASS] Canonical, Indexability & Language (15/15)
       Indexable, canonical=https://z-y.ai/, lang=en, 3 hreflang(s)
[PASS] JSON-LD Structured Data & Entity Graph (10/10)
       1 valid JSON-LD block(s) [Organization, WebSite, Service], 4 sameAs link(s)
[PASS] XML Sitemap Health (10/10)
       Valid urlset at https://z-y.ai/sitemap.xml (30 <loc> entries)
```

## CLI options

```bash
geo-lint <url> [more-urls...] [options]

Options:
  --format <pretty|json|markdown>  Output format (default: pretty)
  --lang <en|zh>                   Output language (default: en)
  --fail-under <0-100>             Exit with code 1 if any URL scores below threshold
  --timeout <ms>                   HTTP timeout per request in ms (default: 10000)
  -h, --help                       Show help
  -v, --version                    Show version
```

Audit multiple pages and output a Markdown table for PR comments:

```bash
node ./bin/geo-lint.mjs https://example.com https://example.com/pricing --format markdown --fail-under 80
```

## GitHub Action

Gate production deploys or run scheduled weekly GEO health checks in GitHub Actions:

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

The action outputs `score` and `grade`, and appends the Markdown report directly to `GITHUB_STEP_SUMMARY`.

## Programmatic API

```js
import { auditUrl } from '@zyaillc/geo-lint';

const report = await auditUrl('https://example.com', { timeoutMs: 10000 });
console.log(report.score, report.grade, report.checks);
```

## Related resources

- **Deep-dive checklist**: [How to Check If AI Crawlers Can Read Your Site](https://z-y.ai/articles/check-if-ai-crawlers-can-read-your-site)
- **Cross-engine visibility auditing**: [Z-Y GEO Methodology](https://geo.z-y.ai/method) — measure how 11 Global & China AI assistants (ChatGPT, Gemini, Perplexity, Grok, Doubao, DeepSeek, Qwen, ERNIE, Yuanbao, Kimi, Zhipu) actually mention, rank, and cite your brand
- **GEO-ready static templates**: [Z-Y Site Free Multilingual HTML Templates](https://site.z-y.ai/cases)
- **Network & exit diagnostics**: [Z-Y IPCheck](https://ipcheck.z-y.ai)

## Contributing

Issues and pull requests are welcome. Run the zero-dependency test suite before opening a PR:

```bash
npm test
```

## License

[MIT](LICENSE)

---

Made by [Z-Y](https://z-y.ai)
