// Records the hero demo video frame by frame from the real site (served by `wrangler pages dev` on :8788).
// Output: frames/f0000.jpg... at 30 fps (1280x720) and events.json for syncing sound effects.
const { chromium } = require('playwright');
const fs = require('fs');
const V = __dirname, U = 'http://localhost:8788', FPS = 30, DT = 1000 / FPS;
const MODEL = fs.readFileSync(V + '/model_url.txt', 'utf8').trim();
const START = +(process.env.START || 1);
let prog = { scenes: {} }; try { prog = JSON.parse(fs.readFileSync(V + '/progress.json', 'utf8')); } catch (e) {}
let events = [], n = 0;
if (START > 1) {
  const s0 = prog.scenes[START]; if (!s0) throw new Error('no saved progress for scene ' + START);
  n = s0.f; events = prog.events.filter(e => e.f < n);
  fs.readdirSync(V + '/frames').forEach(f => { if (+f.slice(1, 5) >= n) fs.unlinkSync(V + '/frames/' + f); });
}
const mark = k => { prog.scenes[k] = { f: n }; prog.events = events; fs.writeFileSync(V + '/progress.json', JSON.stringify(prog)); };
const log = (type, extra) => events.push(Object.assign({ t: +(n / FPS).toFixed(3), f: n, type }, extra || {}));

const INIT = () => {
  let T = 0; window.__q = [];
  window.requestAnimationFrame = cb => { window.__q.push(cb); return window.__q.length; };
  performance.now = () => T;
  window.__step = ms => { T += ms; const q = window.__q; window.__q = []; q.forEach(cb => { try { cb(T); } catch (e) { console.error(e); } }); };
  try { localStorage.clear(); } catch (e) {}
  window.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style');
    st.textContent = `
      @font-face{font-family:"Bricolage Grotesque";font-weight:800;src:url(/assets/fonts/bricolage-grotesque-latin-800-normal.woff2) format("woff2")}
      @font-face{font-family:"Figtree";font-weight:600;src:url(/assets/fonts/figtree-latin-600-normal.woff2) format("woff2")}
      @font-face{font-family:"Figtree";font-weight:400;src:url(/assets/fonts/figtree-latin-400-normal.woff2) format("woff2")}
      #__cap{position:fixed;left:20px;bottom:20px;z-index:2147483600;display:flex;gap:12px;align-items:center;background:rgba(255,255,255,.96);color:#1F2B45;
        border-radius:14px;padding:12px 18px 12px 12px;box-shadow:0 3px 0 rgba(31,43,69,.16),0 14px 30px -12px rgba(31,43,69,.45);transition:opacity .25s,transform .25s;max-width:78vw}
      #__cap .n{flex:none;width:40px;height:40px;border-radius:10px;background:#C4502B;color:#fff;display:grid;place-items:center;font:800 22px/1 "Bricolage Grotesque",sans-serif;position:relative}
      #__cap .n::before,#__cap .n::after{content:"";position:absolute;top:-5px;width:10px;height:5px;border-radius:2px 2px 0 0;background:#C4502B}
      #__cap .n::before{left:7px}#__cap .n::after{right:7px}
      #__cap b{display:block;font:800 21px/1.1 "Bricolage Grotesque",sans-serif;letter-spacing:-.01em}
      #__cap small{display:block;font:400 13.5px/1.35 Figtree,sans-serif;color:#5F6877;margin-top:3px}
      #__cur{position:fixed;left:0;top:0;width:24px;height:24px;z-index:2147483647;pointer-events:none}
      #__rip{position:fixed;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:3px solid #C4502B;z-index:2147483646;pointer-events:none;opacity:0}
      html{scroll-behavior:auto!important}
      .site-header{position:static!important}
      #clock,#hint,#nav,#title,#pad{display:none!important}`;
    document.head.appendChild(st);
    const cap = document.createElement('div'); cap.id = '__cap'; cap.style.opacity = 0; document.body.appendChild(cap);
    const cur = document.createElement('div'); cur.id = '__cur';
    cur.innerHTML = '<svg viewBox="0 0 22 22" width="24" height="24"><path d="M2 1 L2 18 L7 13.5 L10.5 21 L13.5 19.6 L10 12.3 L17 12.3 Z" fill="#fff" stroke="#1F2B45" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(cur);
    const rip = document.createElement('div'); rip.id = '__rip'; document.body.appendChild(rip);
  });
};

(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 4 / 3 });
  await ctx.addInitScript(INIT);
  await ctx.route('**/googletagmanager.com/**', r => r.fulfill({ status: 200, body: '' }));
  await ctx.route('**/formsubmit.co/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' }));
  let p, cx = 480, cy = 270, rip = -1;

  const frame = async () => {
    await p.evaluate(({ ms, cx, cy, r }) => {
      window.__step(ms);
      const c = document.getElementById('__cur'); if (c) c.style.transform = `translate(${cx - 2}px,${cy - 1}px)`;
      const rp = document.getElementById('__rip');
      if (rp) { if (r >= 0) { rp.style.left = cx + 'px'; rp.style.top = cy + 'px'; rp.style.opacity = String(Math.max(0, 1 - r / 10)); rp.style.transform = `scale(${0.4 + r / 8})`; } else rp.style.opacity = 0; }
    }, { ms: DT, cx, cy, r: rip });
    if (rip >= 0) rip = rip > 10 ? -1 : rip + 1;
    await p.screenshot({ path: `${V}/frames/f${String(n++).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 90, timeout: 180000 });
  };
  const frames = async (k, fn) => { for (let i = 0; i < k; i++) { if (fn) await fn(i); await frame(); } };
  const caption = (num, t, sub, pos) => p.evaluate(({ num, t, sub, pos }) => {
    const c = document.getElementById('__cap'); if (!t) { c.style.opacity = 0; return; }
    if (pos === 'tr') { c.style.left = 'auto'; c.style.right = '20px'; c.style.bottom = 'auto'; c.style.top = '20px'; }
    c.innerHTML = (num ? '<span class="n">' + num + '</span>' : '') + '<span><b>' + t + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>'; c.style.opacity = 1;
  }, { num, t, sub, pos });
  const ease = f => f < .5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2;
  const moveTo = async (x, y, k = 10) => { const x0 = cx, y0 = cy; await frames(k, async i => { const e = ease((i + 1) / k); cx = x0 + (x - x0) * e; cy = y0 + (y - y0) * e; await p.mouse.move(cx, cy); }); };
  const box = async sel => { await p.locator(sel).first().waitFor({ state: 'visible', timeout: 20000 }); await p.locator(sel).first().scrollIntoViewIfNeeded(); const bb = await p.locator(sel).first().boundingBox(); return { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2, bb }; };
  const clickEl = async (sel, k = 10, name = 'click') => { const c = await box(sel); await moveTo(c.x, c.y, k); log(name); await p.mouse.click(cx, cy); rip = 0; };
  const drag = async (dx, dy, k, button = 'left') => { await p.mouse.down({ button }); const x0 = cx, y0 = cy; await frames(k, async i => { const e = ease((i + 1) / k); cx = x0 + dx * e; cy = y0 + dy * e; await p.mouse.move(cx, cy); }); await p.mouse.up({ button }); };
  const typeInto = async (sel, text, per = 1) => { await p.focus(sel); for (const ch of text) { await p.keyboard.type(ch); log('key'); await frames(per); } };
  const settle = async k => { for (let i = 0; i < k; i++) await p.evaluate(ms => window.__step(ms), DT); };
  const scrollToEl = async sel => p.evaluate(s => { const e = document.querySelector(s); window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 12); }, sel);

  // ---------------------------------------------------------------- 1 Upload
  if (START <= 1) { mark(1);
  p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR1', e.message));
  await p.goto(U + '/'); await p.waitForTimeout(800);
  await scrollToEl('#upload .upload-grid'); await settle(5); await p.waitForTimeout(300);
  log('scene', { scene: 1 });
  await caption(1, 'Upload your plans and photos', 'Floor plans, CAD files or a few photos', 'tr');
  cx = 700; cy = 470; await frames(6);
  const dz = await box('#dropzone');
  await moveTo(dz.x, dz.y - 30, 14);
  await p.setInputFiles('#file-input', [V + '/floor-plan.pdf', V + '/front-of-house.jpg', V + '/backyard.jpg']); log('drop'); rip = 0;
  await frames(16);
  await clickEl('#upload-continue', 10); await frames(8);
  await typeInto('#pj-name', 'Alex Chen', 1);
  await typeInto('#pj-email', 'alex@example.com', 1);
  await p.check('#pj-consent'); log('click'); await frames(4);
  await clickEl('#pj-submit', 10, 'click');
  for (let i = 0; i < 40; i++) { await frame(); if (await p.isVisible('[data-step=done]')) break; }
  await p.evaluate(() => { const i = document.getElementById('pj-link'); i.value = 'https://brickifymyhome.com/project/?id=' + i.value.split('id=')[1]; });
  log('success'); await frames(28);
  await p.close();

  }

  // ---------------------------------------------------------------- 2 We design it (plan view of the realistic model)
  if (START <= 2) { mark(2);
  p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR2', e.message));
  await p.goto(U + '/demo/'); await p.waitForTimeout(500);
  for (let i = 0; i < 200 && await p.$('#loading'); i++) { await p.evaluate(ms => window.__step(ms), DT); await p.waitForTimeout(150); }
  await p.evaluate(() => { document.getElementById('views').style.display = 'none'; });
  await p.evaluate(() => { document.getElementById('roofBtn').click(); document.getElementById('v-plan').click(); }); await settle(60);
  await p.evaluate(() => document.getElementById('v-aerial').click()); // fly from plan to aerial during the scene
  log('scene', { scene: 2 }); log('whoosh');
  await caption(2, 'We design your model', 'Our designers turn your plans into bricks, usually within 3 business days');
  cx = -40; cy = -40;
  await frames(96);
  await p.close();

  }

  // ---------------------------------------------------------------- 3 Your home → in bricks (wipe)
  if (START <= 3) { mark(3);
  p = await ctx.newPage();
  await p.goto(U + '/_vid/wipe.html'); await p.waitForTimeout(600);
  log('scene', { scene: 3 }); log('whoosh');
  await caption(3, 'See your home in bricks', 'The same house, rebuilt brick by brick');
  cx = -40; cy = -40;
  await frames(12);
  log('reveal');
  await frames(66, async i => { const e = ease((i + 1) / 66); await p.evaluate(v => window.setPos(v), 100 - 100 * e); });
  await frames(18);
  await p.close();

  }

  // ---------------------------------------------------------------- 4 Explore in 3D, step by step (brick-only project viewer)
  if (START <= 4) { mark(4);
  p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR4', e.message));
  await p.goto(U + MODEL); await p.waitForTimeout(500);
  for (let i = 0; i < 300 && !(await p.evaluate(() => document.getElementById('legoBtn').textContent.includes('Exit'))); i++) { await p.evaluate(ms => window.__step(ms), DT); await p.waitForTimeout(150); }
  await p.evaluate(() => { document.getElementById('legoPanel').style.display = 'none'; document.getElementById('views').style.display = 'none'; });
  await p.evaluate(() => { const r = document.getElementById('st-range'); r.value = 0; r.dispatchEvent(new Event('input')); });
  await settle(10);
  log('scene', { scene: 4 }); log('whoosh');
  await caption(4, 'Explore it in 3D, step by step', 'Every layer of the build, before a single brick ships', 'tr');
  await p.mouse.move(470, 260); for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, -120); await settle(3); } await settle(20);
  const max = await p.evaluate(() => +document.getElementById('st-range').max);
  const sb = (await p.locator('#st-range').boundingBox());
  cx = 620; cy = 250; await frames(4);
  await moveTo(sb.x + 4, sb.y + sb.height / 2, 10); rip = 0; log('click');
  let last = 0;
  await frames(66, async i => {
    const v = Math.round((i + 1) / 66 * max); cx = sb.x + 4 + (sb.width - 8) * (i + 1) / 66;
    if (v !== last) { last = v; log('tick'); }
    await p.evaluate(v => { const r = document.getElementById('st-range'); if (+r.value !== v) { r.value = v; r.dispatchEvent(new Event('input')); } }, v);
  });
  await moveTo(560, 240, 8); log('click');
  await drag(-150, 10, 40);
  await frames(6);
  await p.close();

  }

  // ---------------------------------------------------------------- 5 Order the bricks (shop, cart, checkout)
  if (START <= 5) { mark(5);
  p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR5', e.message));
  await p.goto(U + '/shop/'); await p.waitForTimeout(900);
  await p.evaluate(() => { const e = document.querySelector('.kit-choice'); window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 70); }); await settle(4); await p.waitForTimeout(200);
  log('scene', { scene: 5 }); log('whoosh');
  await caption(5, 'Order every brick', 'A complete kit with instructions, delivered to your door');
  cx = 300; cy = 420; await frames(6);
  await clickEl('#add-to-cart', 14, 'cart'); await frames(26);
  await clickEl('#checkout-btn', 12); await frames(8);
  await typeInto('#co-name', 'Alex Chen', 1);
  await frames(16);
  await p.close();

  }

  // ---------------------------------------------------------------- 6 End card
  if (START <= 6) { mark(6);
  p = await ctx.newPage();
  await p.goto(U + '/_vid/end.html'); await p.waitForTimeout(600);
  cx = -40; cy = -40;
  log('scene', { scene: 6 }); log('end');
  await frames(90, async i => { await p.evaluate(k => window.setK(k), Math.min(1, ease(Math.min(1, (i + 1) / 18)))); });
  await p.close();

  }

  fs.writeFileSync(V + '/events.json', JSON.stringify({ fps: FPS, frames: n, events }, null, 1));
  console.log('frames', n, 'seconds', (n / FPS).toFixed(1));
  await b.close();
})();
