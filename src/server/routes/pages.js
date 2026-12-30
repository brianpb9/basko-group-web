// Halaman website: berkas statis, judul untuk mesin pencari, robots, dan sitemap.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { wibDate } from '../../lib/wib.js';
import { SEO_ROUTES, normalizePathname, buildJsonLd } from '../../data/seoRoutes.js';

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function registerPages(app, { distDir, publicBaseUrl, isDemo }) {
  app.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), {
      maxAge: '1y',
      immutable: true
    })
  );

  app.use(
    '/images',
    express.static(path.join(distDir, 'images'), {
      maxAge: '5m',
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
      }
    })
  );

  app.use(
    express.static(distDir, {
      index: false,
      maxAge: 0
    })
  );

  // Berkas aset yang tidak ada harus 404, bukan halaman HTML (tab lama setelah rilis baru).
  app.use('/assets', (_req, res) => res.status(404).type('text/plain').send('Berkas tidak ditemukan.'));

  app.get('/robots.txt', (req, res) => {
    const origin = publicBaseUrl;
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\n\nSitemap: ${origin}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = publicBaseUrl;
    const today = wibDate();
    const urls = Object.entries(SEO_ROUTES)
      .filter(([, meta]) => !meta.noindex)
      .map(([routePath, meta]) => {
        const loc = `${origin}${routePath === '/' ? '' : routePath}`;
        return `  <url>\n    <loc>${escapeAttr(loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${meta.changefreq || 'weekly'}</changefreq>\n    <priority>${meta.priority || '0.8'}</priority>\n  </url>`;
      })
      .join('\n');
    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
    );
  });

  let cachedHtmlTemplate = null;

  function renderSeoHtml(req) {
    const indexFile = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexFile)) return null;
    if (!cachedHtmlTemplate) {
      cachedHtmlTemplate = fs.readFileSync(indexFile, 'utf8');
    }
    const origin = publicBaseUrl;
    const routePath = normalizePathname(req.path);
    const meta = SEO_ROUTES[routePath] || SEO_ROUTES['/'];
    const canonicalUrl = `${origin}${routePath === '/' ? '' : routePath}`;
    const ogImage = `${origin}${meta.image}`;
    const jsonLdScripts = meta.noindex
      ? ''
      : buildJsonLd(routePath, origin)
          .map((schema) => `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`)
          .join('\n    ');

    const seoHead = [
      `<meta name="keywords" content="${escapeAttr(meta.keywords)}" />`,
      `<meta name="robots" content="${meta.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large'}" />`,
      `<meta name="geo.region" content="ID-SB" />`,
      `<meta name="geo.placename" content="Padang, Sumatera Barat" />`,
      `<meta name="geo.position" content="-0.9022;100.3508" />`,
      `<meta name="ICBM" content="-0.9022, 100.3508" />`,
      `<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`,
      `<meta property="og:type" content="website" />`,
      `<meta property="og:locale" content="id_ID" />`,
      `<meta property="og:site_name" content="Basko Lifestyle" />`,
      `<meta property="og:title" content="${escapeAttr(meta.title)}" />`,
      `<meta property="og:description" content="${escapeAttr(meta.description)}" />`,
      `<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`,
      `<meta property="og:image" content="${escapeAttr(ogImage)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${escapeAttr(meta.title)}" />`,
      `<meta name="twitter:description" content="${escapeAttr(meta.description)}" />`,
      `<meta name="twitter:image" content="${escapeAttr(ogImage)}" />`,
      jsonLdScripts,
      isDemo ? '<script>window.__BASKO_DEMO__ = true;</script>' : ''
    ].join('\n    ');

    return cachedHtmlTemplate
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeAttr(meta.title)}</title>`)
      .replace(
        /<meta\s+name="description"[\s\S]*?\/>/,
        `<meta name="description" content="${escapeAttr(meta.description)}" />`
      )
      .replace('<!--SEO_HEAD-->', seoHead);
  }

  // Strict 404 JSON guard for unknown /api/* endpoints (never fall through to SPA HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Alamat API tidak ditemukan.' });
  });

  app.get('/{*splat}', (req, res) => {
    const html = renderSeoHtml(req);
    if (html) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.type('text/html').send(html);
    } else {
      res.status(503).send('Application build not found. Run npm run build first.');
    }
  });
}
