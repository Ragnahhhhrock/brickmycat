/* Admin: concierge projects work queue. Uses window.bkAdmin.token() from the dashboard script. */
(function () {
  'use strict';
  var root = document.getElementById('projects');
  var TIME = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Perth', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  var AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
  var STATUS = { uploading: 'Uploading', received: 'New', designing: 'Designing', preview: 'Preview sent', reserved: 'Reserved', ordered: 'Ordered', shipped: 'Shipped', closed: 'Closed' };
  var PRODUCT = { 'whole-home': 'Whole home', facade: 'Facade', unsure: 'Not sure' };
  var filter = 'open', list = [], current = null;
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function mb(b) { return b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round((b || 0) / 1e3)) + ' KB'; }
  function api(path, opts) {
    opts = opts || {}; opts.headers = Object.assign({ Authorization: 'Bearer ' + window.bkAdmin.token() }, opts.headers || {});
    return fetch(path, opts).then(function (r) {
      if (r.headers.get('Content-Type') && r.headers.get('Content-Type').indexOf('json') < 0 && r.ok) return r;
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; });
    });
  }
  function toast(m) { var t = document.createElement('div'); t.className = 'adm-toast'; t.textContent = m; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3000); }

  // ---------------------------------------------------------------- list
  function load() {
    return api('/api/admin/projects').then(function (d) {
      list = d.projects;
      var n = list.filter(function (p) { return p.status === 'received'; }).length, badge = document.getElementById('new-count');
      badge.hidden = !n; badge.textContent = n;
      renderList();
      var m = location.hash.match(/^#project=([\w-]+)/); if (m && (!current || current.project.id !== m[1])) open(m[1]);
    }).catch(function (e) { root.innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
  }
  function renderList() {
    if (current) return;
    var open_ = function (p) { return ['uploading', 'shipped', 'closed'].indexOf(p.status) < 0; };
    var rows = list.filter(function (p) { return filter === 'all' || (filter === 'open' ? open_(p) : p.status === filter); });
    var counts = {}; list.forEach(function (p) { counts[p.status] = (counts[p.status] || 0) + 1; });
    var chips = [['open', 'Open', list.filter(open_).length], ['received', 'New', counts.received || 0], ['designing', 'Designing', counts.designing || 0], ['preview', 'Preview sent', counts.preview || 0], ['reserved', 'Reserved', counts.reserved || 0], ['all', 'All', list.length]];
    root.innerHTML = '<div class="pj-filters">' + chips.map(function (c) { return '<button type="button" data-f="' + c[0] + '" aria-pressed="' + (filter === c[0]) + '">' + c[1] + ' <span>' + c[2] + '</span></button>'; }).join('') +
      '<button type="button" class="btn btn-quiet btn-sm" id="pj-refresh">Refresh</button></div>' +
      '<div class="panel"><div class="scroll"><table><thead><tr><th>Received</th><th>Customer</th><th>Wants</th><th class="num">Files</th><th>Status</th><th class="num">Quote</th><th class="num">Outputs</th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (p) {
        return '<tr class="pj-row" data-id="' + esc(p.id) + '" tabindex="0"><td>' + esc(TIME.format(new Date(p.created_at))) + '</td><td><b>' + esc(p.name) + '</b><br><span class="muted">' + esc(p.email) + (p.postcode ? ' · ' + esc(p.postcode) : '') + '</span></td><td>' + esc(PRODUCT[p.product] || p.product) +
          '</td><td class="num">' + p.received + '/' + p.file_count + '<br><span class="muted">' + mb(p.bytes) + '</span></td><td><span class="st st-' + esc(p.status) + '">' + esc(STATUS[p.status] || p.status) + '</span></td><td class="num">' + (p.quote ? AUD.format(p.quote) : '–') + '</td><td class="num">' + p.outputs + '</td></tr>';
      }).join('') : '<tr><td colspan="7" class="muted">No projects here yet. When someone uploads plans on the home page, they appear here.</td></tr>') + '</tbody></table></div></div>';
  }
  root.addEventListener('click', function (e) {
    var f = e.target.closest('[data-f]'); if (f) { filter = f.dataset.f; renderList(); return; }
    if (e.target.closest('#pj-refresh')) { load(); return; }
    var r = e.target.closest('.pj-row'); if (r) open(r.dataset.id);
  });
  root.addEventListener('keydown', function (e) { var r = e.target.closest('.pj-row'); if (r && e.key === 'Enter') open(r.dataset.id); });

  // ---------------------------------------------------------------- detail
  function open(id) {
    api('/api/admin/projects/' + encodeURIComponent(id)).then(function (d) { current = d; history.replaceState(null, '', '#project=' + id); renderDetail(); })
      .catch(function (e) { toast(e.message); });
  }
  function back() { current = null; history.replaceState(null, '', location.pathname); load(); }
  function renderDetail() {
    var d = current, p = d.project;
    root.innerHTML = '<p><button type="button" class="btn btn-quiet btn-sm" id="pj-back">← All projects</button></p>' +
      '<div class="pj-detail">' +
      '<section class="panel"><h2>' + esc(p.name) + '</h2><p class="muted">' + esc(PRODUCT[p.product] || p.product) + ' · received ' + esc(TIME.format(new Date(p.created_at))) + ' · ' + esc(p.country || '') + '</p>' +
        '<p><a href="mailto:' + esc(p.email) + '">' + esc(p.email) + '</a>' + (p.phone ? ' · ' + esc(p.phone) : '') + (p.postcode ? ' · ' + esc(p.postcode) : '') + '</p>' +
        '<div class="linkrow"><input readonly value="' + esc(p.link) + '" aria-label="Customer link"><button type="button" class="btn btn-secondary btn-sm" id="pj-copy">Copy customer link</button><a class="btn btn-quiet btn-sm" target="_blank" rel="noopener" href="' + esc(p.link) + '">Open as customer</a></div>' +
        (d.attempts.length ? '<p class="muted">Order attempts: ' + d.attempts.map(function (a) { return AUD.format(a.value) + ' ' + TIME.format(new Date(a.created_at)) + (a.reserved_at ? ' (reserved ' + esc(a.reference) + ')' : ''); }).join('; ') + '</p>' : '') +
      '</section>' +

      '<section class="panel"><h2>Customer files</h2>' + (d.uploads.length ? '<ul class="flist">' + d.uploads.map(function (f) {
          return '<li><span class="fname">' + esc(f.name) + '</span><span class="muted">' + mb(f.size) + (f.uploaded_at ? '' : ' · not received') + '</span>' + (f.uploaded_at ? '<button type="button" class="btn btn-secondary btn-sm" data-dl="' + f.id + '" data-name="' + esc(f.name) + '">Download</button>' : '') + '</li>';
        }).join('') + '</ul><p><button type="button" class="btn btn-quiet btn-sm" id="dl-all">Download all</button> <button type="button" class="btn btn-quiet btn-sm danger" id="del-uploads">Delete customer files</button></p>' : '<p class="muted">Deleted, or none received.</p>') +
        '<h3>Messages</h3><div class="msgs">' + (d.messages.length ? d.messages.map(function (m) { return '<div class="m ' + (m.author === 'us' ? 'us' : '') + '"><span class="muted">' + (m.author === 'us' ? 'Us' : 'Customer') + ' · ' + esc(TIME.format(new Date(m.created_at))) + '</span><p>' + esc(m.text) + '</p></div>'; }).join('') : '<p class="muted">None.</p>') + '</div>' +
      '</section>' +

      '<section class="panel"><h2>Our outputs</h2><p class="muted">Upload <b>lego.json</b> (Advanced model), <b>lego-intermediate.json</b> and <b>lego-basic.json</b> (the simpler builds), <b>tier-*.jpg</b> thumbnails, <b>preview images</b> and <b>instruction PDFs</b> (basic-*.pdf and intermediate-*.pdf for those builds; others are Advanced). A file with the same name replaces the old one.</p>' +
        (d.outputs.length ? '<ul class="flist">' + d.outputs.map(function (f) { return '<li><span class="fname">' + esc(f.name) + '</span><span class="muted">' + mb(f.size) + '</span><button type="button" class="btn btn-secondary btn-sm" data-dl="' + f.id + '" data-name="' + esc(f.name) + '">Download</button><button type="button" class="btn btn-quiet btn-sm danger" data-del-out="' + esc(f.name) + '">Remove</button></li>'; }).join('') + '</ul>' : '<p class="muted">Nothing uploaded yet.</p>') +
        '<label class="btn btn-secondary" for="out-files">Upload outputs</label><input id="out-files" type="file" multiple hidden accept=".json,.png,.jpg,.jpeg,.webp,.pdf,.glb,.mp4,.webm"><span class="muted" id="out-progress"></span>' +
      '</section>' +

      '<section class="panel"><h2>Update the customer</h2><form id="pj-update" class="upd">' +
        '<label>Status <select name="status">' + Object.keys(STATUS).map(function (s) { return '<option value="' + s + '"' + (s === p.status ? ' selected' : '') + '>' + STATUS[s] + '</option>'; }).join('') + '</select></label>' +
        '<div class="wide"><h3>Builds and prices</h3>' + tierTable(p) + '</div>' +
        '<p class="wide muted">Parts list &amp; plans: ' + (p.unlocked_at ? '<b>' + esc(TIER[p.unlock_tier || 'advanced']) + ' unlocked</b> (' + (p.unlock_method === 'stripe' ? AUD.format(p.unlock_price) + ' paid' : p.unlock_price ? AUD.format(p.unlock_price) + ' paid' : 'given free') + ', ' + esc(TIME.format(new Date(p.unlocked_at))) + ')' : 'locked') + '. A build unlocks every cheaper build too.</p>' +
        '<label>Give plans free <select name="unlock"><option value="">(no change)</option>' + ['basic', 'intermediate', 'advanced'].map(function (t) { return '<option value="' + t + '">' + TIER[t] + ' and below</option>'; }).join('') + '<option value="lock">Lock again (remove access)</option></select></label>' +
        '<label>Pieces <input name="pieces" type="number" min="0" step="1" value="' + (p.pieces == null ? '' : p.pieces) + '"></label>' +
        '<label class="wide">Message to the customer (shown on their page) <textarea name="message" rows="4" placeholder="e.g. Your preview is ready. We guessed the back fence colour; tell us if it should be different."></textarea></label>' +
        '<label class="chk wide"><input type="checkbox" name="notify" checked> Email the customer about this update (needs email set up)</label>' +
        '<p class="wide"><button class="btn btn-primary" type="submit">Save update</button> <span class="muted" id="upd-status"></span></p>' +
      '</form></section></div>';
  }
  var TIER = { basic: 'Basic', intermediate: 'Intermediate', advanced: 'Advanced' };
  // the three builds: stats from the uploaded models, plans price (from pieces), kit price (worked out; override here)
  function tierTable(p) {
    var offers = p.offers || [], ov = p.kit_overrides || {};
    if (!offers.length) return '<p class="muted">No prices until a model is uploaded. scripts/run-job.sh uploads all three builds.</p>';
    return '<table class="tiers-adm"><thead><tr><th>Build</th><th class="num">Pieces</th><th class="num">Steps</th><th class="num">Parts est.</th><th class="num">Plans</th><th>Kit price (blank = worked out)</th></tr></thead><tbody>' +
      offers.map(function (o) {
        return '<tr><td>' + esc(o.title) + (o.unlocked ? ' <span class="st st-preview">unlocked</span>' : '') + (p.kit_tier === o.id ? ' <span class="st st-reserved">kit reserved</span>' : '') + '</td><td class="num">' + (o.pieces || 0).toLocaleString('en-AU') + '</td><td class="num">' + (o.steps || '–') + '</td><td class="num">' +
          (o.parts_low ? AUD.format(o.parts_low) + '–' + AUD.format(o.parts_high) : '–') + '</td><td class="num">' + AUD.format(o.plans_price) + '</td><td><input name="kit_' + o.id + '" type="number" min="0" step="1" style="width:9em" value="' + (ov[o.id] == null ? '' : ov[o.id]) + '" placeholder="' + (o.kit_price == null ? '' : o.kit_price) + '" aria-label="' + esc(o.title) + ' kit price"></td></tr>';
      }).join('') + '</tbody></table>' + (offers.length < 3 ? '<p class="muted">Only ' + offers.length + ' of 3 builds uploaded. Run <code>python pipeline/tiers.py out/</code> and upload lego-basic.json and lego-intermediate.json.</p>' : '');
  }
  function download(id, name) {
    return api('/api/admin/file?id=' + id).then(function (r) { return r.blob(); }).then(function (b) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    });
  }
  root.addEventListener('click', function (e) {
    if (!current) return;
    var t = e.target;
    if (t.closest('#pj-back')) return back();
    if (t.closest('#pj-copy')) { var i = root.querySelector('.linkrow input'); i.select(); try { navigator.clipboard.writeText(i.value); } catch (x) { document.execCommand('copy'); } toast('Customer link copied'); return; }
    var dl = t.closest('[data-dl]'); if (dl) { dl.disabled = true; download(dl.dataset.dl, dl.dataset.name).catch(function (x) { toast(x.message); }).then(function () { dl.disabled = false; }); return; }
    if (t.closest('#dl-all')) { current.uploads.filter(function (f) { return f.uploaded_at; }).reduce(function (s, f) { return s.then(function () { return download(f.id, f.name); }); }, Promise.resolve()).catch(function (x) { toast(x.message); }); return; }
    if (t.closest('#del-uploads')) {
      if (!window.confirm('Delete all of this customer’s uploaded files? This can’t be undone.')) return;
      api('/api/admin/projects/' + current.project.id, { method: 'DELETE' }).then(function (r) { toast(r.deleted + ' files deleted'); open(current.project.id); }).catch(function (x) { toast(x.message); });
      return;
    }
    var rm = t.closest('[data-del-out]');
    if (rm) { api('/api/admin/projects/' + current.project.id + '/output?name=' + encodeURIComponent(rm.dataset.delOut), { method: 'DELETE' }).then(function () { open(current.project.id); }).catch(function (x) { toast(x.message); }); }
  });
  root.addEventListener('change', function (e) {
    if (e.target.id !== 'out-files' || !current) return;
    var fl = Array.prototype.slice.call(e.target.files), prog = document.getElementById('out-progress'), id = current.project.id;
    fl.reduce(function (s, f, i) {
      return s.then(function () {
        prog.textContent = ' Uploading ' + (i + 1) + ' of ' + fl.length + ': ' + f.name + '…';
        return api('/api/admin/projects/' + id + '/output?name=' + encodeURIComponent(f.name), { method: 'PUT', body: f, headers: { 'Content-Type': f.type || 'application/octet-stream' } });
      });
    }, Promise.resolve()).then(function () { toast('Uploaded ' + fl.length + ' file' + (fl.length > 1 ? 's' : '')); open(id); }).catch(function (x) { prog.textContent = ' ' + x.message; });
  });
  root.addEventListener('submit', function (e) {
    if (e.target.id !== 'pj-update') return;
    e.preventDefault();
    var fd = new FormData(e.target), st = document.getElementById('upd-status');
    var body = { status: fd.get('status'), pieces: fd.get('pieces'), message: fd.get('message'), notify: !!fd.get('notify'), tier_quotes: {} };
    ['basic', 'intermediate', 'advanced'].forEach(function (t) { var v = fd.get('kit_' + t); if (v != null && v !== '') body.tier_quotes[t] = v; });
    var u = fd.get('unlock'); if (u === 'lock') body.unlock = false; else if (u) { body.unlock = true; body.unlock_tier = u; }
    st.textContent = 'Saving…';
    api('/api/admin/projects/' + current.project.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) {
        toast(body.notify ? (r.emailed ? 'Saved and emailed the customer' : 'Saved. Email is not set up, so send them the link yourself') : 'Saved');
        open(current.project.id);
      }).catch(function (x) { st.textContent = x.message; });
  });
  window.bkProjects = { load: load };
})();
