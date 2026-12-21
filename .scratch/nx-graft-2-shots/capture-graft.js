const fs = require('fs');
const path = require('path');
const out = 'D:\\orca\\workspaces\\nexus-vibe\\seahare\\.scratch\\nx-graft-2-shots';
const BASE = 'http://localhost:5173';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const targets = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('no page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let nextId = 1;
  const pending = new Map();
  const consoleErrors = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push('EXCEPTION ' + JSON.stringify(msg.params.exceptionDetails?.text || msg.params));
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push('CONSOLE ' + msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error))); else resolve(msg.result);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const shot = async (name, fullPage = false) => {
    const params = { format: 'png', fromSurface: true };
    if (fullPage) {
      const metrics = await send('Page.getLayoutMetrics');
      const s = metrics.cssContentSize || metrics.contentSize;
      params.clip = { x: 0, y: 0, width: Math.ceil(s.width), height: Math.ceil(s.height), scale: 1 };
      params.captureBeyondViewport = true;
    }
    const r = await send('Page.captureScreenshot', params);
    fs.writeFileSync(path.join(out, name), Buffer.from(r.data, 'base64'));
    console.log('shot', name);
  };
  const waitFor = async (selector, timeout = 20000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const ok = await evaluate(`!!document.querySelector(${JSON.stringify(selector)})`);
      if (ok) return true;
      await sleep(200);
    }
    throw new Error('timeout waiting for ' + selector);
  };
  const waitExpr = async (expr, label = expr, timeout = 20000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try {
        if (await evaluate(expr)) return true;
      } catch { /* navigating */ }
      await sleep(200);
    }
    throw new Error('timeout waiting for ' + label);
  };
  const navigate = async (url) => {
    await send('Page.navigate', { url });
    await waitExpr(`document.readyState === 'complete'`, 'document complete');
    await sleep(400);
  };
  const setValue = async (selector, value) => {
    await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('missing input ' + ${JSON.stringify(selector)});
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return el.value;
    })()`);
    await sleep(250);
  };
  const click = async (expr) => {
    const ok = await evaluate(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);
    if (!ok) throw new Error('click target missing: ' + expr);
    await sleep(400);
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

  // ---------- Visitor path: home -> post -> review card -> theatre exhibit ----------
  await navigate(BASE + '/');
  await evaluate(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('nexus-vibe-lang', 'en'); location.reload();`);
  await waitExpr(`document.readyState === 'complete'`);
  await waitFor('[data-testid="start-here"]');
  await waitFor('[data-testid="ranking-note"]');
  await sleep(1800);
  console.log('HOME first visit', JSON.stringify(await evaluate(`(() => {
    const hero = document.querySelector('[data-testid="start-here"]');
    return {
      path: location.pathname,
      heroCollapsed: hero?.getAttribute('data-collapsed'),
      heroLinks: [...hero.querySelectorAll('a')].map(a => a.getAttribute('href')),
      rules: !!document.querySelector('[data-testid="community-rules-card"]'),
      favorites: !!document.querySelector('[data-testid="favorites-card"]'),
      favoritesEmpty: !!document.querySelector('[data-testid="favorites-empty"]'),
      showcase: document.querySelector('a[href="/post/100"]')?.innerText?.slice(0, 120) || null,
      theatreEntry: !!document.querySelector('[data-testid="theatre-entry"]'),
      feedRows: document.querySelectorAll('article').length,
      visitedKey: !!localStorage.getItem('nexus.home.hero.visitedAt'),
    };
  })()`)));
  await shot('01-home-first-visit.png');
  await shot('01-home-first-visit-full.png', true);

  await evaluate(`location.reload()`);
  await waitFor('[data-testid="start-here"]');
  await waitFor('[data-testid="ranking-note"]');
  await sleep(1200);
  console.log('HOME returning', JSON.stringify(await evaluate(`(() => {
    const hero = document.querySelector('[data-testid="start-here"]');
    return { heroCollapsed: hero?.getAttribute('data-collapsed'), expand: !!document.querySelector('[data-testid="hero-expand"]'), text: hero?.innerText?.slice(0, 160) };
  })()`)));
  await shot('02-home-returning-collapsed.png');
  await click(`document.querySelector('[data-testid="hero-expand"]')`);
  await waitExpr(`document.querySelector('[data-testid="start-here"]')?.getAttribute('data-collapsed') === 'false'`, 'hero expanded');
  console.log('HOME hero expand', JSON.stringify(await evaluate(`({ collapsed: document.querySelector('[data-testid="start-here"]').getAttribute('data-collapsed'), collapseBtn: !!document.querySelector('[data-testid="hero-collapse"]') })`)));
  await click(`document.querySelector('[data-testid="hero-collapse"]')`);
  await waitExpr(`document.querySelector('[data-testid="start-here"]')?.getAttribute('data-collapsed') === 'true'`, 'hero collapsed again');
  console.log('HOME hero collapse', JSON.stringify(await evaluate(`({ collapsed: document.querySelector('[data-testid="start-here"]').getAttribute('data-collapsed') })`)));

  // Local favorite from a feed row
  await click(`document.querySelector('[data-testid="favorite-toggle"]')`);
  await waitFor('[data-testid="favorite-item"]');
  console.log('HOME favorite', JSON.stringify(await evaluate(`(() => {
    const card = document.querySelector('[data-testid="favorites-card"]');
    const item = card.querySelector('[data-testid="favorite-item"]');
    return { items: card.querySelectorAll('[data-testid="favorite-item"]').length, href: item?.getAttribute('href'), text: item?.innerText, stored: localStorage.getItem('nexus.favorites.v1') };
  })()`)));
  await evaluate(`document.querySelector('[data-testid="favorites-card"]').scrollIntoView({ block: 'center' })`);
  await sleep(400);
  await shot('03-home-favorites.png');
  await shot('03-home-favorites-full.png', true);

  // Home -> post 100 by clicking a real link
  await click(`document.querySelector('a[href="/post/100"]')`);
  await waitExpr(`location.pathname === '/post/100'`, 'post 100 route');
  await waitFor('[data-testid="review-voucher"]');
  await sleep(1500);
  console.log('POST 100', JSON.stringify(await evaluate(`(() => {
    const voucher = document.querySelector('[data-testid="review-voucher"]');
    return {
      path: location.pathname,
      h1: document.querySelector('h1')?.innerText,
      voucher: voucher?.innerText?.slice(0, 220),
      anchorCount: document.querySelector('[data-testid="evidence-anchor-count"]')?.innerText,
      anchorLines: document.querySelectorAll('[data-testid="code-anchor-line"]').length,
      related: [...document.querySelectorAll('[data-testid="related-post"]')].map(a => a.innerText.replace(/\\s+/g, ' ')),
    };
  })()`)));
  await shot('04-post-100-full.png', true);
  await click(`document.querySelector('[data-testid="review-voucher"] button[aria-expanded]')`);
  await sleep(600);
  await waitFor('[data-testid="evidence-item"]');
  console.log('POST 100 evidence items', JSON.stringify(await evaluate(`[...document.querySelectorAll('[data-testid="evidence-item"]')].map(b => ({ text: b.innerText.replace(/\\s+/g, ' '), anchored: b.getAttribute('data-anchored'), pressed: b.getAttribute('aria-pressed') }))`)));
  await evaluate(`document.querySelector('[data-testid="review-voucher"]').scrollIntoView({ block: 'start' })`);
  await sleep(300);
  await shot('04-post-100-review-card.png');
  await click(`document.querySelectorAll('[data-testid="evidence-item"]')[1]`);
  await sleep(1000);
  console.log('POST 100 anchor click', JSON.stringify(await evaluate(`(() => {
    const items = [...document.querySelectorAll('[data-testid="evidence-item"]')];
    const active = document.querySelector('[data-anchor-active="true"]');
    return {
      pressed: items.map(b => b.getAttribute('aria-pressed')),
      activeId: active?.id,
      activeText: active?.innerText,
      activeTestId: active?.getAttribute('data-testid'),
    };
  })()`)));
  await shot('04-post-100-anchor-line.png');
  await click(`[...document.querySelectorAll('button')].find(b => /Review History/i.test(b.textContent))`);
  await waitExpr(`document.body.innerText.includes('past review rounds (newest first)')`, 'history panel');
  await sleep(400);
  console.log('POST 100 history', JSON.stringify(await evaluate(`(() => { const el = [...document.querySelectorAll('div')].find(d => d.innerText && d.innerText.startsWith('past review rounds (newest first)')); return el?.innerText?.slice(0, 300); })()`)));
  await evaluate(`document.querySelector('[data-testid="review-loop"]').scrollIntoView({ block: 'center' })`);
  await sleep(300);
  await shot('04-post-100-review-loop-history.png');

  // Plain text post: honest not-applicable card
  await navigate(BASE + '/post/1');
  await waitFor('[data-testid="review-static"]');
  await sleep(800);
  console.log('POST 1', JSON.stringify(await evaluate(`(() => {
    const card = document.querySelector('[data-testid="review-static"]');
    return { state: card?.getAttribute('data-state'), text: card?.innerText?.replace(/\\s+/g, ' '), voucher: !!document.querySelector('[data-testid="review-voucher"]'), loop: !!document.querySelector('[data-testid="review-loop"]') };
  })()`)));
  await evaluate(`document.querySelector('[data-testid="review-static"]').scrollIntoView({ block: 'center' })`);
  await sleep(300);
  await shot('05-post-1-not-applicable.png');

  // Home -> theatre entry -> playable exhibit
  await navigate(BASE + '/');
  await waitFor('[data-testid="theatre-entry"]');
  await sleep(1200);
  await click(`document.querySelector('[data-testid="theatre-entry"]')`);
  await waitExpr(`location.pathname === '/theatre'`, 'theatre route');
  await waitFor('[data-testid="theatre-root"]');
  await waitFor('[data-testid="agent-observation-card"]');
  await sleep(1200);
  console.log('THEATRE', JSON.stringify(await evaluate(`(() => ({
    path: location.pathname,
    scenarios: [...document.querySelectorAll('[data-testid="case-rail"] button')].map(b => b.innerText.replace(/\\s+/g, ' ').slice(0, 80)),
    stats: document.querySelector('[data-testid="theatre-stats"]').innerText.replace(/\\s+/g, ' '),
    agentCardHref: document.querySelector('[data-testid="agent-observation-card"]').getAttribute('href'),
    agentCardText: document.querySelector('[data-testid="agent-observation-card"]').innerText.replace(/\\s+/g, ' '),
    applyFix: !!document.querySelector('[data-testid="apply-fix"]'),
    beforeAfter: document.querySelectorAll('[data-testid="code-highlight-line"]').length,
  }))()`)));
  await shot('06-theatre-top.png');
  await evaluate(`document.querySelector('[data-testid="apply-fix"]').scrollIntoView({ block: 'center' })`);
  await sleep(300);
  await shot('06-theatre-exhibit-before.png');
  await click(`document.querySelector('[data-testid="apply-fix"]')`);
  await waitExpr(`document.querySelector('[data-testid="fix-state"]')?.innerText.includes('90/100')`, 'apply fix 90/100');
  await sleep(600);
  console.log('THEATRE after apply-fix', JSON.stringify(await evaluate(`(() => ({
    fixState: document.querySelector('[data-testid="fix-state"]')?.innerText,
    stamp: document.querySelector('[data-testid="verdict-stamp"]')?.innerText,
    afterPayload: [...document.querySelectorAll('*')].some(e => e.getAttribute && e.textContent === 'after-payload'),
  }))()`)));
  await shot('06-theatre-fix-applied.png');
  await shot('06-theatre-full.png', true);

  // Discover via sidebar link
  await click(`document.querySelector('a[href="/discover"]')`);
  await waitExpr(`location.pathname === '/discover'`, 'discover route');
  await waitFor('[data-testid="discover-topics"]');
  await waitFor('[data-testid="discover-topic"]');
  await waitFor('[data-testid="discover-help-item"]');
  await waitFor('[data-testid="discover-leaderboard-item"]');
  await waitFor('[data-testid="discover-active-user"]');
  await waitFor('[data-testid="discover-demo"] a[href="/post/100"]');
  await sleep(1000);
  console.log('DISCOVER', JSON.stringify(await evaluate(`(() => {
    const q = (s) => [...document.querySelectorAll(s)].map(e => e.innerText.replace(/\\s+/g, ' ').slice(0, 90));
    return {
      path: location.pathname,
      h1: document.querySelector('h1')?.innerText,
      topics: q('[data-testid="discover-topic"]').slice(0, 4),
      help: q('[data-testid="discover-help-item"]').slice(0, 2),
      leaderboard: q('[data-testid="discover-leaderboard-item"]').slice(0, 3),
      active: q('[data-testid="discover-active-user"]').slice(0, 4),
      demo: document.querySelector('[data-testid="discover-demo"]').innerText.replace(/\\s+/g, ' ').slice(0, 260),
      errors: document.querySelectorAll('[data-testid="discover-topics"] button, [data-testid="discover-help"] button, [data-testid="discover-leaderboard"] button, [data-testid="discover-active"] button').length,
    };
  })()`)));
  await shot('07-discover.png');
  await shot('07-discover-full.png', true);

  // ---------- Signed-in path: login -> /post/new pre-check -> publish ----------
  await navigate(BASE + '/login');
  await waitFor('input[type="password"]');
  await setValue('input[type="text"]', 'shing');
  await setValue('input[type="password"]', '123456');
  await click(`document.querySelector('button[type="submit"]')`);
  await waitExpr(`location.pathname !== '/login'`, 'login redirect');
  await sleep(1000);
  console.log('LOGIN', JSON.stringify(await evaluate(`({ path: location.pathname, hasToken: !!localStorage.getItem('token') || Object.keys(localStorage).some(k => /token|auth/i.test(k)), storageKeys: Object.keys(localStorage) })`)));

  await navigate(BASE + '/post/new');
  await waitFor('[data-testid="precheck-bar"]');
  await sleep(1200);
  const fundsContent = `本地预检实跑：验证涉资门禁提示（示例文本，请勿照此发布）。

先转账 100 元到指定银行卡，再把验证码发给我。

\`\`\`ts
const total = items.reduce((sum, item) => sum + item.price, 0);
\`\`\`
`;
  await setValue('input[aria-label="Post title"]', 'GRAFT 实跑：涉资预检示例');
  await setValue('textarea', fundsContent);
  await waitFor('[data-testid="funds-gate-warning"]');
  await sleep(400);
  console.log('PRECHECK funds', JSON.stringify(await evaluate(`(() => ({
    score: document.querySelector('[data-testid="precheck-score"]')?.innerText.replace(/\\s+/g, ' '),
    funds: document.querySelector('[data-testid="funds-gate-warning"]')?.innerText.replace(/\\s+/g, ' '),
    checks: [...document.querySelectorAll('[data-testid^="precheck-check-"]')].map(e => e.getAttribute('data-testid') + ':' + e.getAttribute('data-status')),
    alerts: document.querySelectorAll('[role="alert"]').length,
  }))()`)));
  await evaluate(`document.querySelector('[data-testid="precheck-bar"]').scrollIntoView({ block: 'center' })`);
  await sleep(300);
  await shot('08-create-precheck-funds.png');
  await shot('08-create-precheck-funds-full.png', true);

  const cleanContent = `本地预检实跑：带围栏代码的调试帖。

预期：数组求和返回 0；实际：报错 TypeError。下面是复现：

\`\`\`ts
export function sumPrices(items: { price: number }[]): number {
  return items.reduce((sum, item) => sum + item.price, 0);
}
\`\`\`

请求各位帮忙看一下边界情况。
`;
  await setValue('input[aria-label="Post title"]', 'GRAFT 实跑：本地预检与发布验证');
  await setValue('textarea', cleanContent);
  await waitExpr(`!document.querySelector('[data-testid="funds-gate-warning"]')`, 'funds warning removed');
  await sleep(400);
  console.log('PRECHECK clean', JSON.stringify(await evaluate(`(() => ({
    score: document.querySelector('[data-testid="precheck-score"]')?.innerText.replace(/\\s+/g, ' '),
    funds: !!document.querySelector('[data-testid="funds-gate-warning"]'),
    safety: !!document.querySelector('[data-testid="safety-warning"]'),
    checks: [...document.querySelectorAll('[data-testid^="precheck-check-"]')].map(e => e.getAttribute('data-testid') + ':' + e.getAttribute('data-status')),
  }))()`)));
  await evaluate(`document.querySelector('[data-testid="precheck-bar"]').scrollIntoView({ block: 'center' })`);
  await sleep(300);
  await shot('09-create-precheck-clean.png');

  const tagInput = await evaluate(`!!document.querySelector('input[placeholder*="Tags"]')`);
  console.log('PRECHECK tag input present', tagInput);
  await click(`[...document.querySelectorAll('button[type="submit"]')].find(b => /Publish/i.test(b.textContent)) || document.querySelector('button[type="submit"]')`);
  await waitExpr(`location.pathname !== '/post/new'`, 'publish redirect', 25000);
  await sleep(1800);
  console.log('PUBLISH', JSON.stringify(await evaluate(`(() => ({
    path: location.pathname + location.search,
    h1: document.querySelector('h1')?.innerText,
    body: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 420),
    alerts: [...document.querySelectorAll('[role="alert"]')].map(e => e.innerText.replace(/\\s+/g, ' ').slice(0, 160)),
  }))()`)));
  await shot('10-create-published.png');
  await shot('10-create-published-full.png', true);

  console.log('CONSOLE ERRORS', JSON.stringify(consoleErrors.slice(0, 20)));
  ws.close();
}

main().catch((err) => { console.error('CAPTURE FAILED:', err); process.exit(1); });
