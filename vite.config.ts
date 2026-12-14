import { resolve } from 'node:path';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { adSlot, SITE_FOOTER, SITE_HEADER, SITE_PAGES } from './src/site/layout.ts';

/** 各ページの HTML（マルチページ構成。静的 HTML なので検索エンジンにそのまま読まれる） */
const PAGE_INPUTS: Record<string, string> = {
  top: 'index.html',
  editor: 'editor/index.html',
  guide: 'guide/index.html',
  templates: 'templates/index.html',
  tatami: 'articles/tatami-tsubo/index.html',
  furniture: 'articles/furniture-layout/index.html',
  privacy: 'privacy/index.html',
  terms: 'terms/index.html',
  tokushoho: 'tokushoho/index.html',
  contact: 'contact/index.html',
};

/**
 * サイト共通処理:
 * - <!--site:header--> <!--site:footer--> <!--site:ad:名前--> を共通 HTML に置き換え
 * - VITE_SITE_URL があれば canonical / og:url / og:image と sitemap.xml を出力
 * - robots.txt を出力
 */
/** AdSense のクライアント ID（ca-pub-数字）。形式が違えば使わない */
export function adsenseClient(raw: string | undefined): string | null {
  const v = raw?.trim() ?? '';
  return /^ca-pub-\d{10,20}$/.test(v) ? v : null;
}

function sitePlugin(siteUrl: string | undefined, noindex: boolean, adsense: string | null): Plugin {
  const base = siteUrl?.replace(/\/+$/, '');
  return {
    name: 'web-madori-site',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        let out = html
          .replace('<!--site:header-->', SITE_HEADER)
          .replace('<!--site:footer-->', SITE_FOOTER)
          .replace(/<!--site:ad:([\w-]+)-->/g, (_, name: string) => adSlot(name));
        if (adsense) {
          // AdSense のサイト確認用
          out = out.replace('</head>', `  <meta name="google-adsense-account" content="${adsense}" />\n  </head>`);
        }
        if (noindex) {
          // 試験公開: 検索エンジンに載せない
          out = out.replace('</head>', '  <meta name="robots" content="noindex, nofollow" />\n  </head>');
        }
        if (base) {
          const path = ctx.path.replace(/index\.html$/, '');
          out = out.replace(
            '</head>',
            `  <link rel="canonical" href="${base}${path}" />\n` +
              `    <meta property="og:url" content="${base}${path}" />\n` +
              `    <meta property="og:image" content="${base}/og.png" />\n  </head>`,
          );
        }
        return out;
      },
    },
    generateBundle() {
      const robots = noindex
        ? 'User-agent: *\nDisallow: /'
        : ['User-agent: *', 'Allow: /', base ? `Sitemap: ${base}/sitemap.xml` : ''].filter(Boolean).join('\n');
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots + '\n' });
      if (adsense) {
        // 広告の販売者の確認用（AdSense で必須）
        this.emitFile({ type: 'asset', fileName: 'ads.txt', source: `google.com, ${adsense.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n` });
      }
      if (base) {
        const urls = SITE_PAGES.map((p) => `  <url><loc>${base}${p}</loc></url>`).join('\n');
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
        });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [react(), sitePlugin(env.VITE_SITE_URL, env.VITE_NOINDEX === '1', adsenseClient(env.VITE_ADSENSE_CLIENT))],
    build: {
      rollupOptions: {
        input: Object.fromEntries(Object.entries(PAGE_INPUTS).map(([k, v]) => [k, resolve(process.cwd(), v)])),
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  };
});
