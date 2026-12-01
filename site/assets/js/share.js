/* Share buttons: BMHShare.bar(container, {url, title, text}). Native share sheet where available, plus
   WhatsApp, Facebook, X, email and copy-link everywhere. */
(function () {
  var css = '.bmh-share{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0}.bmh-share b{font:600 13px system-ui,sans-serif;opacity:.75;margin-right:2px}' +
    '.bmh-share a,.bmh-share button{font:600 13px/1 system-ui,sans-serif;padding:9px 13px;border-radius:999px;border:1px solid rgba(127,127,127,.4);background:rgba(127,127,127,.12);color:inherit;text-decoration:none;cursor:pointer}' +
    '.bmh-share a:hover,.bmh-share button:hover{background:rgba(127,127,127,.28)}';
  function bar(box, o) {
    if (!document.getElementById('bmh-share-css')) { var st = document.createElement('style'); st.id = 'bmh-share-css'; st.textContent = css; document.head.appendChild(st); }
    var url = o.url, title = o.title || 'My home in bricks', text = o.text || title + ' - explore it in 3D';
    var u = encodeURIComponent(url), t = encodeURIComponent(text);
    var wrap = document.createElement('div'); wrap.className = 'bmh-share'; wrap.setAttribute('role', 'group'); wrap.setAttribute('aria-label', 'Share this model');
    wrap.innerHTML = '<b>Share</b>';
    function link(label, href, track) { var a = document.createElement('a'); a.textContent = label; a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.dataset.track = 'share_' + track; wrap.appendChild(a); }
    if (navigator.share) { var n = document.createElement('button'); n.type = 'button'; n.textContent = 'Share…'; n.dataset.track = 'share_native';
      n.onclick = function () { navigator.share({ title: title, text: text, url: url }).catch(function () {}); }; wrap.appendChild(n); }
    link('WhatsApp', 'https://wa.me/?text=' + t + '%20' + u, 'whatsapp');
    link('Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + u, 'facebook');
    link('X', 'https://twitter.com/intent/tweet?text=' + t + '&url=' + u, 'x');
    link('Email', 'mailto:?subject=' + encodeURIComponent(title + ' in bricks') + '&body=' + t + '%0A%0A' + u, 'email');
    var c = document.createElement('button'); c.type = 'button'; c.textContent = 'Copy link'; c.dataset.track = 'share_copy';
    c.onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { c.textContent = 'Copied ✓'; setTimeout(function () { c.textContent = 'Copy link'; }, 2000); }, function () { window.prompt('Copy this link', url); }); };
    wrap.appendChild(c); box.appendChild(wrap); return wrap;
  }
  window.BMHShare = { bar: bar };
})();
