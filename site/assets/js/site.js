/* Brick My Cat: landing page behaviour.
 *
 * ANALYTICS
 *   Every interactive element carries data-track="<event_name>" (plus optional data-track-*
 *   properties). track() sends each event to whichever analytics tools are on the page:
 *     - Plausible   (window.plausible)      custom events with props
 *     - PostHog     (window.posthog)        capture()
 *     - GA4 / GTM   (window.gtag / dataLayer)  the GA4 Google tag is in index.html
 *   Buttons and links without data-track still send button_click / link_click, and every form
 *   submission sends form_submit_attempt, so every click and submission is recorded.
 *   While testing locally, add ?debug=analytics to the URL to log events to the console.
 *
 * FAKE-DOOR TEST
 *   Actions that aren't built yet (upload, checkout, gift cards, login) open the early-access
 *   dialog, which records the intent (event name + plan etc.) and collects an email.
 *   Wire the form to your email tool / backend in submitWaitlist() below.
 */
(function () {
  'use strict';
  var DEBUG = /[?&]debug=analytics\b/.test(location.search);
  var session = { page_variant: document.documentElement.dataset.variant || 'a' };

  // GA4 recommended events sent alongside our own, so GA's built-in reports and key events work.
  var GA4_ALIAS = {
    waitlist_signup: function (p) { return ['generate_lead', { lead_source: p.intent }]; },
    contact_submit: function (p) { return ['generate_lead', { lead_source: 'contact-' + p.topic }]; },
    login_submit: function () { return ['login', { method: 'email' }]; },
    pricing_select: function (p) { return ['select_item', { item_list_id: 'pricing', items: [{ item_id: p.plan, item_name: p.plan }] }]; },
    cta_landmark: function (p) { return ['select_item', { item_list_id: 'landmarks', items: [{ item_id: p.landmark, item_name: p.landmark }] }]; }
  };

  function clean(o) { // GA4 limits: string values <= 100 chars; drop empty values
    var out = {};
    Object.keys(o).forEach(function (k) { var v = o[k]; if (v === undefined || v === null || v === '') return; out[k] = typeof v === 'string' ? v.slice(0, 100) : v; });
    return out;
  }
  function track(name, props) {
    props = clean(Object.assign({}, session, props || {}));
    try { if (window.plausible) window.plausible(name, { props: props }); } catch (e) {}
    try { if (window.posthog && window.posthog.capture) window.posthog.capture(name, props); } catch (e) {}
    try {
      if (window.gtag) {
        window.gtag('event', name, props);
        if (GA4_ALIAS[name]) { var a = GA4_ALIAS[name](props); window.gtag('event', a[0], clean(Object.assign({}, session, a[1]))); }
      } else (window.dataLayer = window.dataLayer || []).push(Object.assign({ event: name }, props));
    } catch (e) {}
    if (FIRST_PARTY[name]) try {
      var data = JSON.stringify({ name: name, session: SID, value: null, props: props });
      if (!(navigator.sendBeacon && navigator.sendBeacon('/api/e', new Blob([data], { type: 'text/plain' })))) fetch('/api/e', { method: 'POST', body: data, keepalive: true });
    } catch (e) {}
    if (DEBUG) console.log('[analytics]', name, props);
  }
  var FIRST_PARTY = { upload_files_added: 1, upload_details_open: 1, upload_start: 1, upload_complete: 1, upload_failed: 1 };
  var SID = (function () { try { var v = sessionStorage.getItem('bk-sid'); if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('bk-sid', v); } return v; } catch (e) { return 'nosession'; } })();
  window.brickifyTrack = track;

  function labelOf(el) { return (el.getAttribute('aria-label') || el.textContent || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 80); }
  function where(el, props) {
    var section = el.closest('[data-section]'); if (section) props.section = section.dataset.section;
    var dlg = el.closest('dialog'); if (dlg) props.dialog = dlg.id;
    return props;
  }

  // Every click. Elements with data-track send their own named event; any other button or link
  // sends a generic button_click / link_click, so nothing on the page goes untracked.
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-track]');
    if (el) {
      var props = { label: labelOf(el) };
      Object.keys(el.dataset).forEach(function (k) {
        if (k.indexOf('track') === 0 && k !== 'track') props[k.slice(5).replace(/^./, function (c) { return c.toLowerCase(); })] = el.dataset[k];
      });
      if (el.tagName === 'A') props.link_url = el.getAttribute('href');
      track(el.dataset.track, where(el, props));
      return;
    }
    var c = e.target.closest('button, a[href], [role=button], input[type=submit], input[type=button], label[for]');
    if (!c) return;
    var p = where(c, { label: labelOf(c), element_id: c.id });
    if (c.tagName === 'A') {
      var href = c.getAttribute('href');
      p.link_url = href;
      p.link_type = href.charAt(0) === '#' ? 'anchor' : (c.host && c.host !== location.host ? 'outbound' : (/^mailto:/.test(href) ? 'email' : 'internal'));
      track('link_click', p);
    } else track('button_click', p);
  });

  // Every form submission attempt (valid or not). Success events are sent by each form's handler below.
  document.addEventListener('submit', function (e) {
    var f = e.target;
    track('form_submit_attempt', where(f, { form_id: f.id }));
  }, true);

  // Dialogs closed without submitting (x button, Escape or backdrop)
  document.querySelectorAll('dialog').forEach(function (d) {
    d.addEventListener('cancel', function () { track('dialog_dismiss', { dialog: d.id, method: 'escape' }); });
  });

  // Section views (once each) and scroll depth
  if ('IntersectionObserver' in window) {
    var seen = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var s = en.target.dataset.section;
        if (en.isIntersecting && !seen[s]) { seen[s] = 1; track('section_view', { section: s }); }
      });
    }, { threshold: 0.4 });
    document.querySelectorAll('[data-section]').forEach(function (s) { io.observe(s); });
  }
  var depths = [25, 50, 75, 100], hit = {};
  window.addEventListener('scroll', function () {
    var h = document.documentElement, pct = (h.scrollTop + innerHeight) / h.scrollHeight * 100;
    depths.forEach(function (d) { if (pct >= d - 1 && !hit[d]) { hit[d] = 1; track('scroll_depth', { percent: d }); } });
  }, { passive: true });
  document.querySelectorAll('.faq details').forEach(function (d) {
    d.addEventListener('toggle', function () { if (d.open) track('faq_open', { question: d.querySelector('summary').textContent.trim().slice(0, 80) }); });
  });

  // Toast
  var toastEl = document.getElementById('toast'), toastT;
  function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('show'); }, 3200); }

  // Mobile menu
  var menuBtn = document.getElementById('menu-btn'), nav = document.getElementById('main-nav');
  menuBtn.addEventListener('click', function () { var open = nav.classList.toggle('open'); menuBtn.setAttribute('aria-expanded', String(open)); });
  nav.addEventListener('click', function (e) { if (e.target.closest('a')) { nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); } });

  // Before / after slider
  document.querySelectorAll('.compare').forEach(function (c) {
    var r = c.querySelector('input[type=range]'); var moved = false;
    function set(v) { c.style.setProperty('--pos', v + '%'); }
    r.addEventListener('input', function () { set(r.value); if (!moved) { moved = true; track('compare_slider_used'); } });
    set(r.value);
  });

  // ------------------------------------------------------------------ Hero demo video
  // Plays muted and looping while on screen (not with reduced motion or data saver). "Sound on" restarts it with audio.
  (function () {
    var wrap = document.getElementById('hero-video-wrap'), v = document.getElementById('hero-video');
    if (!v) return;
    var playBtn = document.getElementById('vid-play'), snd = document.getElementById('vid-sound');
    var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var saveData = navigator.connection && navigator.connection.saveData;
    var userPaused = reduced || saveData, started = false, loops = 0, marks = {}, visible = false;
    function state() { wrap.classList.toggle('paused', v.paused); playBtn.setAttribute('aria-label', v.paused ? 'Play video' : 'Pause video'); }
    function tryPlay() { var pr = v.play(); if (pr && pr.catch) pr.catch(function () { userPaused = true; state(); }); }
    v.addEventListener('play', function () { state(); if (!started) { started = true; track('video_start', { autoplay: !userPaused && v.muted, muted: v.muted }); } });
    v.addEventListener('pause', state);
    v.addEventListener('timeupdate', function () {
      var pct = v.duration ? v.currentTime / v.duration * 100 : 0;
      [25, 50, 75].forEach(function (m) { if (pct >= m && !marks[loops + '-' + m]) { marks[loops + '-' + m] = 1; if (loops === 0) track('video_progress', { percent: m, muted: v.muted }); } });
      if (pct > 97 && !marks[loops + '-end']) { marks[loops + '-end'] = 1; if (loops === 0) track('video_complete', { muted: v.muted }); loops++; }
    });
    playBtn.addEventListener('click', function () {
      if (v.paused) { userPaused = false; tryPlay(); track('video_play', { at: Math.round(v.currentTime) }); }
      else { userPaused = true; v.pause(); track('video_pause', { at: Math.round(v.currentTime) }); }
    });
    snd.addEventListener('click', function () {
      var on = v.muted;
      v.muted = !on; snd.setAttribute('aria-pressed', String(on)); snd.querySelector('span').textContent = on ? 'Sound off' : 'Sound on';
      if (on) { v.currentTime = 0; userPaused = false; tryPlay(); }
      track(on ? 'video_sound_on' : 'video_sound_off', { at: Math.round(v.currentTime) });
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        visible = en[0].isIntersecting;
        if (visible && !userPaused && v.paused) tryPlay();
        if (!visible && !v.paused) v.pause();
      }, { threshold: 0.35 }).observe(wrap);
    } else if (!userPaused) tryPlay();
    if (userPaused) v.pause();   // reduced motion / data saver: stop the HTML autoplay
    v.addEventListener('click', function () { playBtn.click(); });
    state();
  })();

  // Dialogs
  function openDialog(id, intent) {
    var d = document.getElementById(id); if (!d) return;
    if (intent) { var f = d.querySelector('input[name=intent]'); if (f) f.value = intent; var t = d.querySelector('[data-intent-text]'); if (t) t.textContent = INTENT_TEXT[intent] || INTENT_TEXT.default; }
    track('dialog_open', { dialog: id, intent: intent });
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    var first = d.querySelector('input:not([type=hidden])'); if (first) first.focus();
  }
  var INTENT_TEXT = {
    upload: 'Uploads open to our first customers soon. Leave your email and we’ll invite you to send your cat photos.',
    'plan-facade': 'The Facade build opens to our first customers soon. Leave your email and we’ll let you know.',
    'plan-home': 'The Whole home build opens to our first customers soon. Leave your email and we’ll let you know.',
    'plan-landmark': 'Landmark builds open soon. Leave your email and we’ll let you know.',
    gift: 'Gift cards are coming soon. Leave your email and we’ll tell you when they’re ready.',
    example: 'The live 3D example is being polished. Leave your email and we’ll send you the link.',
    default: 'We’re opening to our first customers soon. Leave your email and we’ll let you know.'
  };
  document.querySelectorAll('[data-open]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.preventDefault();
      var inside = b.closest('dialog'); if (inside && inside.id !== b.dataset.open) inside.close();
      openDialog(b.dataset.open, b.dataset.intent);
    });
  });
  document.querySelectorAll('dialog .x, dialog [data-close]').forEach(function (b) {
    b.addEventListener('click', function () { b.closest('dialog').close(); });
  });

  // Waitlist form (fake door)
  function submitWaitlist(data) {
    // TODO: POST to your backend or email tool (e.g. Supabase table, Mailchimp, ConvertKit).
    return Promise.resolve(data);
  }
  var wl = document.getElementById('waitlist-form');
  wl.addEventListener('submit', function (e) {
    e.preventDefault();
    var fd = new FormData(wl), email = String(fd.get('email') || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { track('form_error', { form_id: 'waitlist-form', error: email ? 'invalid_email' : 'missing_email' }); wl.querySelector('.err').hidden = false; wl.querySelector('input[type=email]').focus(); return; }
    wl.querySelector('.err').hidden = true;
    var intent = String(fd.get('intent') || 'default');
    track('waitlist_signup', { intent: intent, postcode_given: !!fd.get('postcode') });
    submitWaitlist({ email: email, postcode: fd.get('postcode'), intent: intent }).then(function () {
      wl.closest('dialog').close(); wl.reset(); toast('You’re on the list. We’ll be in touch.');
    });
  });

  // Login form (not wired yet)
  var lf = document.getElementById('login-form');
  lf.addEventListener('submit', function (e) {
    e.preventDefault(); track('login_submit');
    // TODO: replace with Supabase / Auth provider sign-in.
    lf.closest('dialog').close(); openDialog('waitlist', 'default');
  });

  // Contact form -> contact@brickmycat.com via FormSubmit (formsubmit.co).
  // The first message sends an "Activate form" email to that inbox; click it once and every
  // later message arrives normally. To hide the address from the page source, replace it below
  // with the random alias FormSubmit gives you after activation.
  var CONTACT_ENDPOINT = 'https://formsubmit.co/ajax/contact@brickmycat.com';
  var cf = document.getElementById('contact-form');
  if (cf) cf.addEventListener('submit', function (e) {
    e.preventDefault();
    var fd = new FormData(cf), err = cf.querySelector('.err'), btn = cf.querySelector('[type=submit]');
    var d = { name: String(fd.get('name') || '').trim(), email: String(fd.get('email') || '').trim(), topic: String(fd.get('topic') || ''), message: String(fd.get('message') || '').trim() };
    function fail(msg, code, focus) { err.textContent = msg; err.hidden = false; track('form_error', { form_id: 'contact-form', error: code }); if (focus) cf.querySelector(focus).focus(); }
    if (!d.name) return fail('Please add your name.', 'missing_name', '#ct-name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return fail('Enter a valid email address so we can reply.', d.email ? 'invalid_email' : 'missing_email', '#ct-email');
    if (d.message.length < 5) return fail('Please write a message.', 'missing_message', '#ct-message');
    if (fd.get('_honey')) return; // bot
    err.hidden = true; btn.disabled = true; btn.textContent = 'Sending…';
    fetch(CONTACT_ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ name: d.name, email: d.email, topic: d.topic, message: d.message, _replyto: d.email,
        _subject: 'Website enquiry: ' + d.topic + ' (' + d.name + ')', _template: 'table', _captcha: 'false' })
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || String(j.success) !== 'true') throw new Error(j.message || r.status); }); })
      .then(function () {
        track('contact_submit', { topic: d.topic });
        cf.reset(); toast('Thanks, your message is on its way. We’ll reply soon.');
      })
      .catch(function (x) {
        fail('Sorry, that didn’t send. Please try again in a little while.', 'send_failed');
        if (DEBUG) console.warn('[contact]', x);
      })
      .then(function () { btn.disabled = false; btn.textContent = 'Send message'; });
  });

  // ------------------------------------------------------------------ Upload (concierge projects)
  // Files are listed here, then sent to /api/projects (Cloudflare R2) once the customer adds their details.
  var LIMITS = { files: 25, fileBytes: 50 * 1024 * 1024, totalBytes: 300 * 1024 * 1024 };
  var OK_EXT = /\.(jpe?g|png|heic|heif|webp)$/i;
  var OK_MIME = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };
  var MIN_SIDE = 300;
  var dz = document.getElementById('dropzone'), input = document.getElementById('file-input'), list = document.getElementById('file-list'), cont = document.getElementById('upload-continue'), upErr = document.getElementById('upload-err');
  var files = [], product = null;
  function kind(f) {
    var n = f.name.toLowerCase();
    if (/\.(dwg|dxf|skp|ifc|rvt)$/.test(n)) return 'CAD';
    if (/\.pdf$/.test(n)) return 'Plan';
    if (/^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp|tiff?)$/.test(n)) return 'Photo';
    return 'File';
  }
  function fmt(b) { return b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB'; }
  function problems() {
    var total = files.reduce(function (s, f) { return s + f.size; }, 0);
    if (files.length > LIMITS.files) return 'Up to ' + LIMITS.files + ' files per project, please. Remove a few.';
    if (files.some(function (f) { return f.size > LIMITS.fileBytes; })) return 'Files over 50 MB are marked. Remove them or email them to us.';
    if (total > LIMITS.totalBytes) return 'That’s over 300 MB in total. Send the most useful files first.';
    return '';
  }
  function render() {
    list.innerHTML = '';
    files.forEach(function (f, i) {
      var li = document.createElement('li');
      var k = document.createElement('span'); k.className = 'kind'; k.textContent = kind(f);
      var nm = document.createElement('span'); nm.className = 'name'; nm.textContent = f.name;
      var sz = document.createElement('span'); sz.className = f.size > LIMITS.fileBytes ? 'size too-big' : 'size'; sz.textContent = fmt(f.size) + (f.size > LIMITS.fileBytes ? ' (too big)' : '');
      var rm = document.createElement('button'); rm.type = 'button'; rm.setAttribute('aria-label', 'Remove ' + f.name); rm.textContent = '×';
      rm.addEventListener('click', function () { files.splice(i, 1); render(); track('upload_file_removed', { kind: kind(f) }); });
      li.append(k, nm, sz, rm); list.appendChild(li);
    });
    var p = problems(); if (p || !upErr.textContent || files.length) showUpErr(p);
    cont.hidden = files.length === 0; cont.disabled = !!p;
  }
  function showUpErr(msg) { upErr.textContent = msg; upErr.hidden = !msg; }
  // Camera-roll picks can arrive with no extension (the server needs one), so name them from their type.
  function normalise(f) {
    if (OK_EXT.test(f.name)) return f;
    var ext = OK_MIME[(f.type || '').toLowerCase()];
    return ext ? new File([f], (f.name || 'photo').replace(/\.[^.]*$/, '') + '.' + ext, { type: f.type }) : null;
  }
  // Returns a message if the photo can't be used, or '' if it looks fine. HEIC can't be decoded in most browsers, so it's accepted as is.
  function checkPhoto(f) {
    return new Promise(function (resolve) {
      if (f.size < 10 * 1024) return resolve('is too small to use. Please choose the original photo.');
      if (!/^image\/(jpeg|png|webp)$/i.test(f.type)) return resolve('');
      var url = URL.createObjectURL(f), im = new Image();
      im.onload = function () { URL.revokeObjectURL(url); resolve(Math.min(im.naturalWidth, im.naturalHeight) < MIN_SIDE ? 'is too small (at least ' + MIN_SIDE + ' px on the short side, please).' : ''); };
      im.onerror = function () { URL.revokeObjectURL(url); resolve('couldn’t be opened. Try a different photo.'); };
      im.src = url;
    });
  }
  function add(fl) {
    var arr = Array.prototype.slice.call(fl || []); if (!arr.length) return;
    showUpErr('Checking your photo…');
    var bad = [], ok = [];
    Promise.all(arr.map(function (orig) {
      var f = normalise(orig);
      if (!f) { bad.push(orig.name + ' isn’t a photo. Please choose a JPG, PNG, HEIC or WebP image of your cat.'); return; }
      return checkPhoto(f).then(function (why) { if (why) bad.push(f.name + ' ' + why); else ok.push(f); });
    })).then(function () {
      files = files.concat(ok); render();
      if (bad.length) { showUpErr(bad.join(' ')); track('upload_rejected', { count: bad.length, reason: 'type_or_quality' }); }
      if (ok.length) track('upload_files_added', { count: ok.length, photos: ok.length, mb: Math.round(ok.reduce(function (s, f) { return s + f.size; }, 0) / 1e5) / 10 });
    }).catch(function () { showUpErr('Sorry, we couldn’t read that photo. Please try another one.'); });
  }
  input.addEventListener('change', function () { add(input.files); input.value = ''; });
  ['dragenter', 'dragover'].forEach(function (t) { dz.addEventListener(t, function (e) { e.preventDefault(); dz.classList.add('drag'); }); });
  ['dragleave', 'drop'].forEach(function (t) { dz.addEventListener(t, function (e) { e.preventDefault(); dz.classList.remove('drag'); }); });
  dz.addEventListener('drop', function (e) { add(e.dataTransfer && e.dataTransfer.files); track('upload_drop'); });

  // pricing buttons pick the product, then scroll to the upload area
  document.querySelectorAll('[data-product]').forEach(function (b) { b.addEventListener('click', function () { product = b.dataset.product; }); });

  var pf = document.getElementById('project-form'), pdlg = document.getElementById('project'), project = null;
  function pjStep(name) { pf.querySelectorAll('.pj-step').forEach(function (s) { s.hidden = s.dataset.step !== name; }); }
  cont.addEventListener('click', function () {
    var kinds = {}; files.forEach(function (f) { kinds[kind(f)] = (kinds[kind(f)] || 0) + 1; });
    document.getElementById('pj-files-summary').textContent = files.length + ' file' + (files.length > 1 ? 's' : '') + ' ready (' + fmt(files.reduce(function (s, f) { return s + f.size; }, 0)) + '). Your preview is free.';
    if (product) document.getElementById('pj-product').value = product;
    if (!project) pjStep('details');
    track('upload_details_open', { files: files.length });
  });
  function pjFail(msg, code) { var e = pf.querySelector('[data-step=details] .err'); e.textContent = msg; e.hidden = false; track('form_error', { form_id: 'project-form', error: code }); }
  function xhrPut(url, file, onProgress) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest(); x.open('PUT', url);
      x.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      x.upload.onprogress = function (e) { if (e.lengthComputable) onProgress(e.loaded); };
      x.onload = function () { var j = {}; try { j = JSON.parse(x.responseText); } catch (e) {} if (x.status >= 200 && x.status < 300 && j.ok) resolve(j); else reject(new Error(j.error || ('Upload failed (' + x.status + ')'))); };
      x.onerror = function () { reject(new Error('Network error. Check your connection and try again.')); };
      x.send(file);
    });
  }
  function postJSON(url, data) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || ('Server error (' + r.status + ')')); return j; }); });
  }
  var pjDetails = null, startedAt = 0;
  pf.addEventListener('submit', function (e) {
    e.preventDefault();
    var fd = new FormData(pf), d = {};
    ['name', 'email', 'phone', 'postcode', 'product', 'notes'].forEach(function (k) { d[k] = String(fd.get(k) || '').trim(); });
    d.consent = true;
    pf.querySelector('[data-step=details] .err').hidden = true;
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return pjFail('That email doesn’t look right. Fix it, or leave it blank.', 'invalid_email');
    if (!files.length) return pjFail('Add at least one file first.', 'no_files');
    pjDetails = d; upload();
  });
  function upload() {
    var d = pjDetails, total = files.reduce(function (s, f) { return s + f.size; }, 0), done = 0;
    var bar = document.getElementById('pj-bar'), txt = document.getElementById('pj-progress-text'), pb = bar.parentNode;
    function show(extra) { var pct = Math.round(done / total * 100) || 0; bar.style.width = pct + '%'; pb.setAttribute('aria-valuenow', pct); if (extra) txt.textContent = extra; }
    pjStep('progress'); startedAt = Date.now();
    track('upload_start', { files: files.length, mb: Math.round(total / 1e5) / 10, product: d.product });
    var chain = project ? Promise.resolve(project) : postJSON('/api/projects', Object.assign({}, d, { files: files.map(function (f) { return { name: f.name, size: f.size, type: f.type }; }) }))
      .then(function (j) { project = j; project.sent = {}; return j; });
    chain.then(function (pj) {
      var seq = Promise.resolve();
      files.forEach(function (f, n) {
        seq = seq.then(function () {
          if (pj.sent[n]) { done += f.size; return; }
          var base = done;
          show('Uploading ' + (n + 1) + ' of ' + files.length + ': ' + f.name);
          return xhrPut('/api/projects/' + pj.id + '/upload?n=' + n + '&k=' + encodeURIComponent(pj.key), f, function (loaded) { done = base + loaded; show(); })
            .then(function () { pj.sent[n] = 1; done = base + f.size; show(); });
        });
      });
      return seq.then(function () { show('Finishing…'); return postJSON('/api/projects/' + pj.id + '/submit', { k: pj.key }); });
    }).then(function (r) {
      var link = location.origin + '/project/?id=' + project.id + '&k=' + encodeURIComponent(project.key);
      document.getElementById('pj-done-msg').innerHTML = d.email ? 'We’ll design your brick portrait and email <b></b> when your preview is ready, usually within 3 business days.' : 'We’ll design your brick portrait. <b>Save the link below</b>, because it’s the only way back to your preview, usually ready within 3 business days.';
      if (d.email) document.querySelector('#pj-done-msg b').textContent = d.email;
      document.getElementById('pj-link').value = link; document.getElementById('pj-open').href = link;
      pjStep('done');
      track('upload_complete', { files: files.length, mb: Math.round(total / 1e5) / 10, product: d.product, seconds: Math.round((Date.now() - startedAt) / 1000) });
      track('generate_lead', { lead_source: 'upload-' + d.product });
      // if the site can't email yet, let us know through the contact form service
      if (!r.notified) fetch('https://formsubmit.co/ajax/contact@brickmycat.com', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ _subject: 'New project: ' + (d.name || d.email) + ' (' + files.length + ' files)', _template: 'table', _captcha: 'false', _replyto: d.email,
          name: d.name, email: d.email, phone: d.phone, postcode: d.postcode, product: d.product, notes: d.notes, files: files.map(function (f) { return f.name; }).join(', '),
          admin: location.origin + '/admin/#project=' + project.id }) }).catch(function () {});
      files = []; render();
    }).catch(function (err) {
      document.getElementById('pj-error-text').textContent = err.message;
      pjStep('error');
      track('upload_failed', { error: String(err.message).slice(0, 80), stage: project ? 'files' : 'create' });
    });
  }
  document.getElementById('pj-retry').addEventListener('click', function () { if (project) upload(); else pjStep('details'); });
  document.getElementById('pj-copy').addEventListener('click', function () {
    var i = document.getElementById('pj-link'); i.select();
    try { navigator.clipboard.writeText(i.value).then(function () { toast('Link copied'); }, function () { document.execCommand('copy'); toast('Link copied'); }); } catch (e) { document.execCommand('copy'); toast('Link copied'); }
  });
  pdlg.addEventListener('close', function () {
    var visible = pf.querySelector('.pj-step:not([hidden])');
    if (visible && visible.dataset.step === 'details') track('upload_details_abandon', { files: files.length });
    if (visible && visible.dataset.step === 'done') { project = null; pjStep('details'); pf.reset(); }
  });

  // Theme toggle (footer)
  var tt = document.getElementById('theme-toggle');
  function curTheme() { return document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }
  function label() { tt.textContent = curTheme() === 'dark' ? 'Light mode' : 'Dark mode'; }
  tt.addEventListener('click', function () {
    var next = curTheme() === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = next; label();
    try { localStorage.setItem('bk-theme', next); } catch (e) {}
  });
  try { var saved = localStorage.getItem('bk-theme'); if (saved) document.documentElement.dataset.theme = saved; } catch (e) {}
  label();

  document.getElementById('year').textContent = new Date().getFullYear();
  track('page_view_landing', { referrer: document.referrer ? new URL(document.referrer).hostname : '' });
})();
