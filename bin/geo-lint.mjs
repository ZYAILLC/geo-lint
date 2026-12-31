#!/usr/bin/env node
import { auditUrl } from '../src/audit.mjs';
import { formatMarkdown, formatPretty } from '../src/formatters.mjs';

const HELP = {
  en: `
geo-lint — Audit AI crawler access, llms.txt, static HTML readability, canonical/hreflang, JSON-LD, and sitemaps.

Usage:
  geo-lint <url> [more-urls...] [options]

Options:
  --format <pretty|json|markdown>  Output format (default: pretty)
  --lang <en|zh>                   Output language (default: en)
  --fail-under <0-100>             Exit with code 1 if any URL scores below threshold
  --timeout <ms>                   HTTP timeout per request in milliseconds (default: 10000)
  -h, --help                       Show this help message
  -v, --version                    Show version

Examples:
  geo-lint https://z-y.ai
  geo-lint https://example.com --lang zh --format markdown --fail-under 80
  geo-lint https://example.com https://docs.example.com --format json
`.trim(),
  zh: `
geo-lint — 检测网站的 AI 爬虫放行情况、llms.txt、无 JS 静态 HTML 可读性、canonical/hreflang、JSON-LD 与 Sitemap。

用法：
  geo-lint <url> [more-urls...] [options]

参数：
  --format <pretty|json|markdown>  输出格式（默认：pretty）
  --lang <en|zh>                   输出语言（默认：en）
  --fail-under <0-100>             任一 URL 得分低于阈值时以退出码 1 结束
  --timeout <ms>                   单次 HTTP 请求超时毫秒数（默认：10000）
  -h, --help                       查看帮助
  -v, --version                    查看版本

示例：
  geo-lint https://z-y.ai --lang zh
  geo-lint https://example.com --lang zh --format markdown --fail-under 80
  geo-lint https://example.com https://docs.example.com --format json
`.trim(),
};

function parseArgs(argv) {
  const urls = [];
  let format = 'pretty';
  let lang = 'en';
  let failUnder = null;
  let timeoutMs = 10000;
  let help = false;
  let version = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      help = true;
    } else if (arg === '-v' || arg === '--version') {
      version = true;
    } else if (arg === '--format') {
      format = argv[++i] || 'pretty';
    } else if (arg.startsWith('--format=')) {
      format = arg.slice('--format='.length);
    } else if (arg === '--lang') {
      lang = argv[++i] || 'en';
    } else if (arg.startsWith('--lang=')) {
      lang = arg.slice('--lang='.length);
    } else if (arg === '--fail-under') {
      failUnder = Number(argv[++i]);
    } else if (arg.startsWith('--fail-under=')) {
      failUnder = Number(arg.slice('--fail-under='.length));
    } else if (arg === '--timeout') {
      timeoutMs = Number(argv[++i]);
    } else if (arg.startsWith('--timeout=')) {
      timeoutMs = Number(arg.slice('--timeout='.length));
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      urls.push(arg);
    }
  }

  if (!['pretty', 'json', 'markdown'].includes(format)) {
    throw new Error(`Invalid --format value: ${format}. Use pretty, json, or markdown.`);
  }
  if (!['en', 'zh'].includes(lang)) {
    throw new Error(`Invalid --lang value: ${lang}. Use en or zh.`);
  }
  if (failUnder !== null && (Number.isNaN(failUnder) || failUnder < 0 || failUnder > 100)) {
    throw new Error('--fail-under must be a number between 0 and 100.');
  }
  if (Number.isNaN(timeoutMs) || timeoutMs < 500) {
    throw new Error('--timeout must be at least 500 ms.');
  }

  return { urls, format, lang, failUnder, timeoutMs, help, version };
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}\n`);
    console.error(HELP.en);
    process.exit(2);
  }

  if (opts.version) {
    console.log('1.0.0');
    return;
  }

  if (opts.help || opts.urls.length === 0) {
    console.log(HELP[opts.lang]);
    process.exit(opts.help ? 0 : 2);
  }

  const reports = [];
  for (const url of opts.urls) {
    const report = await auditUrl(url, { timeoutMs: opts.timeoutMs });
    reports.push(report);
  }

  if (opts.format === 'json') {
    console.log(JSON.stringify(reports.length === 1 ? reports[0] : reports, null, 2));
  } else if (opts.format === 'markdown') {
    console.log(reports.map((r) => formatMarkdown(r, { lang: opts.lang })).join('\n\n---\n\n'));
  } else {
    for (const r of reports) {
      console.log(formatPretty(r, { lang: opts.lang }));
    }
  }

  if (opts.failUnder !== null) {
    const below = reports.filter((r) => r.score < opts.failUnder);
    if (below.length > 0) {
      process.exit(1);
    }
  }
}

main().catch((err) => {
  console.error(`Fatal error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(2);
});
