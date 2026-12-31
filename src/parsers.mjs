/**
 * Pure parsers for GEO & AI-crawler audit signals.
 * Zero runtime dependencies — designed for Node >= 18.
 */

export const AI_BOTS = [
  { name: 'GPTBot', group: 'global', role: 'OpenAI training & indexing' },
  { name: 'OAI-SearchBot', group: 'global', role: 'ChatGPT Search' },
  { name: 'ChatGPT-User', group: 'global', role: 'ChatGPT live browsing' },
  { name: 'ClaudeBot', group: 'global', role: 'Anthropic web indexing' },
  { name: 'Claude-SearchBot', group: 'global', role: 'Claude search' },
  { name: 'PerplexityBot', group: 'global', role: 'Perplexity AI Search' },
  { name: 'Google-Extended', group: 'global', role: 'Gemini / Google AI grounding' },
  { name: 'Googlebot', group: 'global', role: 'Google Search' },
  { name: 'Bytespider', group: 'china', role: 'Doubao / ByteDance search' },
  { name: 'Baiduspider', group: 'china', role: 'Baidu / ERNIE Bot search' },
  { name: 'YisouSpider', group: 'china', role: 'Quark / Alibaba ecosystem' },
];

/**
 * Parse robots.txt into per-agent rule groups and Sitemap URLs.
 */
export function parseRobotsTxt(text) {
  const groups = [];
  const sitemaps = [];
  let current = null;
  let seenRuleInGroup = false;

  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon === -1) continue;

    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === 'sitemap') {
      if (value) sitemaps.push(value);
      continue;
    }

    if (field === 'user-agent') {
      if (!current || seenRuleInGroup) {
        current = { agents: [], rules: [] };
        groups.push(current);
        seenRuleInGroup = false;
      }
      if (value) current.agents.push(value.toLowerCase());
      continue;
    }

    if ((field === 'allow' || field === 'disallow') && current) {
      seenRuleInGroup = true;
      current.rules.push({ type: field, path: value });
    }
  }

  return { groups, sitemaps };
}

function robotsRuleMatches(pattern, pathname) {
  if (pattern === '') return false;
  const endAnchored = pattern.endsWith('$');
  const core = endAnchored ? pattern.slice(0, -1) : pattern;
  const escaped = core.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  const regex = new RegExp(`^${escaped}${endAnchored ? '$' : ''}`);
  return regex.test(pathname);
}

/**
 * Evaluate whether a specific user-agent is allowed to crawl a pathname
 * according to RFC 9309 longest-match-wins semantics.
 */
export function evaluateBotAccess(parsedRobots, botName, pathname = '/') {
  const lower = botName.toLowerCase();
  const specificRules = [];
  const wildcardRules = [];

  for (const g of parsedRobots.groups) {
    if (g.agents.includes(lower)) {
      specificRules.push(...g.rules);
    } else if (g.agents.includes('*')) {
      wildcardRules.push(...g.rules);
    }
  }

  const activeRules = specificRules.length > 0 ? specificRules : wildcardRules;
  if (activeRules.length === 0) {
    return { allowed: true, matchedRule: null, source: 'default' };
  }

  let best = null;
  for (const rule of activeRules) {
    if (rule.type === 'disallow' && rule.path === '') {
      // Empty Disallow means allow everything (lowest specificity).
      if (!best) best = { type: 'allow', path: '', len: 0 };
      continue;
    }
    if (robotsRuleMatches(rule.path, pathname)) {
      const len = rule.path.length;
      if (!best || len > best.len || (len === best.len && rule.type === 'allow' && best.type === 'disallow')) {
        best = { type: rule.type, path: rule.path, len };
      }
    }
  }

  if (!best) {
    return { allowed: true, matchedRule: null, source: specificRules.length > 0 ? 'specific' : 'wildcard' };
  }
  return {
    allowed: best.type === 'allow',
    matchedRule: `${best.type === 'allow' ? 'Allow' : 'Disallow'}: ${best.path}`,
    source: specificRules.length > 0 ? 'specific' : 'wildcard',
  };
}

/**
 * Validate llms.txt content (detecting SPA HTML fallback false-200 pages).
 */
export function parseLlmsTxt(text, contentType = '') {
  const raw = String(text || '');
  const trimmed = raw.trim();
  const ct = String(contentType || '').toLowerCase();

  const looksLikeHtml =
    ct.includes('text/html') ||
    /^<!doctype\s+html/i.test(trimmed) ||
    /^<html[\s>]/i.test(trimmed) ||
    /<head[\s>]/i.test(trimmed.slice(0, 500));

  if (!trimmed || looksLikeHtml) {
    return {
      valid: false,
      looksLikeHtml,
      hasH1: false,
      hasSummary: false,
      sectionCount: 0,
      linkCount: 0,
      byteLength: Buffer.byteLength(raw, 'utf8'),
    };
  }

  const lines = trimmed.split(/\r?\n/);
  const hasH1 = lines.some((l) => /^#\s+\S+/.test(l));
  const hasSummary = lines.some((l) => /^>\s+\S+/.test(l));
  const sectionCount = lines.filter((l) => /^##\s+\S+/.test(l)).length;
  const linkCount = (trimmed.match(/\[[^\]]+\]\(https?:\/\/[^)\s]+\)/g) || []).length;

  return {
    valid: hasH1 && (linkCount > 0 || trimmed.length >= 120),
    looksLikeHtml: false,
    hasH1,
    hasSummary,
    sectionCount,
    linkCount,
    byteLength: Buffer.byteLength(raw, 'utf8'),
  };
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
}

function parseAttributes(tag) {
  const attrs = {};
  const re = /([a-zA-Z0-9_:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(tag)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    attrs[key] = decodeHtmlEntities(val);
  }
  return attrs;
}

/**
 * Inspect raw no-JS HTML for visible copy, metadata, canonical/hreflang, and JSON-LD.
 */
export function parseHtmlDocument(html, baseUrl) {
  const raw = String(html || '');

  // Extract <html lang="...">
  const htmlTagMatch = raw.match(/<html\b([^>]*)>/i);
  const htmlLang = htmlTagMatch ? parseAttributes(htmlTagMatch[1]).lang || null : null;

  // Extract <title>
  const titleMatch = raw.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '';

  // Extract <h1>
  const h1Matches = [...raw.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) =>
    decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
  ).filter(Boolean);

  // Extract <meta> tags
  let metaDescription = '';
  const metaRobots = [];
  for (const m of raw.matchAll(/<meta\b([^>]*)\/?>/gi)) {
    const attrs = parseAttributes(m[1]);
    const name = (attrs.name || '').toLowerCase();
    if (name === 'description' && !metaDescription) {
      metaDescription = (attrs.content || '').trim();
    } else if (name === 'robots' || name === 'googlebot') {
      if (attrs.content) metaRobots.push(attrs.content.toLowerCase());
    }
  }

  // Extract <link rel="canonical"> and <link rel="alternate" hreflang="...">
  const canonicals = [];
  const hreflangs = [];
  for (const m of raw.matchAll(/<link\b([^>]*)\/?>/gi)) {
    const attrs = parseAttributes(m[1]);
    const rel = (attrs.rel || '').toLowerCase().split(/\s+/);
    if (rel.includes('canonical') && attrs.href) {
      try {
        canonicals.push(new URL(attrs.href, baseUrl).href);
      } catch {
        canonicals.push(attrs.href);
      }
    }
    if (rel.includes('alternate') && attrs.hreflang && attrs.href) {
      let resolved = attrs.href;
      try {
        resolved = new URL(attrs.href, baseUrl).href;
      } catch {
        // keep raw href
      }
      hreflangs.push({ hreflang: attrs.hreflang.toLowerCase(), href: resolved });
    }
  }

  // Extract JSON-LD blocks
  const jsonLdBlocks = [];
  const jsonLdErrors = [];
  const entityTypes = new Set();
  const sameAsLinks = [];

  function collectEntities(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) collectEntities(item);
      return;
    }
    if (node['@type']) {
      const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
      for (const t of types) {
        if (typeof t === 'string') entityTypes.add(t);
      }
    }
    if (node.sameAs) {
      const links = Array.isArray(node.sameAs) ? node.sameAs : [node.sameAs];
      for (const l of links) {
        if (typeof l === 'string' && /^https?:\/\//i.test(l)) sameAsLinks.push(l);
      }
    }
    if (Array.isArray(node['@graph'])) collectEntities(node['@graph']);
  }

  for (const m of raw.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = parseAttributes(m[1]);
    if ((attrs.type || '').toLowerCase().split(';')[0].trim() !== 'application/ld+json') continue;
    const body = m[2].trim();
    if (!body) continue;
    try {
      const parsed = JSON.parse(body);
      jsonLdBlocks.push(parsed);
      collectEntities(parsed);
    } catch (err) {
      jsonLdErrors.push(err instanceof Error ? err.message : String(err));
    }
  }

  // Strip non-visible sections and compute readable text density (English words + CJK chars)
  const bodyMatch = raw.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const bodyHtml = bodyMatch ? bodyMatch[1] : raw;
  const stripped = decodeHtmlEntities(
    bodyHtml
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();

  const latinWords = (stripped.match(/[A-Za-z0-9][A-Za-z0-9'-]*/g) || []).length;
  const cjkChars = (stripped.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g) || []).length;
  // Roughly 2 CJK chars ≈ 1 English word for density scoring
  const effectiveWords = latinWords + Math.round(cjkChars / 2);

  // Detect common empty SPA shell patterns
  const looksLikeSpaShell =
    effectiveWords < 40 &&
    (/<div\s+id=["'](?:root|app|__next|__nuxt)["'][^>]*>\s*<\/div>/i.test(bodyHtml) ||
      /enable javascript|javascript is required/i.test(raw));

  return {
    htmlLang,
    title,
    metaDescription,
    h1: h1Matches[0] || '',
    h1Count: h1Matches.length,
    metaRobots,
    canonicals,
    hreflangs,
    jsonLd: {
      blockCount: jsonLdBlocks.length,
      errors: jsonLdErrors,
      types: [...entityTypes],
      sameAs: [...new Set(sameAsLinks)],
    },
    text: {
      chars: stripped.length,
      latinWords,
      cjkChars,
      effectiveWords,
      looksLikeSpaShell,
    },
  };
}

/**
 * Inspect sitemap.xml body.
 */
export function parseSitemapXml(text) {
  const raw = String(text || '');
  const isUrlSet = /<urlset\b/i.test(raw);
  const isSitemapIndex = /<sitemapindex\b/i.test(raw);
  const locCount = (raw.match(/<loc\b[^>]*>[\s\S]*?<\/loc>/gi) || []).length;

  return {
    valid: (isUrlSet || isSitemapIndex) && locCount > 0,
    kind: isSitemapIndex ? 'sitemapindex' : isUrlSet ? 'urlset' : 'unknown',
    locCount,
  };
}
