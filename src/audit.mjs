import {
  AI_BOTS,
  evaluateBotAccess,
  parseHtmlDocument,
  parseLlmsTxt,
  parseRobotsTxt,
  parseSitemapXml,
} from './parsers.mjs';

const DEFAULT_UA = 'geo-lint/1.0 (+https://github.com/ZYAILLC/geo-lint)';

async function safeFetch(url, { timeoutMs = 10000, userAgent = DEFAULT_UA, fetchImpl = globalThis.fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetchImpl(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'user-agent': userAgent,
        accept: 'text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.8',
      },
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      finalUrl: res.url || url,
      redirected: Boolean(res.redirected) || (res.url && res.url !== url),
      contentType: res.headers.get('content-type') || '',
      xRobotsTag: res.headers.get('x-robots-tag') || '',
      ms: Date.now() - started,
      text,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      finalUrl: url,
      redirected: false,
      contentType: '',
      xRobotsTag: '',
      ms: Date.now() - started,
      text: '',
      error: err?.name === 'AbortError' ? `Timeout after ${timeoutMs}ms` : err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeTargetUrl(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) throw new Error('Target URL is required.');
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const u = new URL(withScheme);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error(`Unsupported protocol: ${u.protocol}`);
  }
  return u;
}

/**
 * Audit a single URL for GEO & AI-crawler readiness.
 */
export async function auditUrl(rawUrl, options = {}) {
  const target = normalizeTargetUrl(rawUrl);
  const origin = target.origin;
  const pathname = target.pathname || '/';

  const [pageRes, robotsRes, llmsRes] = await Promise.all([
    safeFetch(target.href, options),
    safeFetch(`${origin}/robots.txt`, options),
    safeFetch(`${origin}/llms.txt`, options),
  ]);

  const parsedRobots = robotsRes.ok ? parseRobotsTxt(robotsRes.text) : { groups: [], sitemaps: [] };

  // Resolve primary sitemap URL: prefer first Sitemap declared in robots.txt, fallback to /sitemap.xml
  const sitemapUrl = parsedRobots.sitemaps[0] || `${origin}/sitemap.xml`;
  const sitemapRes = await safeFetch(sitemapUrl, options);

  const checks = [];

  // 1. Page reachability & no-JS static HTML readability (25 pts)
  const html = pageRes.ok ? parseHtmlDocument(pageRes.text, pageRes.finalUrl) : null;
  const redirectHasAuthTrap = /[?&](?:redirect|next|return_to|callback)=/i.test(pageRes.finalUrl) || /\/(?:login|signin|auth)\b/i.test(new URL(pageRes.finalUrl).pathname);

  if (!pageRes.ok) {
    checks.push({
      id: 'static-html',
      title: 'No-JS Static HTML Readability',
      status: 'fail',
      score: 0,
      maxScore: 25,
      summary: pageRes.error ? `Fetch failed: ${pageRes.error}` : `HTTP ${pageRes.status} on ${target.href}`,
      fix: 'Ensure the page returns HTTP 200 without requiring cookies or client-side JavaScript.',
      details: { status: pageRes.status, finalUrl: pageRes.finalUrl, ms: pageRes.ms },
    });
  } else {
    let pts = 0;
    const notes = [];
    if (html.text.effectiveWords >= 120) pts += 15;
    else if (html.text.effectiveWords >= 50) {
      pts += 9;
      notes.push(`Low static word count (${html.text.effectiveWords} words without JS)`);
    } else {
      notes.push(
        html.text.looksLikeSpaShell
          ? `Empty SPA shell detected (${html.text.effectiveWords} words without JS)`
          : `Very sparse static text (${html.text.effectiveWords} words without JS)`
      );
    }

    if (html.title) pts += 4;
    else notes.push('Missing <title>');

    if (html.metaDescription) pts += 3;
    else notes.push('Missing <meta name="description">');

    if (html.h1) pts += 3;
    else notes.push('Missing <h1>');

    if (redirectHasAuthTrap) {
      pts = Math.max(0, pts - 10);
      notes.push(`Redirected to auth/login URL (${pageRes.finalUrl})`);
    }

    const status = pts >= 22 ? 'pass' : pts >= 12 ? 'warn' : 'fail';
    checks.push({
      id: 'static-html',
      title: 'No-JS Static HTML Readability',
      status,
      score: pts,
      maxScore: 25,
      summary:
        notes.length === 0
          ? `HTTP ${pageRes.status}, ${html.text.effectiveWords} readable words without JS, title/description/H1 present (${pageRes.ms}ms)`
          : notes.join('; '),
      fix:
        status === 'pass'
          ? null
          : 'Pre-render core copy, <title>, <meta description>, and <h1> into initial static HTML (SSR/SSG) so AI fetchers that skip JavaScript can read the page.',
      details: {
        status: pageRes.status,
        ms: pageRes.ms,
        title: html.title,
        h1: html.h1,
        effectiveWords: html.text.effectiveWords,
        latinWords: html.text.latinWords,
        cjkChars: html.text.cjkChars,
        looksLikeSpaShell: html.text.looksLikeSpaShell,
        redirectHasAuthTrap,
      },
    });
  }

  // 2. robots.txt AI crawler access (20 pts)
  const botResults = AI_BOTS.map((bot) => ({
    ...bot,
    ...evaluateBotAccess(parsedRobots, bot.name, pathname),
  }));
  const blockedBots = botResults.filter((b) => !b.allowed);
  const allowedCount = botResults.length - blockedBots.length;

  {
    let pts = 0;
    const notes = [];
    if (!robotsRes.ok) {
      pts = 10;
      notes.push(`No /robots.txt found (HTTP ${robotsRes.status || 'err'}); crawlers default to allowed but lack Sitemap hints`);
    } else {
      const ratio = allowedCount / botResults.length;
      pts = Math.round(ratio * 17);
      if (parsedRobots.sitemaps.length > 0) pts += 3;
      else notes.push('No Sitemap directive in /robots.txt');
      if (blockedBots.length > 0) {
        notes.push(`Blocked ${blockedBots.length}/${botResults.length} crawlers: ${blockedBots.map((b) => b.name).join(', ')}`);
      }
    }
    const status = pts >= 17 ? 'pass' : pts >= 10 ? 'warn' : 'fail';
    checks.push({
      id: 'robots',
      title: 'robots.txt AI Crawler Access',
      status,
      score: pts,
      maxScore: 20,
      summary:
        notes.length === 0
          ? `${allowedCount}/${botResults.length} Global & China AI crawlers allowed, ${parsedRobots.sitemaps.length} sitemap(s) declared`
          : notes.join('; '),
      fix:
        status === 'pass'
          ? null
          : 'Publish /robots.txt allowing target AI search crawlers (e.g. OAI-SearchBot, PerplexityBot, ClaudeBot, Googlebot, Bytespider, Baiduspider) and declare your Sitemap URL.',
      details: {
        status: robotsRes.status,
        sitemapsDeclared: parsedRobots.sitemaps,
        bots: botResults,
      },
    });
  }

  // 3. /llms.txt presence & structure (20 pts)
  const llms = llmsRes.ok ? parseLlmsTxt(llmsRes.text, llmsRes.contentType) : null;
  {
    let pts = 0;
    let summary = '';
    if (!llmsRes.ok) {
      summary = `/llms.txt missing (HTTP ${llmsRes.status || 'err'})`;
    } else if (llms.looksLikeHtml) {
      summary = '/llms.txt returned HTML (likely SPA fallback 200) instead of plain Markdown';
    } else {
      if (llms.hasH1) pts += 6;
      if (llms.hasSummary) pts += 5;
      if (llms.linkCount >= 3) pts += 6;
      else if (llms.linkCount >= 1) pts += 3;
      if (llms.sectionCount >= 1) pts += 3;
      summary = `Found /llms.txt (${llms.byteLength} bytes, ${llms.sectionCount} section(s), ${llms.linkCount} link(s))`;
      if (!llms.hasH1) summary += ' — missing # Title';
      if (!llms.hasSummary) summary += ' — missing > summary quote';
    }
    const status = pts >= 17 ? 'pass' : pts >= 8 ? 'warn' : 'fail';
    checks.push({
      id: 'llms-txt',
      title: 'llms.txt AI Site Index',
      status,
      score: pts,
      maxScore: 20,
      summary,
      fix:
        status === 'pass'
          ? null
          : 'Add a plain-text /llms.txt at your site root with an H1 title, a blockquote summary (> ...), and curated Markdown links to key product, pricing, and documentation pages.',
      details: {
        url: `${origin}/llms.txt`,
        status: llmsRes.status,
        contentType: llmsRes.contentType,
        ...(llms || { valid: false }),
      },
    });
  }

  // 4. Canonical, hreflang & indexability (15 pts)
  {
    let pts = 0;
    const notes = [];
    const xRobotsNoindex = /\bnoindex\b/i.test(pageRes.xRobotsTag);
    const metaNoindex = Boolean(html && html.metaRobots.some((r) => /\bnoindex\b/i.test(r)));

    if (!html) {
      notes.push('Skipped (page did not return HTML)');
    } else if (xRobotsNoindex || metaNoindex) {
      notes.push('Page has noindex directive (blocked from search & AI retrieval)');
    } else {
      pts += 6; // indexable
      if (html.canonicals.length === 1) {
        pts += 5;
      } else if (html.canonicals.length > 1) {
        pts += 2;
        notes.push(`Multiple canonical tags found (${html.canonicals.length})`);
      } else {
        notes.push('Missing <link rel="canonical">');
      }

      if (html.htmlLang) pts += 2;
      else notes.push('Missing <html lang="...">');

      if (html.hreflangs.length === 0) {
        // Single-language sites get full credit if html lang is set
        pts += 2;
      } else {
        const hasXDefault = html.hreflangs.some((h) => h.hreflang === 'x-default');
        if (hasXDefault) pts += 2;
        else {
          pts += 1;
          notes.push(`Found ${html.hreflangs.length} hreflang tag(s) without x-default`);
        }
      }
    }
    const status = pts >= 13 ? 'pass' : pts >= 8 ? 'warn' : 'fail';
    checks.push({
      id: 'canonical-hreflang',
      title: 'Canonical, Indexability & Language',
      status,
      score: pts,
      maxScore: 15,
      summary:
        notes.length === 0
          ? `Indexable, canonical=${html.canonicals[0]}, lang=${html.htmlLang}${html.hreflangs.length ? `, ${html.hreflangs.length} hreflang(s)` : ''}`
          : notes.join('; '),
      fix:
        status === 'pass'
          ? null
          : 'Add a single self-referencing <link rel="canonical">, declare <html lang="...">, include x-default for multilingual hreflang sets, and remove stray noindex headers.',
      details: {
        xRobotsTag: pageRes.xRobotsTag || null,
        metaRobots: html?.metaRobots || [],
        canonical: html?.canonicals || [],
        htmlLang: html?.htmlLang || null,
        hreflangs: html?.hreflangs || [],
      },
    });
  }

  // 5. JSON-LD Structured Data & sameAs Entity Graph (10 pts)
  {
    let pts = 0;
    const notes = [];
    if (!html) {
      notes.push('Skipped (page did not return HTML)');
    } else if (html.jsonLd.blockCount === 0 && html.jsonLd.errors.length === 0) {
      notes.push('No application/ld+json structured data found');
    } else {
      if (html.jsonLd.errors.length > 0) {
        notes.push(`${html.jsonLd.errors.length} invalid JSON-LD block(s): ${html.jsonLd.errors[0]}`);
      }
      if (html.jsonLd.blockCount > 0) pts += 5;
      const keyTypes = ['Organization', 'WebSite', 'SoftwareApplication', 'Product', 'Article', 'FAQPage'];
      const hasKeyType = html.jsonLd.types.some((t) => keyTypes.includes(t));
      if (hasKeyType) pts += 3;
      else if (html.jsonLd.blockCount > 0) notes.push('Add Organization / Product / FAQPage / Article schema');

      if (html.jsonLd.sameAs.length > 0) pts += 2;
      else if (html.jsonLd.blockCount > 0) notes.push('No sameAs entity links found in JSON-LD');
    }
    const status = pts >= 8 ? 'pass' : pts >= 5 ? 'warn' : 'fail';
    checks.push({
      id: 'json-ld',
      title: 'JSON-LD Structured Data & Entity Graph',
      status,
      score: pts,
      maxScore: 10,
      summary:
        notes.length === 0
          ? `${html.jsonLd.blockCount} valid JSON-LD block(s) [${html.jsonLd.types.join(', ')}], ${html.jsonLd.sameAs.length} sameAs link(s)`
          : notes.join('; '),
      fix:
        status === 'pass'
          ? null
          : 'Embed valid <script type="application/ld+json"> with Organization (including sameAs links to GitHub/X/Trustpilot) plus Product/SoftwareApplication or FAQPage schema.',
      details: html?.jsonLd || { blockCount: 0, errors: [], types: [], sameAs: [] },
    });
  }

  // 6. Sitemap XML Health (10 pts)
  const sitemap = sitemapRes.ok ? parseSitemapXml(sitemapRes.text) : null;
  {
    let pts = 0;
    let summary = '';
    if (!sitemapRes.ok) {
      summary = `Sitemap unreachable at ${sitemapUrl} (HTTP ${sitemapRes.status || 'err'})`;
    } else if (!sitemap.valid) {
      summary = `Sitemap at ${sitemapUrl} is not valid XML (<urlset> or <sitemapindex> missing)`;
    } else {
      pts = 10;
      summary = `Valid ${sitemap.kind} at ${sitemapUrl} (${sitemap.locCount} <loc> entries)`;
    }
    const status = pts >= 10 ? 'pass' : 'fail';
    checks.push({
      id: 'sitemap',
      title: 'XML Sitemap Health',
      status,
      score: pts,
      maxScore: 10,
      summary,
      fix: status === 'pass' ? null : 'Serve a valid /sitemap.xml (<urlset> or <sitemapindex>) returning HTTP 200 and reference it in /robots.txt.',
      details: {
        url: sitemapUrl,
        status: sitemapRes.status,
        ...(sitemap || { valid: false, kind: 'unknown', locCount: 0 }),
      },
    });
  }

  const score = checks.reduce((sum, c) => sum + c.score, 0);
  const maxScore = checks.reduce((sum, c) => sum + c.maxScore, 0);
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';

  return {
    url: target.href,
    finalUrl: pageRes.finalUrl,
    auditedAt: new Date().toISOString(),
    score,
    maxScore,
    grade,
    checks,
  };
}
