#!/usr/bin/env node
/**
 * Capture the README product-tour screenshots from the frontend in this tree.
 *
 * The README embeds six photographed pages, each as a light/dark pair under
 * docs/assets/readme/:
 *
 *   home      (production seed)  /                 -> home-{dark,light}.png
 *   review    (production seed)  /post/<id>        -> review-{dark,light}.png
 *   showcase  (production seed)  /post/900000000000000001
 *                                                  -> showcase-{dark,light}.png
 *   theatre   (local H2 dev)     /theatre          -> theatre-{dark,light}.png
 *   profile   (local H2 dev)     /user/<admin id>  -> profile-{dark,light}.png
 *   creations (local H2 dev)     /creations        -> creations-{dark,light}.png
 *
 * Why two backends: the home/review/showcase captures use the production seed (the
 * demo posts and the recorded showcase review); the theatre/profile/creations
 * captures use the local H2 development stack, where the degradation banner is a
 * genuine capability state (no Elasticsearch, no LLM) and the visitor can be the
 * seeded admin. That split is what the README's note below the tour describes, so
 * keep them in sync if you change it.
 *
 * Prerequisites
 * -------------
 * 1. A production/demo stack answering on http://localhost:8080 with the demo seed
 *    (the same instance the ngrok tunnel serves). `docker compose up -d`.
 * 2. A local H2 development backend answering on http://localhost:8081. From the
 *    repository root: `mvn spring-boot:run`. It seeds admin / 123456.
 * 3. Frontend dependencies installed: `cd frontend && npm install` (the script
 *    resolves Vite and the React plugin from frontend/node_modules).
 * 4. Playwright available. It is deliberately NOT a repository dependency, so
 *    install it outside the tree and point the script at it:
 *
 *        mkdir /tmp/pw && cd /tmp/pw && npm init -y
 *        PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm i playwright
 *        PLAYWRIGHT_PATH=/tmp/pw/node_modules/playwright \
 *          node scripts/capture-readme-shots.mjs
 *
 *    Either a `playwright/index.mjs` file or its package directory works. The
 *    script drives an installed Chrome (`channel: 'chrome'`); no bundled browser
 *    download is required. Omit PLAYWRIGHT_PATH only if `playwright` resolves
 *    from the repository root.
 *
 * Optional environment
 * --------------------
 *   SHOTS_PROD_API   production API base           (default http://localhost:8080)
 *   SHOTS_DEV_API    development API base          (default http://localhost:8081)
 *   SHOTS_OUT        output directory              (default docs/assets/readme)
 *   SHOTS_USER       dev login username            (default admin)
 *   SHOTS_PASS       dev login password            (default 123456)
 *   SHOTS_PROD       "0" to skip the production pass
 *   SHOTS_DEV        "0" to skip the development pass
 *   SHOTS_ONLY       comma-separated shot names, e.g. SHOTS_ONLY=home,theatre
 *
 * Viewport is 1440x900, device scale factor 1, written as PNG. Each page is
 * captured in dark and light; the theme is seeded into the persisted Zustand
 * store before the app boots, so no click-through is needed.
 */

import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(REPO, 'frontend');
const OUT_DIR = path.resolve(REPO, process.env.SHOTS_OUT || 'docs/assets/readme');

const PROD_API = process.env.SHOTS_PROD_API || 'http://localhost:8080';
const DEV_API = process.env.SHOTS_DEV_API || 'http://localhost:8081';
const RUN_PROD = process.env.SHOTS_PROD !== '0';
const RUN_DEV = process.env.SHOTS_DEV !== '0';
const DEV_USER = process.env.SHOTS_USER || 'admin';
const DEV_PASS = process.env.SHOTS_PASS || '123456';
const ONLY = (process.env.SHOTS_ONLY || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const VIEWPORT = { width: 1440, height: 900 };
const SHOWCASE_POST_ID = '900000000000000001';
const SETTLE_MS = 2200;
const NAV_TIMEOUT = 90_000;

const want = (name) => ONLY.length === 0 || ONLY.includes(name);

function log(...args) {
  console.log('[shots]', ...args);
}

async function loadPlaywright() {
  const explicit = process.env.PLAYWRIGHT_PATH;
  if (explicit) {
    const abs = path.resolve(explicit);
    const entry = abs.endsWith('.mjs') || abs.endsWith('.js')
      ? abs
      : path.join(abs, 'index.mjs');
    return import(pathToFileURL(entry).href);
  }
  try {
    return await import('playwright');
  } catch {
    throw new Error(
      'Playwright not found. Install it outside the repository and set PLAYWRIGHT_PATH ' +
        'to the package directory (see the header of this script).'
    );
  }
}

async function loadVite() {
  const require = createRequire(pathToFileURL(path.join(FRONTEND, 'package.json')));
  const vite = await import(pathToFileURL(require.resolve('vite')).href);
  const reactMod = await import(pathToFileURL(require.resolve('@vitejs/plugin-react')).href);
  return { vite, react: reactMod.default };
}

async function buildFrontend(vite, react) {
  // Tailwind resolves tailwind.config.js relative to the process working
  // directory, not Vite's root. Run from frontend/ so `@apply bg-vibe-*` and the
  // custom palette resolve exactly as they do under `npm run build`.
  process.chdir(FRONTEND);
  await vite.build({
    root: FRONTEND,
    configFile: false,
    plugins: [react()],
    logLevel: 'warn',
  });
}

async function startPreview(vite, port, apiTarget) {
  // Serve the production build, not the dev server: `npm run dev` mounts the
  // TanStack Query devtools button, which is not part of the product.
  const server = await vite.preview({
    root: FRONTEND,
    configFile: false,
    preview: {
      port,
      strictPort: true,
      proxy: { '/api': { target: apiTarget, changeOrigin: true } },
    },
  });
  return {
    url: `http://localhost:${port}`,
    close: () => server.close(),
  };
}

async function assertReachable(base, label) {
  const res = await fetch(`${base}/api/v1/posts?page=1&size=1`, {
    signal: AbortSignal.timeout(8000),
  }).catch((err) => {
    throw new Error(
      `${label} API is not reachable at ${base}: ${err.message}. ` +
        'Start the stack before capturing (see the script header).'
    );
  });
  if (!res.ok) throw new Error(`${label} API at ${base} answered HTTP ${res.status}.`);
}

async function discoverReviewPost(api) {
  const res = await fetch(`${api}/api/v1/posts?page=1&size=50`, {
    signal: AbortSignal.timeout(10000),
  });
  const body = await res.json();
  const list = body?.data?.list ?? [];
  const reviewed = list.find((p) => p.aiReviewScore != null && Number(p.aiReviewScore) > 0);
  if (!reviewed) {
    throw new Error(
      'No reviewed post found in the first 50 production posts; the review capture has ' +
        'nothing honest to point at. Publish a code post through the pipeline first.'
    );
  }
  return { id: reviewed.id, title: reviewed.title };
}

async function loginDev(api) {
  const res = await fetch(`${api}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: DEV_USER, password: DEV_PASS }),
    signal: AbortSignal.timeout(10000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.data?.token) {
    throw new Error(
      `Dev login failed for ${DEV_USER} at ${api} (HTTP ${res.status}). ` +
        'The H2 dev stack seeds admin / 123456; override with SHOTS_USER / SHOTS_PASS.'
    );
  }
  const d = body.data;
  return {
    token: d.token,
    refreshToken: d.refreshToken ?? null,
    user: {
      id: d.userId,
      username: d.username,
      nickname: d.nickname,
      role: d.role,
      avatar: d.avatar,
      avatarUrl: d.avatar,
    },
  };
}

/** localStorage seeds read by the persisted Zustand stores. */
function initScript({ dark, auth }) {
  localStorage.setItem('nexus-vibe-lang', 'en');
  localStorage.setItem(
    'nexus-vibe-theme',
    JSON.stringify({ state: { dark }, version: 0 })
  );
  if (auth) {
    localStorage.setItem(
      'nexus-vibe-auth',
      JSON.stringify({ state: { ...auth, isAuthenticated: true }, version: 0 })
    );
  }
}

const SHOTS = {
  home: {
    pass: 'prod',
    path: () => '/',
    waitFor: { role: 'heading', name: 'Share code. Get a review you can check.' },
  },
  review: {
    pass: 'prod',
    path: ({ review }) => `/post/${review.id}`,
    waitFor: { text: 'AI Review' },
  },
  showcase: {
    pass: 'prod',
    path: () => `/post/${SHOWCASE_POST_ID}`,
    waitFor: { text: 'The review below is a recording' },
    scrollToText: { text: 'The review below is a recording', offset: 250 },
  },
  theatre: {
    pass: 'dev',
    path: () => '/theatre',
    waitFor: { text: 'Apply the fix yourself' },
  },
  profile: {
    pass: 'dev',
    path: ({ auth }) => `/user/${auth.user.id}`,
    waitFor: { text: 'AI Score Curve' },
  },
  creations: {
    pass: 'dev',
    path: () => '/creations',
    waitFor: { role: 'heading', name: 'My Creations' },
  },
};

async function dismissCapabilityBanner(page) {
  // Both stacks can report an optional capability as limited at capture time (the
  // production model was unreachable; the H2 dev stack has no Elasticsearch or
  // model at all). The notice is dismissible per session; dismiss it so the tour
  // photographs the shell rather than a transient warning. The banner itself is
  // a real state, covered by its own tests and ADR-0007.
  const button = page.locator('button[aria-label="Dismiss status notice"]').first();
  if ((await button.count()) > 0) {
    await button.click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(250);
  }
}

async function scrollToText(page, { text, offset }) {
  const found = await page.evaluate(
    ({ text, offset }) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (node.textContent && node.textContent.includes(text)) {
          const el = node.parentElement;
          if (el) {
            window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - offset);
            return true;
          }
        }
      }
      return false;
    },
    { text, offset }
  );
  if (!found) throw new Error(`Could not find text to scroll to: ${text}`);
  await page.waitForTimeout(400);
}

async function captureShot(page, base, name, shot, ctx) {
  const url = base + shot.path(ctx);
  await page.goto(url, { waitUntil: 'load', timeout: NAV_TIMEOUT });

  if (shot.waitFor.text) {
    await page
      .getByText(shot.waitFor.text, { exact: false })
      .first()
      .waitFor({ state: 'visible', timeout: NAV_TIMEOUT });
  } else if (shot.waitFor.role) {
    await page
      .getByRole(shot.waitFor.role, { name: shot.waitFor.name })
      .first()
      .waitFor({ state: 'visible', timeout: NAV_TIMEOUT });
  }

  // Let the client-side data settle: capability probe, recent-review ticker,
  // score curve and the review replay all arrive after first paint.
  await page.waitForTimeout(SETTLE_MS);

  await dismissCapabilityBanner(page);

  if (shot.scrollToText) await scrollToText(page, shot.scrollToText);
  else await page.evaluate(() => window.scrollTo(0, 0));

  await page.waitForTimeout(300);
}

async function runPass({ browser, vite, label, api, port, auth, review, shotNames }) {
  await assertReachable(api, label);
  log(`${label}: ${api} reachable`);
  const site = await startPreview(vite, port, api);
  log(`${label}: frontend ${site.url}`);
  try {
    for (const dark of [true, false]) {
      const theme = dark ? 'dark' : 'light';
      const context = await browser.newContext({
        viewport: VIEWPORT,
        deviceScaleFactor: 1,
        locale: 'en-US',
        colorScheme: theme,
      });
      await context.addInitScript(initScript, { dark, auth });
      const page = await context.newPage();
      page.setDefaultTimeout(NAV_TIMEOUT);

      for (const name of shotNames) {
        const shot = SHOTS[name];
        await captureShot(page, site.url, name, shot, { auth, review });
        const file = path.join(OUT_DIR, `${name}-${theme}.png`);
        await page.screenshot({ path: file });
        log(`${label}: wrote ${path.relative(REPO, file)}`);
      }
      await context.close();
    }
  } finally {
    await site.close();
  }
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const { chromium } = await loadPlaywright();
  const { vite, react } = await loadVite();

  const prodNames = ['home', 'review', 'showcase'].filter(want);
  const devNames = ['theatre', 'profile', 'creations'].filter(want);
  const needProd = RUN_PROD && prodNames.length > 0;
  const needDev = RUN_DEV && devNames.length > 0;
  if (needProd || needDev) {
    log(`building frontend from ${path.relative(REPO, FRONTEND)}`);
    await buildFrontend(vite, react);
  }

  const review = needProd ? await discoverReviewPost(PROD_API) : null;
  const devAuth = needDev ? await loginDev(DEV_API) : null;
  if (devAuth) log(`dev login: ${devAuth.user.username} (${devAuth.user.id})`);

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    if (needProd) {
      log(`review post: ${review.id} — ${review.title}`);
      await runPass({
        browser,
        vite,
        label: 'prod',
        api: PROD_API,
        port: 5199,
        auth: null,
        review,
        shotNames: prodNames,
      });
    }
    if (needDev) {
      await runPass({
        browser,
        vite,
        label: 'dev',
        api: DEV_API,
        port: 5200,
        auth: devAuth,
        shotNames: devNames,
      });
    }
  } finally {
    await browser.close();
  }
  log('done');
}

main().catch((err) => {
  console.error('[shots] failed:', err);
  process.exit(1);
});
