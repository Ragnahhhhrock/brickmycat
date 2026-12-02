/* Customer project page: /project/?id=<id>&k=<private key> */
(function () {
  'use strict';
  var qs = new URLSearchParams(location.search), ID = qs.get('id'), K = qs.get('k');
  var DEBUG = /[?&]debug=analytics\b/.test(location.search);
  var AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
  var WHOLE = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
  var DATE = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Perth' });
  var SID = (function () { try { var v = sessionStorage.getItem('bk-sid'); if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('bk-sid', v); } return v; } catch (e) { return 'nosession'; } })();
  var P = null, attemptId = null;
  function $(id) { return document.getElementById(id); }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 3200); }
  function modelUrl(tier) { return '/model/?id=' + encodeURIComponent(ID) + '&k=' + encodeURIComponent(K) + (tier && tier !== 'advanced' ? '&tier=' + tier : ''); }
  function tierOffer(id) { return (P.tiers || []).filter(function (t) { return t.id === id; })[0]; }
  var unlockViewedTiers = {};
  function price(n) { return (n % 1 ? AUD : WHOLE).format(n); }   // whole dollars unless there are cents
  // ---------------------------------------------------------------- the three builds (Basic / Intermediate / Advanced)
  function renderBuilds(d, hasModel) {
    var tiers = (P.tiers || []).filter(function (t) { return t.pieces; });
    $('builds').hidden = !(hasModel && tiers.length);
    var grid = $('tier-grid'); grid.innerHTML = '';
    var reserved = !!P.reserved_at, credit = P.kit_credit || 0;
    tiers.forEach(function (t) {
      var card = el('article', 'tier' + (t.unlocked ? ' owned' : t.id === 'advanced' ? ' top' : '')); card.id = 'build-' + t.id;
      var thumb = d.outputs.filter(function (f) { return f.thumb && f.tier === t.id; })[0];
      if (thumb) { var im = el('img'); im.src = fileUrl(thumb.name); im.alt = t.title + ' build of your cat, as a brick model'; im.loading = 'lazy'; im.draggable = false; card.appendChild(im); }
      var body = el('div', 'tier-body'), h = el('h3', null, t.title);
      if (t.unlocked) h.appendChild(el('span', 'badge', 'Plans unlocked'));
      if (reserved && (P.kit_tier || 'advanced') === t.id) h.appendChild(el('span', 'badge', 'Kit reserved'));
      body.append(h, el('p', 'blurb', t.blurb));
      var dl = el('dl');
      [['Pieces', t.pieces.toLocaleString('en-AU')], ['Build steps', t.steps || '–'], ['Size', t.size_cm ? t.size_cm[0] + ' × ' + t.size_cm[1] + ' cm' : '–'], ['Build time', t.build_time]].forEach(function (x) {
        var r = el('div'); r.append(el('dt', null, x[0]), el('dd', 'mono', String(x[1]))); dl.appendChild(r);
      });
      body.appendChild(dl);
      var pr = el('div', 'prices');
      function row(label, val, big) { var r = el('div', 'row'); r.append(el('span', null, label), el('b', big ? 'big' : null, val)); pr.appendChild(r); }
      if (t.parts_low) row('Parts (estimate)', WHOLE.format(t.parts_low) + '–' + WHOLE.format(t.parts_high), true);
      row('Plans: parts list + PDF books', t.unlocked ? 'Unlocked' : (t.pay_now < t.plans_price ? price(t.pay_now) + ' upgrade' : WHOLE.format(t.plans_price)));
      if (t.kit_price) row('Complete kit, delivered', WHOLE.format(t.kit_price));
      if (t.kit_price && credit && !reserved) pr.appendChild(el('p', 'q-note', price(Math.max(0, t.kit_price - credit)) + ' after your ' + price(credit) + ' plans credit'));
      body.appendChild(pr);
      var acts = el('div', 'acts');
      var view = el('a', 'btn btn-secondary', 'Explore in 3D'); view.href = modelUrl(t.id); view.dataset.track = 'project_model_open'; view.dataset.trackTier = t.id;
      if (!t.unlocked) {
        var buy = el('button', 'btn btn-primary', 'Buy build guide · ' + price(t.pay_now));
        buy.type = 'button'; buy.dataset.buy = t.id; buy.dataset.track = 'project_unlock_click'; acts.appendChild(buy);
        if (!unlockViewedTiers[t.id]) { unlockViewedTiers[t.id] = 1; track('project_unlock_view', { value: t.pay_now, currency: 'AUD', tier: t.id }); }
      } else {
        var files = el('div', 'files');
        d.outputs.filter(function (f) { return f.type === 'application/pdf' && f.tier === t.id; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; }).forEach(function (f) {
          var a = el('a', null, '⬇ ' + f.name.replace(/\.pdf$/i, '').replace(/^(basic|intermediate)[-_]/i, '').replace(/[-_]+/g, ' '));
          a.href = fileUrl(f.name); a.setAttribute('download', f.name); a.dataset.track = 'project_pdf_download'; files.appendChild(a);
        });
        if (!files.firstChild) files.appendChild(el('span', 'q-note', 'Instruction books coming soon. The parts list is in the 3D viewer.'));
        acts.appendChild(files);
      }
      if (t.kit_price && !reserved) { var ok = el('button', 'btn btn-secondary', 'Order ' + t.title + ' kit'); ok.type = 'button'; ok.dataset.order = t.id; acts.appendChild(ok); }
      
      body.appendChild(acts); card.appendChild(body); grid.appendChild(card);
    });
    var rn = $('reserved-note'); rn.hidden = !reserved;
    if (reserved) rn.textContent = 'Your ' + ((tierOffer(P.kit_tier || 'advanced') || {}).title || '') + ' kit is reserved as ' + P.reference + '. We’ll email you when kits go on sale.';
  }
  function fileUrl(name) { return '/api/projects/' + encodeURIComponent(ID) + '/files/' + encodeURIComponent(name) + '?k=' + encodeURIComponent(K); }

  // ---------------------------------------------------------------- analytics (GA4 + first-party)
  var FIRST_PARTY = { project_view: 1, project_model_open: 1, project_order_attempt: 1, project_reserved: 1, project_unlock_view: 1, project_unlock_click: 1, project_unlock_error: 1, project_unlocked_view: 1 };
  function track(name, props) {
    props = props || {};
    if (P) { props.project_status = P.status; props.product = P.product; }
    try { if (window.gtag) gtag('event', name, props); } catch (e) {}
    if (FIRST_PARTY[name]) try {
      var data = JSON.stringify({ name: name, session: SID, value: typeof props.value === 'number' ? props.value : null, props: { status: props.project_status, product: props.product, tier: props.tier } });
      if (!(navigator.sendBeacon && navigator.sendBeacon('/api/e', new Blob([data], { type: 'text/plain' })))) fetch('/api/e', { method: 'POST', body: data, keepalive: true });
    } catch (e) {}
    if (DEBUG) console.log('[analytics]', name, props);
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-track]'), b = t || e.target.closest('a[href], button');
    if (!b) return;
    var label = (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    track(t ? t.dataset.track : (b.tagName === 'A' ? 'link_click' : 'button_click'), { label: label, tier: (t && (t.dataset.trackTier || t.dataset.buy)) || undefined });
  });
  function post(path, data) {
    return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || r.status); return j; }); });
  }

  // ---------------------------------------------------------------- render
  var STEPS = [
    ['received', 'Photos received', 'We’ve got your photos.'],
    ['designing', 'Designing', 'We’re turning your cat into bricks.'],
    ['preview', 'Preview ready', 'Explore your model and check it’s right.'],
    ['reserved', 'Reserved', 'Your kit is reserved.'],
    ['shipped', 'On its way', 'Your kit has shipped.']
  ];
  var RANK = { uploading: 0, received: 0, designing: 1, preview: 2, reserved: 3, ordered: 3, shipped: 4, closed: 4 };
  var pollT, cdT;
  // Time estimate: the preview is normally ready about 4 minutes after the photos are submitted (queue + build, ~1 min of it the build itself).
  var EST_MS = 4 * 60000, LONG_MS = 12 * 60000;
  function fmt(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function stopCountdown() { clearInterval(cdT); }
  function startCountdown(proj) {
    stopCountdown();
    var t0 = new Date(proj.updated_at || proj.created_at).getTime();
    if (!isFinite(t0) || t0 > Date.now()) t0 = Date.now();
    var checked = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
    var note = $('pj-progress-note'), pct = $('pj-progress-pct'), fill = $('pj-progress-fill');
    function tick() {
      var el = Date.now() - t0, left = EST_MS - el, msg;
      if (proj.status === 'uploading') msg = 'Uploading your photo. Keep this page open until it finishes.';
      else if (proj.status === 'received' && el > 10 * 60000) msg = 'Your photo is safely received, but the automatic design didn’t start. Our team has it and will finish your preview by hand and email you. You don’t need to resend anything.';
      else if (left > 0) msg = 'Estimated time remaining: ' + fmt(left) + '. Previews usually take about 4 minutes.';
      else if (el < LONG_MS) msg = 'Taking a little longer than usual, but it’s still working. Please keep this page open.';
      else msg = 'This is taking longer than expected (' + Math.round(el / 60000) + ' min). Your photo is safe. If it isn’t ready soon, contact us and we’ll sort it out.';
      note.textContent = msg + ' Last checked ' + checked + '. This page updates automatically.';
      if (proj.status === 'designing') { var w = Math.min(95, Math.max(15, 15 + 80 * el / EST_MS)); fill.style.width = w + '%'; pct.textContent = left > 0 ? fmt(left) + ' left' : 'Almost there'; }
    }
    tick(); cdT = setInterval(tick, 1000);
  }
  function render(d) {
    P = d.project;
    $('pj-loading').hidden = true; $('pj').hidden = false;
    $('pj-product').textContent = (P.product_name || 'Brick model') + ' · started ' + DATE.format(new Date(P.created_at));
    var first1 = (P.name || '').split(' ')[0];
    $('pj-hello').textContent = first1 ? 'Hi ' + first1 + ', here’s your brick model' : 'Here’s your brick model';
    var rank = RANK[P.status] || 0;
    $('pj-lead').textContent = rank < 2 ? 'We’re designing your model. ' + (P.has_email ? 'We’ll email you when your preview is ready, usually within a few minutes.' : 'Keep this page, it updates by itself when your preview is ready, usually within a few minutes.')
      : rank === 2 ? 'Your preview is ready. Explore it, and tell us if anything needs changing.'
      : rank === 3 ? 'Your kit is reserved. We’ll email you when kits go on sale.' : 'Your kit is on its way. Happy building!';
    // build progress: shown until the preview is ready. Stage-based (not a made-up timer), refreshes itself every few seconds.
    var PROG = { uploading: [10, 'Uploading your photo'], received: [25, 'Photo received, queued for design'], designing: [65, 'Designing your avatar and brick build'] };
    var pg = PROG[P.status], pbox = $('pj-progress'); pbox.hidden = !pg;
    clearTimeout(pollT);
    if (pg) {
      $('pj-progress-label').textContent = pg[1]; $('pj-progress-pct').textContent = pg[0] + '%';
      $('pj-progress-fill').style.width = pg[0] + '%'; pbox.querySelector('[role=progressbar]').setAttribute('aria-valuenow', pg[0]);
      pollT = setTimeout(load, P.status === 'designing' ? 10000 : 30000);
      startCountdown(P);
    } else stopCountdown();
    var ef = $('pj-email-form'); ef.hidden = !(pg && !P.has_email);
    var tl = $('timeline'); tl.innerHTML = '';
    STEPS.forEach(function (s, i) {
      var li = el('li', i < rank ? 'done' : i === rank ? 'now' : ''); li.append(el('b', null, s[1]), el('span', null, s[2])); tl.appendChild(li);
    });
    // outputs: previews in the gallery; tier thumbnails, models and PDFs go with their build below
    var imgs = d.outputs.filter(function (f) { return /^image\//.test(f.type) && f.name !== 'og.png' && !f.thumb; });
    var hasModel = d.outputs.some(function (f) { return f.name === 'lego.json'; });
    $('pj-preview').hidden = !(imgs.length || hasModel);
    var g = $('gallery'); g.innerHTML = '';
    imgs.forEach(function (f) {
      // shown in the page only: no link to the raw file (the instruction books are the only downloads)
      var a = el('div', 'shot');
      var im = el('img'); im.src = fileUrl(f.name); im.alt = 'Preview of your brick model'; im.loading = 'lazy'; im.draggable = false;
      im.addEventListener('contextmenu', function (e) { e.preventDefault(); }); a.appendChild(im); g.appendChild(a);
    });
    g.classList.toggle('single', imgs.length === 1);
    var om = $('open-model'); om.hidden = !hasModel; om.href = modelUrl('advanced');
    var sbx = $('share-box'); sbx.hidden = !(hasModel && P.share);
    if (hasModel && P.share && !sbx.firstChild && window.BMHShare) window.BMHShare.bar(sbx, { url: location.origin + P.share, title: P.share.replace(/^\/m\//, '').replace(/-[a-z0-9]{6}$/, '').split('-').map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ') });   // public, view-only page
    renderBuilds(d, hasModel);
    // messages
    var m = $('messages'); m.innerHTML = '';
    if (!d.messages.length) m.appendChild(el('p', 'muted small', 'No messages yet.'));
    d.messages.forEach(function (x) {
      var b = el('div', 'msg ' + (x.author === 'us' ? 'us' : 'you'));
      b.append(el('span', 'who', (x.author === 'us' ? 'Brick My Cat' : 'You') + ' · ' + DATE.format(new Date(x.created_at))), el('p', null, x.text));
      m.appendChild(b);
    });
    var u = $('uploads'); u.innerHTML = '';
    if (!d.uploads.length) u.appendChild(el('li', 'muted small', 'Deleted after delivery.'));
    d.uploads.forEach(function (f) { var li = el('li'); li.append(el('span', 'name', f.name), el('span', 'muted small', f.received ? (f.size > 1e6 ? (f.size / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1e3)) + ' KB') : 'not received')); u.appendChild(li); });
  }

  // ---------------------------------------------------------------- order (payments not live yet)
  var dlg = $('order-dlg');
  function odStep(n) { dlg.querySelectorAll('[data-step]').forEach(function (s) { s.hidden = s.dataset.step !== n; }); }
  var orderTier = null;
  $('tier-grid').addEventListener('click', function (e) {
    var ob = e.target.closest('[data-order]'), bb = e.target.closest('[data-buy]');
    if (ob) {
      var t = tierOffer(ob.dataset.order); if (!t) return;
      orderTier = t.id; var owed = Math.max(0, t.kit_price - (P.kit_credit || 0));
      $('od-tier').textContent = t.title; $('od-price').textContent = AUD.format(owed);
      odStep('soon'); dlg.showModal();
      track('project_order_attempt', { value: t.kit_price, currency: 'AUD', tier: t.id });
      track('purchase_attempt', { value: t.kit_price, attempt_value: t.kit_price, currency: 'AUD', items: [{ item_id: 'custom-' + P.product + '-' + t.id, item_name: 'Custom ' + (P.product_name || 'build') + ' – ' + t.title, item_variant: t.id, price: t.kit_price, quantity: 1 }] });
      post('/api/projects/' + encodeURIComponent(ID) + '/order', { k: K, stage: 'attempt', session: SID, tier: t.id }).then(function (j) { attemptId = j.attempt_id; }, function (e) { if (DEBUG) console.warn(e); });
    }
    if (bb) unlock(bb, bb.dataset.buy);
  });
  $('reserve-btn').addEventListener('click', function () {
    var btn = this, err = dlg.querySelector('.err'); btn.disabled = true; err.hidden = true;
    post('/api/projects/' + encodeURIComponent(ID) + '/order', { k: K, stage: 'reserve', attempt_id: attemptId, tier: orderTier })
      .then(function (j) {
        $('od-ref').textContent = j.reference; odStep('done');
        var kq = (tierOffer(orderTier) || {}).kit_price;
        track('project_reserved', { value: kq, currency: 'AUD', transaction_id: j.reference, tier: orderTier });
        track('generate_lead', { value: kq, currency: 'AUD', lead_source: 'project-reservation' });
        load();
      }, function () { err.textContent = 'Sorry, that didn’t save. Please try again in a little while.'; err.hidden = false; })
      .then(function () { btn.disabled = false; });
  });
  $('decline-btn').addEventListener('click', function () { track('reserve_decline', { value: (tierOffer(orderTier) || {}).kit_price, source: 'project', tier: orderTier }); dlg.close(); });
  document.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', function () { b.closest('dialog').close(); }); });

  // ---------------------------------------------------------------- unlock (Stripe Checkout)
  function unlock(btn, tier) {
    var t = tierOffer(tier), err = $('u-err'); if (!t) return;
    btn.disabled = true; err.hidden = true;
    track('begin_checkout', { value: t.pay_now, currency: 'AUD', tier: tier, items: [{ item_id: 'plans-' + tier, item_name: t.title + ' parts list and plans', item_variant: tier, price: t.pay_now, quantity: 1 }] });
    post('/api/projects/' + encodeURIComponent(ID) + '/checkout', { k: K, tier: tier })
      .then(function (j) { if (j.url) location.href = j.url; else { toast('Unlocked. Your ' + t.title + ' plans are ready.'); load(); } },
        function (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; track('project_unlock_error', { error: String(e.message).slice(0, 80), tier: tier }); });
  }
  // back from Stripe: confirm the payment, then show the unlocked project
  function returnFromCheckout() {
    var sid = qs.get('session_id');
    if (qs.get('cancelled') || sid) { try { history.replaceState(null, '', '/project/?id=' + encodeURIComponent(ID) + '&k=' + encodeURIComponent(K) + (qs.get('cancelled') ? '#builds' : '')); } catch (e) {} }
    if (!sid) return Promise.resolve();
    return post('/api/projects/' + encodeURIComponent(ID) + '/verify', { k: K, session_id: sid }).then(function (j) {
      if (j.unlocked) { toast('Unlocked. Your ' + (j.tier ? j.tier.charAt(0).toUpperCase() + j.tier.slice(1) + ' ' : '') + 'plans are ready.'); }
      else toast('Your payment is still processing. Refresh in a minute.');
    }, function (e) { toast(e.message); });
  }
  // ---------------------------------------------------------------- load
  var first = true;
  function load() {
    if (!ID || !K) { fail('This link is incomplete. Use the full link from your email.'); return; }
    return fetch('/api/projects/' + encodeURIComponent(ID) + '?k=' + encodeURIComponent(K))
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || 'Could not load your project.'); return j; }); })
      .then(function (d) { render(d); if (first) { first = false; track('project_view', { outputs: d.outputs.length, has_quote: !!d.project.quote, unlocked: !!d.project.unlocked }); } })
      .catch(function (e) { fail(e.message); });
  }
  $('pj-email-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('pj-email-in').value.trim(), m = $('pj-email-msg');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { m.textContent = 'That email doesn’t look right.'; return; }
    post('/api/projects/' + encodeURIComponent(ID) + '/email', { k: K, email: v })
      .then(function () { P.has_email = true; $('pj-email-form').hidden = true; toast('Thanks, we’ll email you when it’s ready.'); track('project_email_added'); },
            function () { m.textContent = 'Sorry, that didn’t save. Please try again.'; });
  });
  function fail(msg) { $('pj-loading').hidden = true; var e = $('pj-error'); e.textContent = msg; e.hidden = false; track('project_error', { error: String(msg).slice(0, 80) }); }
  returnFromCheckout().then(load);
})();
