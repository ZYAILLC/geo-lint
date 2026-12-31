import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  auditUrl,
  evaluateBotAccess,
  formatMarkdown,
  formatPretty,
  parseHtmlDocument,
  parseLlmsTxt,
  parseRobotsTxt,
  parseSitemapXml,
} from '../src/index.mjs';

test('parseRobotsTxt and evaluateBotAccess handle bot overrides and longest-match Allow', () => {
  const txt = `
# Global default
User-agent: *
Disallow: /admin/
Allow: /

User-agent: GPTBot
Disallow: /

User-agent: PerplexityBot
Disallow: /private/
Allow: /private/public-guide

Sitemap: https://example.com/sitemap.xml
`;
  const parsed = parseRobotsTxt(txt);
  assert.deepEqual(parsed.sitemaps, ['https://example.com/sitemap.xml']);
  assert.equal(evaluateBotAccess(parsed, 'OAI-SearchBot', '/').allowed, true);
  assert.equal(evaluateBotAccess(parsed, 'OAI-SearchBot', '/admin/panel').allowed, false);
  assert.equal(evaluateBotAccess(parsed, 'GPTBot', '/').allowed, false);
  assert.equal(evaluateBotAccess(parsed, 'PerplexityBot', '/private/secret').allowed, false);
  assert.equal(evaluateBotAccess(parsed, 'PerplexityBot', '/private/public-guide').allowed, true);
});

test('parseLlmsTxt distinguishes real Markdown from SPA HTML fallback 200', () => {
  const good = `# Example\n\n> Example builds developer tools.\n\n## Docs\n\n- [Guide](https://example.com/guide)\n- [Pricing](https://example.com/pricing)\n- [FAQ](https://example.com/faq)\n`;
  const resGood = parseLlmsTxt(good, 'text/plain; charset=utf-8');
  assert.equal(resGood.valid, true);
  assert.equal(resGood.hasH1, true);
  assert.equal(resGood.hasSummary, true);
  assert.equal(resGood.linkCount, 3);

  const spaHtml = `<!doctype html><html><head><title>App</title></head><body><div id="root"></div></body></html>`;
  const resBad = parseLlmsTxt(spaHtml, 'text/html; charset=utf-8');
  assert.equal(resBad.valid, false);
  assert.equal(resBad.looksLikeHtml, true);
});

test('parseHtmlDocument extracts English + CJK copy, canonical, hreflang, and @graph JSON-LD', () => {
  const html = `<!doctype html>
<html lang="en">
<head>
  <title>Acme GEO Guide</title>
  <meta name="description" content="Complete static HTML and AI crawler checklist.">
  <link rel="canonical" href="https://example.com/">
  <link rel="alternate" hreflang="en" href="https://example.com/">
  <link rel="alternate" hreflang="zh" href="https://example.com/zh">
  <link rel="alternate" hreflang="x-default" href="https://example.com/">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "name": "Acme", "sameAs": ["https://github.com/acme"] },
      { "@type": "FAQPage", "mainEntity": [] }
    ]
  }
  </script>
</head>
<body>
  <script>const ignored = "not visible text";</script>
  <h1>AI Crawler Readiness</h1>
  <p>${'Structured static HTML helps search engines and AI assistants read and cite pages accurately. '.repeat(15)}</p>
</body>
</html>`;
  const doc = parseHtmlDocument(html, 'https://example.com/');
  assert.equal(doc.htmlLang, 'en');
  assert.equal(doc.title, 'Acme GEO Guide');
  assert.equal(doc.h1, 'AI Crawler Readiness');
  assert.equal(doc.canonicals[0], 'https://example.com/');
  assert.equal(doc.hreflangs.length, 3);
  assert.deepEqual(doc.jsonLd.types.sort(), ['FAQPage', 'Organization']);
  assert.deepEqual(doc.jsonLd.sameAs, ['https://github.com/acme']);
  assert.ok(doc.text.effectiveWords >= 120);
  assert.equal(doc.text.looksLikeSpaShell, false);
});

test('parseHtmlDocument flags empty client-rendered SPA shell', () => {
  const spa = `<!doctype html><html><head><title>App</title></head><body><div id="root"></div><noscript>Please enable JavaScript</noscript></body></html>`;
  const doc = parseHtmlDocument(spa, 'https://spa.example.com/');
  assert.equal(doc.text.looksLikeSpaShell, true);
});

test('parseSitemapXml validates urlset and sitemapindex', () => {
  assert.equal(parseSitemapXml('<urlset><url><loc>https://example.com/</loc></url></urlset>').valid, true);
  assert.equal(parseSitemapXml('<sitemapindex><sitemap><loc>https://example.com/s1.xml</loc></sitemap></sitemapindex>').kind, 'sitemapindex');
  assert.equal(parseSitemapXml('<html>not xml</html>').valid, false);
});

test('auditUrl end-to-end scores healthy site high and broken SPA low', async () => {
  const healthyServer = http.createServer((req, res) => {
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('User-agent: *\nAllow: /\nSitemap: http://127.0.0.1/sitemap.xml\n');
      return;
    }
    if (req.url === '/llms.txt') {
      res.writeHead(200, { 'content-type': 'text/markdown' });
      res.end('# Healthy Site\n\n> Built for AI crawlers.\n\n## Links\n\n- [Home](https://example.com/)\n- [Docs](https://example.com/docs)\n- [Pricing](https://example.com/pricing)\n');
      return;
    }
    if (req.url === '/sitemap.xml') {
      res.writeHead(200, { 'content-type': 'application/xml' });
      res.end('<?xml version="1.0"?><urlset><url><loc>https://example.com/</loc></url></urlset>');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="en"><head>
      <title>Healthy Site</title>
      <meta name="description" content="Static HTML ready for AI search.">
      <link rel="canonical" href="http://127.0.0.1/">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Healthy","sameAs":["https://github.com/example"]}</script>
    </head><body><h1>Healthy Site</h1><p>${'Real pre-rendered product documentation and pricing facts. '.repeat(25)}</p></body></html>`);
  });

  await new Promise((resolve) => healthyServer.listen(0, '127.0.0.1', resolve));
  const { port } = healthyServer.address();
  // Rewrite sitemap host dynamically via custom fetch wrapper
  const base = `http://127.0.0.1:${port}`;
  try {
    const report = await auditUrl(`${base}/`, {
      fetchImpl: (url, init) => fetch(String(url).replace('http://127.0.0.1/sitemap.xml', `${base}/sitemap.xml`), init),
    });
    assert.equal(report.score, 100);
    assert.equal(report.grade, 'A');
    assert.match(formatPretty(report, { color: false }), /100\/100/);
    assert.match(formatPretty(report, { color: false, lang: 'zh' }), /总分：100\/100/);
    assert.match(formatMarkdown(report), /Grade A/);
    assert.match(formatMarkdown(report, { lang: 'zh' }), /评级 A/);
  } finally {
    healthyServer.close();
  }

  const brokenServer = http.createServer((req, res) => {
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('User-agent: *\nDisallow: /\n');
      return;
    }
    if (req.url === '/sitemap.xml') {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    // SPA fallback returns HTML 200 even on /llms.txt
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><html><head></head><body><div id="root"></div></body></html>');
  });

  await new Promise((resolve) => brokenServer.listen(0, '127.0.0.1', resolve));
  const brokenPort = brokenServer.address().port;
  try {
    const report = await auditUrl(`http://127.0.0.1:${brokenPort}/`);
    assert.ok(report.score < 20, `Expected broken SPA score < 20, got ${report.score}`);
    assert.equal(report.grade, 'F');
  } finally {
    brokenServer.close();
  }
});
