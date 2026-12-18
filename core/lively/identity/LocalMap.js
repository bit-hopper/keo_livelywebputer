/**
 * lively.identity.LocalMap
 *
 * The "lofi social map" — a geographic map (OpenStreetMap tiles via
 * Leaflet) showing small postcard icons for public postcards near the
 * *viewer's own* location, requested at runtime via the browser Geolocation
 * API. A separate, additive section on the welcome page (see
 * IdentityServer.js's GET /welcome.html handler) — it does not replace or
 * touch ConstellationCanvas.js's arbitrary x/y postcard-placement canvas.
 *
 * Privacy model: every postcard's `state.location` is already a floored
 * Plus Code (<=6 significant digits, ~5.5km x 5.5km cell — see
 * PostCardUtils.js's encodeLocation and the server-side enforcement in
 * PlusCode.js/IdentityServer.js's PUT handler) by the time it ever reaches
 * this module. Decoding it gives that cell's *center*, never a poster's
 * real position — every postcard sharing a cell decodes to the identical
 * point. That's the intended behavior, not a bug to work around.
 *
 * This module manages a plain `<div>` directly via DOM/Leaflet, mounted
 * inside `$world.renderContext().originNode` rather than as a full morph
 * (see IdentityServer.js's onStartWorld hook) — consistent with how
 * PostCardEditor.js/PostCardView.js already mix plain-DOM content
 * (ProseMirror) alongside morphic structures. originNode specifically,
 * confirmed live the hard way: document.body directly puts this div above
 * the entire morph tree (DOM order, both position+z-index:auto); so does
 * renderContext().morphNode ($world's own *outer* wrapper — every morph
 * gets a same-classed "morphNode" wrapper, it's a reused CSS class, not a
 * unique element) and renderContext().shapeNode (the World's visual
 * content box, one level further in) — both still leave this div a
 * sibling of the *entire* submorph tree as one unit, not of the
 * individual morphs/dialogs within it. originNode is the one shared
 * container each individual morph's own wrapper actually lands in, so
 * mounting here makes this div a true sibling of e.g. a dialog's wrapper —
 * normal DOM-order stacking then puts anything opened after boot
 * (essentially every window/dialog) on top of it correctly.
 *
 * Two modes. The default (above) asks for a location when it starts and draws
 * OpenStreetMap tiles, which are fetched from a public tile server. The
 * OFFLINE VECTOR mode, chosen with options.vector, draws the land itself from
 * outline files that ship with the page, so it asks nobody for pictures,
 * needs no location to show a map and sends nothing anywhere (see
 * makeVectorBase below for the files and their format). It asks for the
 * location only when the person presses its "Near me" button, and keeps the
 * position on the screen: the callback options.vector.onLocated gets the
 * rough Plus Code (~5.5 km), never the exact position.
 *
 * Postcards on the offline map: no source is wired yet. Where they come from
 * later (a person's mailbox, a constellation's log) is for that code to
 * decide; whatever it reads, it hands the list to setPostcards(list) in the
 * shape _placeMarkers reads, and the map draws one marker per postcard at its
 * floored cell. The map never fetches postcards itself in this mode.
 *
 * Entry point: lively.identity.LocalMap.open(containerEl, options)
 *   options.vector = { base, center, zoom, minZoom, maxZoom, style,
 *                      attribution, nearLabel, onLocated }   (all optional)
 */

module("lively.identity.LocalMap")
  .requires(
    "lively.identity.DID",
    "lively.identity.PostCardUtils",
    "lively.identity.PostCardView",
  )
  .toRun(function () {

    // Small deterministic ring offset (not random — must stay stable across
    // re-renders) for markers that share one coarse cell, so they don't
    // stack exactly on top of each other. ~60-70m at mid-latitudes, small
    // enough to stay well inside the ~5.5km cell it's disambiguating within.
    var SAME_CELL_OFFSET_DEG = 0.0006;

    var POSTCARD_MARKER_HTML =
      '<div style="width:24px;height:24px;display:flex;align-items:center;' +
      'justify-content:center;background:#fff;border:2px solid #d33;' +
      'border-radius:50%;box-shadow:0 1px 4px rgba(0,0,0,0.3);' +
      'font-size:12px;line-height:1;">✉️</div>';

    var NEAR_ME_MARKER_HTML =
      '<div style="width:16px;height:16px;border-radius:50%;background:#ff5ca8;' +
      'border:3px solid #fff;box-shadow:0 0 0 2px rgba(255,92,168,0.45),0 1px 4px rgba(0,0,0,0.4);' +
      'box-sizing:border-box;"></div>';

    // ─── the offline base map: a canvas under Leaflet's panes ───────────────────
    //
    // What it draws, from files of the package (default folder landing/map/;
    // plain scripts, because the world frame is sandboxed and a script tag
    // works there where a fetch would not; each file adds one member to
    // window.KeoMap):
    //   map-a.js .. map-c.js  the land as rings, three levels of detail for
    //                         zoom 3-4, 5-6 and 7 and up (KeoMap.a, .b, .c = { q, r })
    //   map-places.js         the world's populated places (KeoMap.places =
    //                         [name, lng*1000, lat*1000, population in thousands,
    //                          min_zoom*10, capital])
    //   map-bay.js            a finer coast and the towns of one box
    //                         (KeoMap.bay = { q, box, r, p }), used from zoom 7
    //                         inside that box only
    // A ring is [x0, y0, dx, dy, dx, dy, ...]: whole numbers of 1/q degree,
    // each step relative to the one before. Rings are filled with the non-zero
    // rule. extension/make-map-data.js in the keo repository writes the files.
    // The coarse outlines are wrong in detail at any zoom larger than they are
    // made for and must not be used for anything but drawing.
    //
    // Why a canvas of our own and not Leaflet layers: a quarter of a million
    // points are redrawn at every step of a drag; one canvas path with a cull
    // by each ring's box and a skip of points less than a pixel apart does that
    // without a layer object per ring. The canvas is the first child of the
    // map's container, so every Leaflet pane (markers, popups) and control is
    // drawn over it. The map is made with no zoom animation, so a redraw after
    // each change of view is all there is. Only the public Leaflet API is used.
    var VECTOR_DEFAULT_STYLE = {
      sea: '#0a1a38', land: '#18305e', border: 'rgba(150,190,255,0.40)', coast: 'rgba(170,205,255,0.55)',
      dot: '#e6eeff', label: '#dde7ff', halo: 'rgba(6,14,31,0.85)', font: '15px Jost, system-ui, sans-serif',
    };

    function vectorLoadScript(src, done) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { done(true); };
      s.onerror = function () { done(false); };
      document.head.appendChild(s);
    }

    function vectorMx(lng) { return (lng + 180) / 360; }
    function vectorMy(lat) {
      var l = Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180;
      return 0.5 - Math.log(Math.tan(Math.PI / 4 + l / 2)) / (2 * Math.PI);
    }

    // rings of a file -> the Web Mercator position (0..1 over the whole world)
    // of each point, and the ring's box
    function vectorDecode(def) {
      var q = def.q, out = [];
      for (var i = 0; i < def.r.length; i++) {
        var f = def.r[i], n = f.length / 2, mx = new Float64Array(n), my = new Float64Array(n), cx = f[0], cy = f[1];
        mx[0] = vectorMx(cx / q); my[0] = vectorMy(cy / q);
        var x0 = mx[0], x1 = x0, y0 = my[0], y1 = y0;
        for (var k = 1; k < n; k++) {
          cx += f[2 * k]; cy += f[2 * k + 1];
          var x = vectorMx(cx / q), y = vectorMy(cy / q);
          mx[k] = x; my[k] = y;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
        out.push({ mx: mx, my: my, n: n, x0: x0, x1: x1, y0: y0, y1: y1 });
      }
      return out;
    }

    // Whether a place is drawn at a zoom: Natural Earth's own min_zoom, and
    // every capital and every city of two million people or more from zoom 3,
    // half a million from 4.5, a hundred thousand from 6.
    function vectorShows(p, z) {
      return p.mz <= z || (z >= 3 && (p.cap || p.pop >= 2e6)) || (z >= 4.5 && p.pop >= 5e5) || (z >= 6 && p.pop >= 1e5);
    }

    // map: the Leaflet map. opts: { base, style, onFail }.
    // Returns { schedule, setStyle, destroy }.
    function makeVectorBase(map, opts) {
      var base = opts.base || 'landing/map/', el = map.getContainer();
      var canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
      canvas.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;';
      canvas.setAttribute('aria-hidden', 'true');
      el.insertBefore(canvas, el.firstChild);
      var style = {}, k;
      for (k in VECTOR_DEFAULT_STYLE) style[k] = VECTOR_DEFAULT_STYLE[k];
      for (k in (opts.style || {})) style[k] = opts.style[k];
      el.style.background = style.sea;

      var tiers = {}, state = {}, placeList = null, bayRings = null, pending = false, dead = false;

      // starts loading a file once; state[name] is 'loading', 'done' or 'failed'
      function file(name) {
        if (state[name]) return;
        state[name] = 'loading';
        vectorLoadScript(base + name + '.js', function (ok) {
          state[name] = ok ? 'done' : 'failed';
          if (!ok && opts.onFail) opts.onFail(name);
          if (!dead) schedule();
        });
      }
      function tier(name, load) {
        if (tiers[name]) return tiers[name];
        var def = window.KeoMap && window.KeoMap[name];
        if (def) { tiers[name] = vectorDecode(def); return tiers[name]; }
        if (load) file('map-' + name);
        return null;
      }
      function bay() {
        if (bayRings) return bayRings;
        var def = window.KeoMap && window.KeoMap.bay;
        if (!def) return null;
        bayRings = {
          rings: vectorDecode(def), box: def.box, p: def.p,
          x0: vectorMx(def.box[0]), x1: vectorMx(def.box[2]), y0: vectorMy(def.box[3]), y1: vectorMy(def.box[1]),
        };
        return bayRings;
      }
      // The world's places, with the box's own towns in place of the world
      // list's inside that box; built once both files have answered.
      function places() {
        if (placeList) return placeList;
        if (state['map-places'] !== 'done' || state['map-bay'] === 'loading') return null;
        var b = state['map-bay'] === 'done' ? bay() : null, list = [], rows = (window.KeoMap && window.KeoMap.places) || [], i, r;
        for (i = 0; i < rows.length; i++) {
          r = rows[i];
          if (b && r[1] / 1000 >= b.box[0] && r[1] / 1000 <= b.box[2] && r[2] / 1000 >= b.box[1] && r[2] / 1000 <= b.box[3]) continue;
          list.push({ n: r[0], mx: vectorMx(r[1] / 1000), my: vectorMy(r[2] / 1000), pop: r[3] * 1000, mz: r[4] / 10, cap: r[5] === 1 });
        }
        if (b) for (i = 0; i < b.p.length; i++) {
          r = b.p[i];
          list.push({ n: r[0], mx: vectorMx(r[1] / 1000), my: vectorMy(r[2] / 1000), pop: r[4] * 100 || (r[3] ? 150000 : 20000), mz: r[3] ? 6 : 8, cap: false });
        }
        // the order places are tried in when they crowd: a capital is never
        // outranked by a village, a huge city beats a small capital
        function rank(p) { return p.cap ? Math.max(p.pop, 2.5e6) : p.pop; }
        list.sort(function (a, c) { return rank(c) - rank(a); });
        placeList = list;
        return list;
      }

      function ringsPath(rings, S, ox, oy, vx0, vx1, vy0, vy1) {
        ctx.beginPath();
        for (var i = 0; i < rings.length; i++) {
          var r = rings[i];
          if (r.x1 < vx0 || r.x0 > vx1 || r.y1 < vy0 || r.y0 > vy1) continue;
          if ((r.x1 - r.x0) * S < 0.8 && (r.y1 - r.y0) * S < 0.8) continue;
          var lx = 0, ly = 0;
          for (var j = 0; j < r.n; j++) {
            var X = r.mx[j] * S - ox, Y = r.my[j] * S - oy;
            if (j === 0) ctx.moveTo(X, Y);
            else {
              if (j < r.n - 1 && Math.abs(X - lx) < 0.6 && Math.abs(Y - ly) < 0.6) continue;
              ctx.lineTo(X, Y);
            }
            lx = X; ly = Y;
          }
          ctx.closePath();
        }
      }

      function draw() {
        if (dead) return;
        var size = map.getSize(), w = size.x, h = size.y, z = map.getZoom(), S = 256 * Math.pow(2, z);
        var pb = map.getPixelBounds(), ox = pb.min.x, oy = pb.min.y;
        // The page may draw this element scaled (a fixed composition fitted to
        // the window): draw at the size it shows at, so lines stay sharp.
        var rect = el.getBoundingClientRect(), sc = el.offsetWidth ? rect.width / el.offsetWidth : 1;
        var ratio = (window.devicePixelRatio || 1) * sc;
        var cw = Math.max(1, Math.round(w * ratio)), ch = Math.max(1, Math.round(h * ratio));
        if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
        canvas.style.width = w + 'px';
        canvas.style.height = h + 'px';
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.fillStyle = style.sea;
        ctx.fillRect(0, 0, w, h);
        var vx0 = ox / S, vx1 = (ox + w) / S, vy0 = oy / S, vy1 = (oy + h) / S;

        // The land: the level of detail for this zoom, or a coarser one that
        // has arrived while the right one is still being fetched.
        var want = z <= 4 ? 'a' : z <= 6 ? 'b' : 'c';
        var rings = tier(want, true) || (want === 'c' ? tier('b', false) : null) || tier('a', false);
        var bb = z >= 7 ? bay() : null;
        ctx.lineJoin = 'round';
        ctx.lineWidth = 1.2;
        if (rings) {
          ctx.save();
          if (bb) {
            // The world's land is not drawn inside the finer box, except for a
            // pixel of overlap so no hairline shows at its edge.
            var bx = bb.x0 * S - ox, by = bb.y0 * S - oy, bw = (bb.x1 - bb.x0) * S, bh = (bb.y1 - bb.y0) * S;
            ctx.beginPath();
            ctx.rect(-10, -10, w + 20, h + 20);
            ctx.rect(bx + 1, by + 1, bw - 2, bh - 2);
            ctx.clip('evenodd');
          }
          ringsPath(rings, S, ox, oy, vx0, vx1, vy0, vy1);
          ctx.fillStyle = style.land; ctx.fill();
          ctx.strokeStyle = style.border; ctx.stroke();
          ctx.restore();
        }
        if (bb) {
          var cx0 = bb.x0 * S - ox, cy0 = bb.y0 * S - oy, cw0 = (bb.x1 - bb.x0) * S, ch0 = (bb.y1 - bb.y0) * S;
          ctx.save();
          ctx.beginPath(); ctx.rect(cx0, cy0, cw0, ch0); ctx.clip();
          ringsPath(bb.rings, S, ox, oy, vx0, vx1, vy0, vy1);
          ctx.fillStyle = style.land; ctx.fill();
          ctx.restore();
          // The coast is stroked a little inside the box: each land shape is
          // closed along the box edge, and that edge is not a coast.
          ctx.save();
          ctx.beginPath(); ctx.rect(cx0 + 2, cy0 + 2, cw0 - 4, ch0 - 4); ctx.clip();
          ringsPath(bb.rings, S, ox, oy, vx0, vx1, vy0, vy1);
          ctx.strokeStyle = style.coast; ctx.stroke();
          ctx.restore();
        }

        // The places: a dot for every one that fits the zoom (a ring for a
        // capital), a name only where it finds room.
        var list = places();
        if (list) {
          var dots = [], names = [], marks = [], i, p;
          for (i = 0; i < list.length; i++) {
            p = list[i];
            if (p.mx < vx0 || p.mx > vx1 || p.my < vy0 || p.my > vy1 || !vectorShows(p, z)) continue;
            var X = p.mx * S - ox, Y = p.my * S - oy;
            if (X < 8 || X > w - 8 || Y < 8 || Y > h - 8) continue;
            var clash = false;
            for (var d = 0; d < dots.length; d++) {
              if (Math.abs(dots[d][0] - X) < 8 && Math.abs(dots[d][1] - Y) < 8) { clash = true; break; }
            }
            if (clash) continue;
            dots.push([X, Y]);
            marks.push({ p: p, X: X, Y: Y });
          }
          for (i = 0; i < marks.length; i++) {
            var m = marks[i];
            ctx.beginPath();
            ctx.arc(m.X, m.Y, m.p.cap ? 4.8 : 3.6, 0, 6.2832);
            if (m.p.cap) { ctx.lineWidth = 2.2; ctx.strokeStyle = style.dot; ctx.stroke(); }
            else { ctx.fillStyle = style.dot; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = style.halo; ctx.stroke(); }
          }
          ctx.font = style.font;
          ctx.textBaseline = 'alphabetic';
          for (i = 0; i < marks.length; i++) {
            var q = marks[i], tw = ctx.measureText(q.p.n).width;
            var r = { x0: q.X + 8, x1: q.X + 8 + tw + 2, y0: q.Y - 11, y1: q.Y + 8 }, hit = r.x1 > w - 4;
            for (var n = 0; n < names.length && !hit; n++) {
              var o = names[n];
              if (!(o.x1 < r.x0 || o.x0 > r.x1 || o.y1 < r.y0 || o.y0 > r.y1)) hit = true;
            }
            if (hit) continue;
            names.push(r);
            ctx.lineWidth = 4.2; ctx.strokeStyle = style.halo; ctx.strokeText(q.p.n, q.X + 8, q.Y + 5);
            ctx.fillStyle = style.label; ctx.fillText(q.p.n, q.X + 8, q.Y + 5);
          }
        }
      }

      function schedule() {
        if (pending || dead) return;
        pending = true;
        (window.requestAnimationFrame || window.setTimeout)(function () { pending = false; draw(); });
      }
      var events = 'move zoom resize viewreset moveend zoomend';
      map.on(events, schedule);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
      tier('a', true); file('map-places'); file('map-bay');
      schedule();
      return {
        schedule: schedule,
        setStyle: function (s) {
          for (var key in s) style[key] = s[key];
          el.style.background = style.sea;
          schedule();
        },
        destroy: function () {
          dead = true;
          map.off(events, schedule);
          if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        },
      };
    }

    Object.subclass("lively.identity.LocalMapController",

    'initializing', {
      initialize: function () {
        this._containerEl = null;
        this._mapEl       = null;
        this._fallbackEl  = null;
        this._map         = null;     // Leaflet map instance, created once
        this._markers     = {};       // objId -> L.Marker
        this._viewerCode  = null;     // this device's floored Plus Code
      },
    },

    // ─── boot / chrome ──────────────────────────────────────────────────────────

    'boot', {

      buildInto: function (containerEl, options) {
        this._containerEl = containerEl;
        this._vec = (options && options.vector) || null;   // set: the offline vector mode
        containerEl.className = 'lively-localmap';
        // Keeps this div (Leaflet map, fallback prompt, or whatever it's
        // showing at save time) out of the static preview HTML
        // Serialization.js embeds into a saved world for fast initial
        // paint — see ScriptingSupport.js's logoHTMLString.
        containerEl.setAttribute('data-lively-exclude-from-preview', 'true');
        // Explicit px width via clientWidth, not CSS `vw` — confirmed live
        // (matches IdentityServer.js's onStartWorld comment about
        // innerWidth/vw vs clientWidth on the mobile warning banner): on
        // any page with a vertical scrollbar, `100vw` resolves like
        // window.innerWidth (includes the scrollbar's own width) while
        // clientWidth/visualViewport.width exclude it. welcome.html is
        // tall enough to always have a scrollbar, so `calc(100vw - 48px)`
        // came out ~15px too wide, pushing this box's right edge under the
        // scrollbar while its left edge stayed at the real 24px margin —
        // the whole box read as shifted left relative to the actually
        // visible content area. clientWidth is the one that agrees with
        // what's really on screen.
        var vw = document.documentElement.clientWidth;
        containerEl.style.cssText = [
          // width kept explicit (computed, not just dropped in favor of
          // margin-only auto-width) — this container is appended inside
          // Lively's own World DOM node (IdentityServer.js's onStartWorld
          // hook — confirmed live that appending to document.body instead
          // stacks this div above the entire morph tree, blocking every
          // window/dialog), and that node reports 0 width itself (Lively
          // morphs are always explicitly sized, never rely on parent
          // auto-width). A `%`-based width would resolve against that 0
          // and collapse to nothing — confirmed live — so this computes an
          // explicit px width from clientWidth instead.
          //
          // top offset uses `top` (relative positioning), not margin-top:
          // this div ends up its parent's only in-flow child — a
          // first-in-flow-child's top margin collapses through a parent
          // with no border/padding on that edge instead of creating space
          // inside it, so margin-top here is a no-op on screen. `top`
          // isn't subject to margin collapse.
          //
          // z-index:0 (combined with position:relative just above) is
          // load-bearing, not decorative — confirmed live the hard way,
          // and only once a real Leaflet map (not just the pre-geolocation
          // placeholder) was actually active. position:absolute +
          // z-index:auto (this element's default without the line below)
          // does NOT establish a stacking context, so it doesn't contain
          // its own descendants' stacking — Leaflet's internal panes
          // (.leaflet-tile-pane, .leaflet-marker-pane, etc.) carry real
          // explicit z-index values (200-700) for their own internal
          // layering, and with nothing here to trap them, those values
          // escaped upward and competed directly against whatever the
          // *nearest actual* stacking-context-establishing ancestor's
          // other children were — including a dialog's own panel morph,
          // which Lively's global `.Morph{transform:translate(0,0)}` rule
          // (Main.js) puts at an effective z-index of ~0. 200-700 beats 0
          // regardless of DOM order, so every dialog rendered behind the
          // map the instant a real map (with its real panes) existed, even
          // though the originNode mount ordering (see the module doc
          // comment above) was otherwise correct. An explicit z-index here
          // gives this element its own stacking context, so every
          // Leaflet-internal z-index stays trapped inside it and can never
          // compete with anything outside again.
          'position:relative', 'top:100px', 'z-index:0', 'width:' + (vw - 48) + 'px', 'margin:24px', 'height:360px',
          'border-radius:10px', 'overflow:hidden',
          'box-shadow:0 4px 14px rgba(0,0,0,0.15)',
          'background:#eef0f2', 'font-family:sans-serif', 'box-sizing:border-box',
        ].join(';');

        var mapEl = document.createElement('div');
        mapEl.style.cssText = 'position:absolute;inset:0;';
        containerEl.appendChild(mapEl);
        this._mapEl = mapEl;

        this._buildFallback(containerEl);
        if (this._vec) this._startVector();
        else this._start();
      },

      // Shown until a viewer location is available (or in place of the map
      // if geolocation is denied/unavailable/errors) — never a silently
      // empty map, since there is intentionally no "list all public
      // postcards globally" endpoint to fall back to without a location.
      _buildFallback: function (containerEl) {
        var self = this;
        var fallback = document.createElement('div');
        fallback.style.cssText = [
          'position:absolute', 'inset:0', 'display:flex', 'flex-direction:column',
          'align-items:center', 'justify-content:center', 'gap:10px',
          'background:#eef0f2', 'color:#555', 'font-size:13px', 'text-align:center',
          'padding:16px', 'box-sizing:border-box',
        ].join(';');

        var msg = document.createElement('div');
        msg.textContent = 'Enable location to see postcards near you.';
        fallback.appendChild(msg);
        this._fallbackMsgEl = msg;

        var retryBtn = document.createElement('button');
        retryBtn.textContent = 'Enable location';
        retryBtn.style.cssText = 'font-size:12px;padding:6px 14px;cursor:pointer;' +
          'border:1px solid #ccc;border-radius:16px;background:#fff;';
        retryBtn.addEventListener('click', function () { self._start(); });
        fallback.appendChild(retryBtn);
        this._retryBtnEl = retryBtn;

        containerEl.appendChild(fallback);
        this._fallbackEl = fallback;
      },

      _showFallback: function (message) {
        if (this._fallbackMsgEl && message) this._fallbackMsgEl.textContent = message;
        if (this._fallbackEl) this._fallbackEl.style.display = 'flex';
      },

      _hideFallback: function () {
        if (this._fallbackEl) this._fallbackEl.style.display = 'none';
      },

    },

    // ─── geolocation ────────────────────────────────────────────────────────────

    'geolocation', {

      _start: function () {
        var self = this;
        if (!navigator.geolocation) {
          this._showFallback('Geolocation is not available in this browser.');
          return;
        }
        this._showFallback('Locating…');
        this._ensureGeoRuntime(function () {
          navigator.geolocation.getCurrentPosition(function (pos) {
            self._onLocated(pos.coords.latitude, pos.coords.longitude);
          }, function () {
            self._showFallback('Enable location to see postcards near you.');
          }, { timeout: 8000, maximumAge: 300000 });
        });
      },

      _onLocated: function (lat, lng) {
        this._hideFallback();
        this._viewerCode = lively.identity.postCardUtils.encodeLocation(lat, lng);
        if (!this._viewerCode) {
          this._showFallback('Could not determine your location.');
          return;
        }
        this._initMap(lat, lng);
        this._fetchNearby();
      },

      // Lazy-loads core/lib/geo/geo-runtime.js (window.L + window.OpenLocationCode).
      // Same guard/poll/CSS-link shape as PostCardEditor.js's _ensureRuntime —
      // intentionally duplicated rather than shared, matching this codebase's
      // existing tolerance for small per-module copies of this pattern.
      _ensureGeoRuntime: function (callback) {
        if (window.L && window.OpenLocationCode) return callback();
        var self = this;
        if (window._geoRuntimeLoading) {
          var poll = setInterval(function () {
            if (window.L && window.OpenLocationCode) { clearInterval(poll); callback(); }
          }, 80);
          return;
        }
        window._geoRuntimeLoading = true;
        if (!document.getElementById('leaflet-css')) {
          var link = document.createElement('link');
          link.id = 'leaflet-css';
          link.rel = 'stylesheet';
          link.href = '/core/lib/geo/leaflet.css';
          document.head.appendChild(link);
        }
        var s = document.createElement('script');
        s.src = '/core/lib/geo/geo-runtime.js';
        s.onload = function () { window._geoRuntimeLoading = false; callback(); };
        s.onerror = function () {
          window._geoRuntimeLoading = false;
          self._showFallback('Failed to load the map — try reloading.');
        };
        document.head.appendChild(s);
      },

    },

    // ─── map + markers ──────────────────────────────────────────────────────────

    'map', {

      _initMap: function (lat, lng) {
        if (this._map) return; // already built (e.g. a retry after locating once before)
        this._map = window.L.map(this._mapEl).setView([lat, lng], 13);
        window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(this._map);
      },

      _fetchNearby: function () {
        var self = this;
        if (!this._viewerCode) return;
        var base = lively.identity.did.baseUrl();
        var url = base + '/postcards/nearby?code=' + encodeURIComponent(this._viewerCode) + '&limit=100';
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.setRequestHeader('Accept', 'application/json');
        xhr.onload = function () {
          if (xhr.status !== 200) return;
          var result;
          try { result = JSON.parse(xhr.responseText); } catch (e) { return; }
          self._placeMarkers(result.postcards || []);
        };
        xhr.send();
      },

      // Groups postcards by their (already-floored) location cell first, so
      // a cell with more than one postcard gets its markers spread on a
      // small deterministic ring instead of stacked exactly on top of each
      // other — deterministic (not random) so a marker doesn't jump between
      // re-renders/re-fetches. Skips vendoring leaflet.markercluster for
      // this: a same-cell group is small-N, not a general point-clustering
      // problem.
      _placeMarkers: function (postcards) {
        var self = this;
        if (!this._map || !window.OpenLocationCode) return;
        var olc = new window.OpenLocationCode();

        var groups = {};
        postcards.forEach(function (p) {
          var loc = p.state && p.state.location;
          if (!loc || !p.handle) return; // no location, or handle didn't resolve — nothing to show/open
          (groups[loc] = groups[loc] || []).push(p);
        });

        Object.keys(groups).forEach(function (loc) {
          var area;
          try { area = olc.decode(loc); } catch (e) { return; }
          var center = [area.latitudeCenter, area.longitudeCenter];
          var group = groups[loc];
          group.forEach(function (postcard, idx) {
            self._addMarker(self._offsetPosition(center, idx, group.length), postcard);
          });
        });
      },

      _offsetPosition: function (center, idx, groupSize) {
        if (groupSize <= 1) return center;
        var angle = (2 * Math.PI * idx) / groupSize;
        return [
          center[0] + SAME_CELL_OFFSET_DEG * Math.sin(angle),
          center[1] + SAME_CELL_OFFSET_DEG * Math.cos(angle),
        ];
      },

      _addMarker: function (latlng, postcard) {
        if (this._markers[postcard.objId]) return; // already placed this fetch cycle
        var icon = window.L.divIcon({
          className: 'lively-localmap-marker',
          html: POSTCARD_MARKER_HTML,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });
        var marker = window.L.marker(latlng, { icon: icon }).addTo(this._map);
        var title = (postcard.state && postcard.state.title) || '(untitled)';
        marker.bindTooltip('@' + postcard.handle + ' — ' + title);
        marker.on('click', function () {
          lively.identity.PostCardView.open(postcard.handle, postcard.objId, {});
        });
        this._markers[postcard.objId] = marker;
      },

    },

    // ─── the offline vector mode ────────────────────────────────────────────────

    'vector', {

      // The fallback box is used here only to say the map could not be made,
      // never to ask for a location: the map shows without one.
      _startVector: function () {
        var self = this;
        this._hideFallback();
        if (this._retryBtnEl) this._retryBtnEl.style.display = 'none';
        this._ensureGeoRuntime(function () { self._initVectorMap(); });
      },

      _initVectorMap: function () {
        var self = this, v = this._vec, L = window.L;
        if (this._map) return;
        var center = v.center || [37.7749, -122.4194];
        var map = this._map = L.map(this._mapEl, {
          zoomControl: true, attributionControl: false,
          minZoom: v.minZoom == null ? 3 : v.minZoom, maxZoom: v.maxZoom == null ? 9 : v.maxZoom,
          zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false,
          maxBounds: [[-85, -180], [85, 180]], maxBoundsViscosity: 1,
        }).setView(center, v.zoom == null ? 9 : v.zoom);
        this._vecBase = makeVectorBase(map, {
          base: v.base, style: v.style,
          onFail: function (name) {
            if (name === 'map-a') self._showFallback('The map could not be loaded.');
          },
        });
        // Credit for the data in the picture; Natural Earth asks for none, the
        // OpenStreetMap part is required by its licence (ODbL).
        L.control.attribution({ prefix: false, position: 'bottomright' }).addTo(map)
          .addAttribution(v.attribution || 'Natural Earth · &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors');
        this._addNearMeControl();
        if (this._pendingPostcards) { this.setPostcards(this._pendingPostcards); this._pendingPostcards = null; }
      },

      // "Near me": the one place this mode asks for a location, and only when
      // pressed. The position is shown on the map and goes nowhere; the
      // callback gets the floored Plus Code, as a postcard's own location is.
      _addNearMeControl: function () {
        var self = this, L = window.L, v = this._vec, label = v.nearLabel || 'Near me';
        var Control = L.Control.extend({
          options: { position: 'topright' },
          onAdd: function () {
            var btn = L.DomUtil.create('button', 'lively-localmap-near');
            btn.type = 'button';
            btn.textContent = label;
            btn.style.cssText = 'font:600 12px/1 sans-serif;padding:7px 14px;cursor:pointer;border:1px solid #ccc;border-radius:16px;background:#fff;color:#222;';
            L.DomEvent.disableClickPropagation(btn);
            L.DomEvent.on(btn, 'click', function () { self._locateNear(btn, label); });
            self._nearBtnEl = btn;
            return btn;
          },
        });
        new Control().addTo(this._map);
      },

      _locateNear: function (btn, label) {
        var self = this, resetTimer = null;
        if (this._locating) return;
        function say(text, after) {
          btn.textContent = text;
          if (resetTimer) clearTimeout(resetTimer);
          if (after) resetTimer = setTimeout(function () { btn.textContent = label; }, after);
        }
        if (!navigator.geolocation) { say('Not available here', 4000); return; }
        this._locating = true;
        say('Locating…');
        navigator.geolocation.getCurrentPosition(function (pos) {
          self._locating = false;
          say(label);
          self._showMe(pos.coords.latitude, pos.coords.longitude);
        }, function (err) {
          self._locating = false;
          say(err && err.code === 1 ? 'Location is off' : 'Could not find you', 4000);
        }, { timeout: 8000, maximumAge: 300000 });
      },

      _showMe: function (lat, lng) {
        var L = window.L;
        if (!this._map) return;
        if (this._meMarker) this._map.removeLayer(this._meMarker);
        this._meMarker = L.marker([lat, lng], {
          interactive: false, keyboard: false,
          icon: L.divIcon({ className: 'lively-localmap-me', html: NEAR_ME_MARKER_HTML, iconSize: [16, 16], iconAnchor: [8, 8] }),
        }).addTo(this._map);
        this._map.setView([lat, lng], Math.max(this._map.getZoom(), 9));
        var code = lively.identity.postCardUtils.encodeLocation(lat, lng);
        if (code && this._vec.onLocated) this._vec.onLocated({ code: code });
      },

      // The foundation for postcards on this map: a later source (a mailbox, a
      // constellation) hands over the whole current list; the map replaces its
      // markers. A call made before the map is built is kept and applied then.
      setPostcards: function (list) {
        var self = this;
        if (!this._map) { this._pendingPostcards = list; return; }
        Object.keys(this._markers).forEach(function (id) { self._map.removeLayer(self._markers[id]); });
        this._markers = {};
        this._placeMarkers(list || []);
      },

      // New colours (the page's night and day): { sea, land, border, coast, dot, label, halo, font }.
      setStyle: function (style) {
        if (this._vecBase) this._vecBase.setStyle(style);
        else {   // before the map exists: kept for when it is made
          var kept = this._vec.style = this._vec.style || {};
          for (var k in style) kept[k] = style[k];
        }
      },

      // The page changed the size or scale of the box: measure again and redraw.
      invalidate: function () {
        if (!this._map) return;
        this._map.invalidateSize(false);
        if (this._vecBase) this._vecBase.schedule();
      },

      getView: function () {
        if (!this._map) return null;
        var c = this._map.getCenter();
        return { lat: c.lat, lng: c.lng, zoom: this._map.getZoom() };
      },

    });

    // ─── class-side entry point ─────────────────────────────────────────────────

    lively.identity.LocalMap = {
      open: function (containerEl, options) {
        var controller = new lively.identity.LocalMapController();
        controller.buildInto(containerEl, options);
        return controller;
      },
    };

  }); // end module('lively.identity.LocalMap')
