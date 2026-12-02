/* Brick My Cat: coat -> LEGO set matching. No dependencies; works in browser and Node. */
(function (root) {
  'use strict';

  // LEGO colours likely to appear in cat-like builds (name, sRGB hex).
  var PALETTE = [
    ['Black', '#1b2a34'], ['White', '#f4f4f4'], ['Light Bluish Gray', '#a0a5a9'],
    ['Dark Bluish Gray', '#6c6e68'], ['Tan', '#d9bb7b'], ['Dark Tan', '#958a73'],
    ['Reddish Brown', '#582a12'], ['Dark Brown', '#352100'], ['Medium Nougat', '#aa7d55'],
    ['Nougat', '#cc8e69'], ['Orange', '#fe8a18'], ['Dark Orange', '#a95500'],
    ['Light Nougat', '#f6d7b3'], ['Dark Red', '#720e0f']
  ];

  function hex2rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  function lin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function rgb2lab(rgb) {
    var r = lin(rgb[0]), g = lin(rgb[1]), b = lin(rgb[2]);
    var x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
    var y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    var z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
    function f(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
    var fx = f(x), fy = f(y), fz = f(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  function dist(a, b) {
    var d0 = a[0] - b[0], d1 = a[1] - b[1], d2 = a[2] - b[2];
    return Math.sqrt(d0 * d0 + d1 * d1 + d2 * d2);
  }

  var PAL = PALETTE.map(function (p) { return { name: p[0], hex: p[1], lab: rgb2lab(hex2rgb(p[1])) }; });
  var PAL_BY_NAME = {};
  PAL.forEach(function (p) { PAL_BY_NAME[p.name] = p; });

  function nearestBrick(lab) {
    var best = null, bd = 1e9;
    PAL.forEach(function (p) { var d = dist(lab, p.lab); if (d < bd) { bd = d; best = p; } });
    return best;
  }

  // pixels: Uint8 RGBA array of a w*h image. Returns {colours:[{name,hex,share}], pattern}.
  // Pixels are weighted towards the centre (where the cat usually is) and near-white/very bright
  // low-chroma background is not special-cased: white cats exist. k-means in Lab, k = 4.
  function analyseCoat(pixels, w, h) {
    var pts = [], wts = [], lum = new Float32Array(w * h);
    var cx = (w - 1) / 2, cy = (h - 1) / 2;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var i = (y * w + x) * 4;
        if (pixels[i + 3] < 128) continue;
        var lab = rgb2lab([pixels[i], pixels[i + 1], pixels[i + 2]]);
        lum[y * w + x] = lab[0];
        var dx = (x - cx) / (w / 2), dy = (y - cy) / (h / 2);
        var wt = Math.max(0.05, 1 - (dx * dx + dy * dy)); // centre weighted
        pts.push(lab); wts.push(wt);
      }
    }
    if (!pts.length) return { colours: [], pattern: 'solid' };

    var K = 4, cents = [];
    // deterministic init: spread across lightness
    var sorted = pts.map(function (p, idx) { return idx; }).sort(function (a, b) { return pts[a][0] - pts[b][0]; });
    for (var k = 0; k < K; k++) cents.push(pts[sorted[Math.floor((k + 0.5) / K * sorted.length)]].slice());
    var assign = new Int32Array(pts.length);
    for (var it = 0; it < 12; it++) {
      var sum = cents.map(function () { return [0, 0, 0, 0]; });
      for (var n = 0; n < pts.length; n++) {
        var bi = 0, bd = 1e9;
        for (var c = 0; c < K; c++) { var d = dist(pts[n], cents[c]); if (d < bd) { bd = d; bi = c; } }
        assign[n] = bi;
        var s = sum[bi], ww = wts[n];
        s[0] += pts[n][0] * ww; s[1] += pts[n][1] * ww; s[2] += pts[n][2] * ww; s[3] += ww;
      }
      for (var c2 = 0; c2 < K; c2++) if (sum[c2][3] > 0) cents[c2] = [sum[c2][0] / sum[c2][3], sum[c2][1] / sum[c2][3], sum[c2][2] / sum[c2][3]];
    }
    var total = 0, share = [0, 0, 0, 0];
    for (var m = 0; m < pts.length; m++) { share[assign[m]] += wts[m]; total += wts[m]; }

    // Merge clusters that land on the same LEGO colour.
    var merged = {};
    for (var q = 0; q < K; q++) {
      if (!share[q]) continue;
      var brick = nearestBrick(cents[q]);
      merged[brick.name] = (merged[brick.name] || 0) + share[q] / total;
    }
    var colours = Object.keys(merged).map(function (nm) { return { name: nm, hex: PAL_BY_NAME[nm].hex, share: merged[nm] }; })
      .filter(function (c) { return c.share >= 0.05; })
      .sort(function (a, b) { return b.share - a.share; });
    var s2 = colours.reduce(function (a, c) { return a + c.share; }, 0);
    colours.forEach(function (c) { c.share /= s2; });

    return { colours: colours, pattern: patternOf(assign, w, h, pixels, colours.length) };
  }

  // Pattern from how often neighbouring pixels change cluster: stripy/patchy coats change a lot.
  function patternOf(assign, w, h, pixels, nColours) {
    if (nColours <= 1) return 'solid';
    var idx = 0, changes = 0, pairs = 0, grid = new Int32Array(w * h).fill(-1);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) { if (pixels[(y * w + x) * 4 + 3] >= 128) grid[y * w + x] = assign[idx++]; }
    for (var yy = 0; yy < h - 1; yy++) for (var xx = 0; xx < w - 1; xx++) {
      var a = grid[yy * w + xx], r = grid[yy * w + xx + 1], d = grid[(yy + 1) * w + xx];
      if (a < 0) continue;
      if (r >= 0) { pairs++; if (a !== r) changes++; }
      if (d >= 0) { pairs++; if (a !== d) changes++; }
    }
    var rate = pairs ? changes / pairs : 0;
    if (rate > 0.12) return 'striped';
    if (rate > 0.04) return 'patched';
    return 'solid';
  }

  // Symmetric colour distance: how well the set's colours cover the cat's, and vice versa.
  function score(coat, set) {
    var setCols = set.colours.map(function (c) { return { lab: PAL_BY_NAME[c.name].lab, share: c.share }; });
    function one(from, to) {
      var t = 0;
      from.forEach(function (f) {
        var bd = 1e9; to.forEach(function (g) { var d = dist(f.lab, g.lab); if (d < bd) bd = d; });
        t += f.share * bd;
      });
      return t;
    }
    var catCols = coat.colours.map(function (c) { return { lab: PAL_BY_NAME[c.name].lab, share: c.share }; });
    var d = (one(catCols, setCols) * 0.65 + one(setCols, catCols) * 0.35);
    var colourScore = Math.max(0, 1 - d / 60);
    var patternScore = coat.pattern === set.pattern ? 1 : (coat.pattern === 'solid' || set.pattern === 'solid') ? 0.4 : 0.7;
    return Math.round((colourScore * 0.85 + patternScore * 0.15) * 100);
  }

  function matchSets(coat, sets, n) {
    return sets.map(function (s) { return { set: s, score: score(coat, s) }; })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, n || 3);
  }

  var api = { PALETTE: PAL, analyseCoat: analyseCoat, matchSets: matchSets, score: score };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CatMatch = api;
})(typeof self !== 'undefined' ? self : this);
