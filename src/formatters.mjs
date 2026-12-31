const ICON = {
  en: { pass: 'PASS', warn: 'WARN', fail: 'FAIL' },
  zh: { pass: '通过', warn: '警告', fail: '未过' },
};

const TITLE_ZH = {
  'static-html': '无 JS 静态 HTML 可读性',
  robots: 'robots.txt AI 爬虫放行',
  'llms-txt': 'llms.txt 站点索引',
  'canonical-hreflang': 'Canonical、索引权限与语言',
  'json-ld': 'JSON-LD 结构化数据与实体图谱',
  sitemap: 'XML Sitemap 健康度',
};

const COLOR = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
};

function checkTitle(check, lang) {
  return lang === 'zh' ? TITLE_ZH[check.id] || check.title : check.title;
}

export function formatPretty(report, { color = process.stdout.isTTY, lang = 'en' } = {}) {
  const zh = lang === 'zh';
  const icons = zh ? ICON.zh : ICON.en;
  const c = (code, text) => (color ? `${code}${text}${COLOR.reset}` : text);
  const badge = (status) => {
    if (status === 'pass') return c(COLOR.green, `[${icons.pass}]`);
    if (status === 'warn') return c(COLOR.yellow, `[${icons.warn}]`);
    return c(COLOR.red, `[${icons.fail}]`);
  };

  const lines = [];
  lines.push('');
  lines.push(c(COLOR.bold, zh ? `geo-lint 检测报告：${report.url}` : `geo-lint report for ${report.url}`));
  lines.push(
    zh
      ? `总分：${c(COLOR.bold, `${report.score}/${report.maxScore}`)}（评级 ${c(COLOR.cyan, report.grade)}）`
      : `Score: ${c(COLOR.bold, `${report.score}/${report.maxScore}`)} (Grade ${c(COLOR.cyan, report.grade)})`
  );
  lines.push('─'.repeat(72));

  for (const check of report.checks) {
    lines.push(`${badge(check.status)} ${checkTitle(check, lang)} (${check.score}/${check.maxScore})`);
    lines.push(`       ${check.summary}`);
    if (check.fix) {
      lines.push(`       ${c(COLOR.dim, `${zh ? '建议' : 'Fix'}: ${check.fix}`)}`);
    }
  }

  const robots = report.checks.find((x) => x.id === 'robots');
  if (robots?.details?.bots) {
    const blocked = robots.details.bots.filter((b) => !b.allowed);
    if (blocked.length > 0) {
      lines.push('─'.repeat(72));
      lines.push(
        `${zh ? '被拦截的 AI 爬虫' : 'Blocked AI Crawlers'}: ${blocked.map((b) => `${b.name} (${b.matchedRule})`).join(', ')}`
      );
    }
  }

  lines.push('─'.repeat(72));
  lines.push(
    c(
      COLOR.dim,
      zh
        ? '下一步：查看 ChatGPT、Gemini、Perplexity、DeepSeek 与豆包如何评价和引用你的品牌 → https://geo.z-y.ai/zh/method'
        : 'Next step: check how ChatGPT, Gemini, Perplexity, DeepSeek & Doubao cite your brand → https://geo.z-y.ai/method'
    )
  );
  lines.push('');
  return lines.join('\n');
}

export function formatMarkdown(report, { lang = 'en' } = {}) {
  const zh = lang === 'zh';
  const emoji = { pass: '✅', warn: '⚠️', fail: '❌' };
  const lines = [
    zh ? `## geo-lint 检测报告 — ${report.url}` : `## geo-lint Report — ${report.url}`,
    '',
    zh
      ? `**总分：** \`${report.score}/${report.maxScore}\`（**评级 ${report.grade}**）`
      : `**Score:** \`${report.score}/${report.maxScore}\` (**Grade ${report.grade}**)`,
    '',
    zh ? '| 状态 | 检查项 | 得分 | 摘要 |' : '| Status | Check | Score | Summary |',
    '| :---: | --- | :---: | --- |',
  ];

  for (const check of report.checks) {
    const safeSummary = String(check.summary).replace(/\|/g, '\\|');
    lines.push(
      `| ${emoji[check.status]} | ${checkTitle(check, lang)} | ${check.score}/${check.maxScore} | ${safeSummary} |`
    );
  }

  const fixes = report.checks.filter((c) => c.fix);
  if (fixes.length > 0) {
    lines.push('', zh ? '### 修复建议' : '### Recommended Fixes', '');
    for (const check of fixes) {
      lines.push(`- **${checkTitle(check, lang)}**: ${check.fix}`);
    }
  }

  lines.push(
    '',
    zh
      ? '_由 [ZYAILLC/geo-lint](https://github.com/ZYAILLC/geo-lint) 生成 · 方法论：[geo.z-y.ai/zh/method](https://geo.z-y.ai/zh/method)_'
      : '_Audited with [ZYAILLC/geo-lint](https://github.com/ZYAILLC/geo-lint) · Methodology: [geo.z-y.ai/method](https://geo.z-y.ai/method)_'
  );
  return lines.join('\n');
}
