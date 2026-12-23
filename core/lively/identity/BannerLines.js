/**
 * lively.identity.BannerLines
 *
 * The default banner behind a profile, a room or a constellation that has no
 * image of its own. It replaced the earlier quilt-pattern banners, whose
 * module has been removed.
 *
 * A banner is a contour map drawn in six colours, always in the same order:
 * green, yellow, orange, red, purple, blue. Green is the lowest ground and
 * blue the highest, and every contour level is one whole colour (the height
 * range is cut into six equal bands, nothing is blended), with a heavier line
 * every fifth level. The map is generated from a seed string (a handle, a room
 * id, a DID) with the same xorshift128-from-charcodes generator identiconDataUrl
 * uses, so the same person always gets the same banner. The seed decides how
 * the ground runs; it does not decide the colours, because their order is the
 * design. The ground is noise with a slope, not hills, and a map with a nearly
 * round closed line is dropped for the next candidate of the same seed, so a
 * banner never has a circle in it. keo-server draws the same picture for a
 * published page (its lib/page.js); keep the two in step.
 *
 * It is drawn at the size of the morph it is applied to, not tiled, so the
 * lines are never cut by a tile edge and never scaled. The ground is made for
 * the morph's height (as wide as the design shape needs, 1240 for 168) and the
 * middle of it is shown, so a wider or narrower morph shows more or less of the
 * same banner.
 */

module('lively.identity.BannerLines')
  .requires('lively.morphic.HTML')
  .toRun(function () {

    lively.identity = lively.identity || {};

    // The six colours, in the order a banner uses them from the lowest ground
    // to the highest. They are the whole palette: a banner uses these six and
    // no others, and never reorders them. They start from the supplied swatch
    // (#78bd21 #ffc728 #ff661c #cf0f2b #b01cab #00a1de), nudged so that no line
    // is far stronger or fainter than the rest on the almost white ground: the
    // yellow is deeper (the swatch's yellow was about 1.5 to 1 against the
    // ground), and the red and purple are lighter (they were over 5 to 1).
    // Lightening them further turns the red into pink, so they stop at about
    // 4 to 1. The green is not the swatch's lime, which is too faint a line,
    // and not the cooler green of the Map pill (#2ea05a), which reads as blue
    // beside the blue: it sits at a hue of 120 degrees, midway between the
    // yellow and the blue.
    var COLORS = ['#27a327', '#e3a000', '#ff661c', '#ef2946', '#d822d2', '#00a1de'];
    // Almost white, with a hint of the accent, so a banner sits on a white
    // card without looking like a hole in it.
    var GROUND = '#fffafc';
    var TAU = Math.PI * 2;
    var LINE_WEIGHT = 1.4;
    var CELL = 3;

    // ─── seeded PRNG (same technique as PostCardUtils.js's identiconDataUrl) ──

    function _seededRnd(seedStr) {
      var seed = String(seedStr == null ? '?' : seedStr).toLowerCase();
      var rs = [0, 0, 0, 0];
      for (var i = 0; i < seed.length; i++) {
        rs[i % 4] = ((rs[i % 4] << 5) - rs[i % 4]) + seed.charCodeAt(i);
        rs[i % 4] |= 0;
      }
      function rnd() {
        var t = rs[0] ^ (rs[0] << 11);
        rs[0] = rs[1]; rs[1] = rs[2]; rs[2] = rs[3];
        rs[3] = (rs[3] ^ (rs[3] >> 19) ^ t ^ (t >> 8));
        return (rs[3] >>> 0) / ((1 << 31) >>> 0);
      }
      // A short seed leaves rs[1..3] at zero, so the first outputs stay
      // near-zero until the recurrence has spread bits through the state.
      // Everything below reads the very first draws (where the first hill is),
      // so warm up before handing it over.
      for (var w = 0; w < 24; w++) rnd();
      return rnd;
    }

    // ─── colour ─────────────────────────────────────────────────────────────

    // The colour for a position t (0..1) in the height range: the range is cut
    // into as many equal bands as there are colours, and each band is one whole
    // colour. There is no blending between neighbours: a level is always
    // exactly one of the six.
    function _band(t) {
      var n = COLORS.length;
      return COLORS[Math.min(n - 1, Math.floor(Math.max(0, Math.min(1, t)) * n))];
    }

    // ─── height field ───────────────────────────────────────────────────────
    //
    // The ground is gradient noise (a few octaves), stretched along a seeded
    // direction and bent by a double domain warp, plus a seeded slope across the
    // whole banner. The old ground was a sum of round gaussian hills, whose
    // contours are circles around every hill; this one is not, so most lines run
    // across the banner like the ground on a real map. The slope matters: without
    // it noise has a hill every few hundred pixels and the contour of a lone hill
    // is round whatever the noise.
    //
    // Even so, a closed line can come out round, so every candidate ground is
    // measured (see _pick): a ground with a nearly round closed line is dropped for
    // the next candidate of the same seed, in a fixed order, so a seed always gets
    // the same banner. The host draws the same picture for a published page
    // (keo-server lib/page.js); keep the two in step.

    var BANNER_W = 1240, BANNER_H = 168;   // the shape the banner is designed at; other heights scale it
    var MIN_LOOP = 40, MAX_ROUND = 0.7, MAX_TRIES = 24, TILT = 1.4;

    var GRADS = [];
    for (var gk = 0; gk < 16; gk++) GRADS.push([Math.cos(gk / 16 * TAU), Math.sin(gk / 16 * TAU)]);

    // 2D gradient noise (Perlin's): its permutation is made from the stream
    function _gradientNoise(r) {
      var perm = [], i;
      for (i = 0; i < 256; i++) perm.push(i);
      for (i = 255; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
      var P = new Uint8Array(512);
      for (i = 0; i < 512; i++) P[i] = perm[i & 255];
      function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
      function d(hx, hy, dx, dy) { var g = GRADS[P[P[hx] + hy] & 15]; return g[0] * dx + g[1] * dy; }
      return function (x, y) {
        var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
        var u = fade(xf), v = fade(yf);
        var a = d(X, Y, xf, yf), b = d(X + 1, Y, xf - 1, yf), c = d(X, Y + 1, xf, yf - 1), e = d(X + 1, Y + 1, xf - 1, yf - 1);
        var lo = a + u * (b - a), hi = c + u * (e - c);
        return lo + v * (hi - lo);
      };
    }

    // The height of candidate `attempt` of a seed, as a function of (x, y) in
    // pixels of a banner h high. Features are about 1.5 to 3.5 banner heights
    // across, longer along a seeded direction (tilted at most about 26 degrees
    // from the banner's length).
    function _heightField(seedStr, h, attempt) {
      var r = _seededRnd(String(seedStr) + '/contour/' + attempt);
      var n0 = _gradientNoise(r), n1 = _gradientNoise(r), n2 = _gradientNoise(r);
      var tilt = (r() - 0.5) * 0.9, co = Math.cos(tilt), si = Math.sin(tilt);
      var ox = r() * 1000, oy = r() * 1000;
      var Lx = h * (2.4 + r() * 1.2), Ly = h * (1.5 + r() * 0.9);
      var warpL = h * (2.5 + r() * 1.5), warpA = h * (0.9 + r() * 0.7);
      // the slope runs one way or the other, skewed by up to 1.5 heights across the width
      var sign = r() < 0.5 ? 1 : -1, skew = (r() - 0.5) * 3, W = h * (BANNER_W / BANNER_H);
      return function (x, y) {
        var X = x + warpA * n1(x / warpL + ox, y / warpL + oy), Y = y + warpA * n2(x / warpL - oy, y / warpL + ox);
        var u = X * co + Y * si, v = -X * si + Y * co;
        return TILT * sign * (y / h + skew * (x / W - 0.5)) +
          n0(u / Lx + ox, v / Ly + oy) +
          0.5 * n0(u / (Lx * 0.47) + oy, v / (Ly * 0.47) + ox) +
          0.22 * n0(u / (Lx * 0.21) + ox * 2, v / (Ly * 0.21) + oy * 2);
      };
    }

    function _sample(w, h, fn) {
      var cols = Math.ceil(w / CELL) + 2, rows = Math.ceil(h / CELL) + 2;
      var f = new Float32Array(cols * rows), lo = Infinity, hi = -Infinity;
      for (var j = 0; j < rows; j++) {
        for (var i = 0; i < cols; i++) {
          var v = fn(i * CELL, j * CELL);
          f[j * cols + i] = v;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
      return { f: f, cols: cols, rows: rows, lo: lo, hi: hi };
    }

    // ─── contour tracing (marching squares) ────────────────────────────────
    // Corner bits: top-left 8, top-right 4, bottom-right 2, bottom-left 1 (set
    // when the corner is above the level). Cell edges: 0 top, 1 right, 2
    // bottom, 3 left. Each entry lists pairs of edges a line segment joins; the
    // two saddle cases (5 and 10) are drawn as two separate segments. Every cell
    // edge has one number, the same from either cell that shares it, so the
    // segments are joined exactly into lines, and a line that comes back to its
    // start is a closed one.
    var CASES = {
      1: [3, 2], 2: [2, 1], 3: [3, 1], 4: [0, 1], 5: [0, 1, 3, 2], 6: [0, 2], 7: [3, 0],
      8: [3, 0], 9: [0, 2], 10: [3, 0, 2, 1], 11: [0, 1], 12: [3, 1], 13: [2, 1], 14: [3, 2]
    };

    // -> [{ pts: [[x, y], ...], closed }]
    function _contourLines(F, lv) {
      var cols = F.cols, rows = F.rows, f = F.f, vBase = cols * rows;
      var segs = [], at = {}, pt = {};
      function link(id, s) { if (at[id]) at[id].push(s); else at[id] = [s]; }
      for (var j = 0; j < rows - 1; j++) {
        for (var i = 0; i < cols - 1; i++) {
          var tl = f[j * cols + i], tr = f[j * cols + i + 1];
          var br = f[(j + 1) * cols + i + 1], bl = f[(j + 1) * cols + i];
          var cs = (tl > lv ? 8 : 0) | (tr > lv ? 4 : 0) | (br > lv ? 2 : 0) | (bl > lv ? 1 : 0);
          if (cs === 0 || cs === 15) continue;
          var x0 = i * CELL, y0 = j * CELL;
          var ids = [j * cols + i, vBase + j * cols + i + 1, (j + 1) * cols + i, vBase + j * cols + i];
          var E = [
            [x0 + CELL * (lv - tl) / (tr - tl), y0],
            [x0 + CELL, y0 + CELL * (lv - tr) / (br - tr)],
            [x0 + CELL * (lv - bl) / (br - bl), y0 + CELL],
            [x0, y0 + CELL * (lv - tl) / (bl - tl)]
          ];
          var pr = CASES[cs];
          for (var s = 0; s < pr.length; s += 2) {
            var a = ids[pr[s]], b = ids[pr[s + 1]], k = segs.length;
            segs.push([a, b]); pt[a] = E[pr[s]]; pt[b] = E[pr[s + 1]]; link(a, k); link(b, k);
          }
        }
      }
      var used = new Uint8Array(segs.length), out = [];
      function next(cur) {
        var l = at[cur];
        if (!l) return -1;
        for (var q = 0; q < l.length; q++) if (!used[l[q]]) return l[q];
        return -1;
      }
      for (var k0 = 0; k0 < segs.length; k0++) {
        if (used[k0]) continue;
        used[k0] = 1;
        var chain = [segs[k0][0], segs[k0][1]], closed = false, cur, kk;
        for (;;) {                                  // forward from the end
          cur = chain[chain.length - 1]; kk = next(cur);
          if (kk < 0) break;
          used[kk] = 1;
          var nx = segs[kk][0] === cur ? segs[kk][1] : segs[kk][0];
          chain.push(nx);
          if (nx === chain[0]) { closed = true; break; }
        }
        if (!closed) {
          for (;;) {                                // then backward from the start
            cur = chain[0]; kk = next(cur);
            if (kk < 0) break;
            used[kk] = 1;
            chain.unshift(segs[kk][0] === cur ? segs[kk][1] : segs[kk][0]);
          }
        }
        out.push({ pts: chain.map(function (id) { return pt[id]; }), closed: closed });
      }
      return out;
    }

    // Length of a closed line and its circularity, 4 pi area / length squared (1 for a
    // circle, about 0.84 for an ellipse twice as long as wide, 0.7 for three times).
    function _shape(pts) {
      var A = 0, P = 0, n = pts.length - 1;            // the last point repeats the first
      for (var i = 0; i < n; i++) {
        var a = pts[i], b = pts[i + 1];
        A += a[0] * b[1] - b[0] * a[1];
        P += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      A = Math.abs(A) / 2;
      return { length: P, round: P > 0 ? 4 * Math.PI * A / (P * P) : 0 };
    }

    // One candidate: the lines of every level (tiny closed lines left out, they
    // read as dots) and the roundest closed line there is (0 when none).
    function _candidate(seedStr, w, h, attempt) {
      var F = _sample(w, h, _heightField(seedStr, h, attempt));
      var levels = h > 100 ? 34 : 22, strokes = [], worst = 0;
      for (var L = 1; L <= levels; L++) {
        var lv = F.lo + (F.hi - F.lo) * L / (levels + 1), index = L % 5 === 0, lines = [];
        var all = _contourLines(F, lv);
        for (var q = 0; q < all.length; q++) {
          var ln = all[q];
          if (ln.closed) {
            var sh = _shape(ln.pts);
            if (sh.length < MIN_LOOP) continue;
            if (sh.round > worst) worst = sh.round;
          }
          lines.push(ln);
        }
        strokes.push({ color: _band(L / (levels + 1)), alpha: index ? 1 : 0.7, weight: index ? LINE_WEIGHT * 1.5 : LINE_WEIGHT * 0.7, lines: lines });
      }
      return { strokes: strokes, worst: worst };
    }

    // The map of a seed: the first candidate with no round closed line, else the
    // one whose roundest line is least round. Made once per seed and size and kept.
    var _maps = {}, _mapKeys = [], MAP_MAX = 24;
    function _pick(seedStr, w, h) {
      var key = String(seedStr).toLowerCase() + '|' + w + 'x' + h;
      if (_maps[key]) return _maps[key];
      var best = null;
      for (var a = 0; a < MAX_TRIES; a++) {
        var c = _candidate(seedStr, w, h, a);
        if (c.worst <= MAX_ROUND) { best = c; break; }
        if (!best || c.worst < best.worst) best = c;
      }
      _maps[key] = best;
      _mapKeys.push(key);
      if (_mapKeys.length > MAP_MAX) delete _maps[_mapKeys.shift()];
      return best;
    }

    // ─── drawing ────────────────────────────────────────────────────────────

    // Draws the banner for a seed onto a w x h area of ctx (already scaled to
    // css pixels). The picture is made as wide as the design shape needs for
    // this height (1240 for 168) and the middle of it is shown, so at the
    // hero's size it is the same picture the host draws for a published page.
    function _draw(ctx, w, h, seedStr) {
      var mw = Math.max(w, Math.round(h * BANNER_W / BANNER_H));
      var map = _pick(seedStr, mw, h);

      ctx.fillStyle = GROUND;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(-(mw - w) / 2, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var s = 0; s < map.strokes.length; s++) {
        var st = map.strokes[s];
        if (!st.lines.length) continue;
        ctx.beginPath();
        for (var q = 0; q < st.lines.length; q++) {
          var ln = st.lines[q], p = ln.pts;
          ctx.moveTo(p[0][0], p[0][1]);
          for (var i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
          if (ln.closed) ctx.closePath();
        }
        ctx.strokeStyle = st.color;
        ctx.globalAlpha = st.alpha;
        ctx.lineWidth = st.weight;
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // ─── caching + public API ───────────────────────────────────────────────

    // A banner is drawn once per (seed, size) and the data URL reused: a list
    // of rooms or profiles asks for the same few again on every refresh.
    var _cache = {}, _cacheKeys = [], CACHE_MAX = 24;

    function bannerDataUrl(seedStr, width, height) {
      var w = Math.max(20, Math.round(width)), h = Math.max(20, Math.round(height));
      var dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
      var key = String(seedStr).toLowerCase() + '|' + w + 'x' + h + '@' + dpr;
      if (_cache[key]) return _cache[key];
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      // Kept in main memory: this canvas is only ever read back (toDataURL). Left to the browser it may live with the graphics process,
      // and a read then held the page for up to 135 ms (about 230 ms for the five made while the world was entering, headless); in main memory the five took about 15.
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      _draw(ctx, w, h, seedStr);
      var url = canvas.toDataURL();
      _cache[key] = url;
      _cacheKeys.push(key);
      if (_cacheKeys.length > CACHE_MAX) delete _cache[_cacheKeys.shift()];
      return url;
    }

    // The fill is cover-fitted, so a banner whose morph is resized a little
    // later still fills it; it is not meant to be stretched far.
    function bannerFillForSeed(seedStr, width, height) {
      var bg = GROUND + ' url("' + bannerDataUrl(seedStr, width, height) + '") center / cover no-repeat';
      return new lively.morphic.CSS.Fill(bg);
    }

    // Paints the banner for a seed onto a morph, at the morph's current size.
    // Call it after the morph has its final extent.
    function applyBannerBackground(morph, seedStr) {
      var ext = morph.getExtent();
      var fill = bannerFillForSeed(seedStr, ext.x, ext.y);
      morph.applyStyle({ fill: fill, borderWidth: 0 });
      // Defensive DOM-write fallback: applyStyle({fill:...}) can silently
      // fail to reach the DOM on an already-rendered morph (see CLAUDE.md).
      var node = morph.renderContext && morph.renderContext().shapeNode;
      if (node) node.style.background = fill.cssBackgroundString;
      return fill;
    }

    lively.identity.bannerLines = {
      applyBannerBackground: applyBannerBackground,
      bannerFillForSeed: bannerFillForSeed,
      bannerDataUrl: bannerDataUrl
    };

  });
