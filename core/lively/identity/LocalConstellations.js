/**
 * lively.identity.LocalConstellations
 *
 * The "Constellations" window of a local identity (inside keo): the constellations on this device's list (a constellation is a group on a keo-server
 * host, written host/c/name), where this device stands on the keys of each private one, and the one thing that needs the person's passkey, opening the
 * keys that were made for them. Opened from the menu bar's own "Constellations ..." entry.
 *
 * What this window does NOT do: talk to a host, hold a key, or decide anything. It asks the shell (lively.identity.localIdentity cxList / cxAdd /
 * cxRemove / cxApprove over the bridge) and draws what the shell answers: addresses, states and sentences, never a key. The shell puts the person a
 * question of its own before adding a constellation and before opening keys, and only then asks for the passkey, so a click here is a request, never
 * the act. Every sentence the shell sends back is shown as it comes.
 *
 * It lists, adds by address, removes and opens keys, and it writes: Make starts a constellation (anyone may join or only the people one adds; private or
 * not; for a private one, whether new people read what came before), Join makes the person a member of an open one, "Add a friend" on a row adds a friend
 * of the person's to a constellation they own or administer, and "Give the key" (on a row whose log needs a key change) gives out the key. The shell puts
 * its own question first for each, and asks the passkey (at most once per host and session) only after a "yes". A constellation one is not a member of
 * reads "Not made for you".
 *
 * Layout: the rows are grouped by what the person has to do (needs approval, needs attention, open, not ready yet, can't be read here), each group
 * drawn only when it has rows, one line a row. The one button that needs the passkey, "Approve", is on the header of the first group. There is no
 * notice inside the window: that is the menu bar's dot and the toast (MenuBarEntry.js), which lead here.
 *
 * Look: the same frame as the profile and webIDs windows (pink fill showing as a margin around a white pane, a title bar of white text), the profile's
 * card fill and border for the list, its pill buttons and input lines. The primary button is green with white text, the rest are pink; a state has its
 * own colour (never pink): green for keys open, amber for what waits, grey for what is not for the person, red for trouble. Sizes are points as
 * everywhere in this kernel (px * 0.75).
 *
 * Built like WebIDDialog: the whole pane is rebuilt on every change, from data kept on the window. Anything a method needs from outside its own body
 * is reached through this.* or a fully qualified global, never a module variable (BuildSpec methods are rebuilt from source text and lose their closure).
 *
 * Open: lively.identity.LocalConstellations.open()
 */

module("lively.identity.LocalConstellations")
  .requires(
    "lively.identity.DID",
    "lively.identity.LocalIdentity",
    "lively.identity.PostCardUtils",
    "lively.persistence.BuildSpec",
    "lively.morphic.Complete",
  )
  .toRun(function () {

    lively.BuildSpec("lively.identity.LocalConstellations", {
      _Extent:         lively.pt(660, 420),
      _BorderRadius:   10,
      // Fill-frame/mat technique (ProfileCard.js): the window's own fill shows through as the coloured margin.
      _Fill:           Color.rgb(0xCC, 0x00, 0x57),
      className:       "lively.morphic.Window",
      contentOffset:   lively.pt(3, 22),
      draggingEnabled: true,
      droppingEnabled: false,
      layout:          { adjustForNewBounds: true },
      name:            "LocalConstellationsWindow",

      submorphs: [{
        _Extent:       lively.pt(654, 395),
        _Fill:         Color.rgb(255, 255, 255),
        _Position:     lively.pt(3, 22),
        _BorderRadius: 10,
        className:     "lively.morphic.Box",
        layout:    { adjustForNewBounds: true, resizeHeight: true, resizeWidth: true },
        name:      "LocalConstellationsPane",
        submorphs: [],
      }],

      onFromBuildSpecCreated: function onFromBuildSpecCreated() {
        this.targetMorph  = this.get("LocalConstellationsPane");
        this._isLocalConstellationsWindow = true;
        this._items       = null;      // what the shell answered: null until read, then the rows
        this._notice      = null;      // { waiting, text } or null: only the count is used (the menu bar's dot and the toast say the rest)
        this._collapsed   = {};        // section key -> true while that section is folded away
        this._busy        = false;     // a question to the person, or the passkey, is being waited for
        this._note        = null;      // { kind: 'error' | 'info' | 'ok' | 'busy', text }
        this._draft       = "";        // the address being typed
        this._make        = { join: "open", sealed: false, history: false };   // what Make will ask for: who may join, private, whether new people read the past
        var titleBar = this.makeTitleBar("Constellations", this.getExtent().x);
        this.titleBar = this.addMorph(titleBar);
        this._ensureAccentChromeCss();
        this.addStyleClassName("identity-accent-chrome");
      },

      // Title text sits on the window's coloured fill (ProfileCard.js has the same).
      _ensureAccentChromeCss: function () {
        var STYLE_ID = "identity-accent-chrome-style";
        if (document.getElementById(STYLE_ID)) return;
        var styleEl = document.createElement("style");
        styleEl.id = STYLE_ID;
        styleEl.textContent = [
          ".Window.identity-accent-chrome .Text.window-title { color: #fff; }",
          ".Window.identity-accent-chrome.highlighted .Text.window-title { color: #fff; font-weight: bold; }",
        ].join("\n");
        document.head.appendChild(styleEl);
      },

      // ── what the shell holds ─────────────────────────────────────────────────

      // Reads the shell's status (it reads each host's log; no passkey). The dot on the menu bar follows what the shell says here.
      // `thenDo` (optional) runs after the answer is drawn.
      load: function load(thenDo) {
        var self = this;
        if (!lively.identity.localIdentity.isAvailable()) {
          self._items = null;
          self._note = { kind: "error", text: "Constellations need the keo app: there is no shell to ask." };
          self._render();
          if (thenDo) thenDo();
          return;
        }
        lively.identity.localIdentity.cxList(function (err, view) {
          if (err) {
            self._items = null;
            self._notice = null;
            self._note = { kind: "error", text: "Could not read your constellations: " + (err.message || err) };
          } else {
            self._take(view);
          }
          self._render();
          if (thenDo) thenDo();
        });
      },

      // Takes the shell's answer (the list's, or an approval's own view) and tells the menu bar how many constellations wait.
      _take: function _take(view) {
        this._items  = (view && Array.isArray(view.rows)) ? view.rows : [];
        this._notice = (view && view.notice) || null;
        var bar = lively.identity.MenuBarEntry;
        if (bar && typeof bar.setWaitingKeys === "function") bar.setWaitingKeys(this._notice ? this._notice.waiting : 0);
      },

      // ── small drawing helpers (methods, because a closure would be lost) ─────

      // Material Symbols glyph as a plain Text morph (CLAUDE.md, icon section): `px` is the real glyph size, fontSize is points.
      _ico: function (name, x, y, px, r, g, b) {
        var box = px + 8;
        var m = new lively.morphic.Text(lively.rect(x - 4, y + 2, box, box), name);
        m.draggingEnabled = false; m.droppingEnabled = false; m.grabbingEnabled = false;
        m.applyStyle({ allowInput: false, selectable: false, clipMode: "hidden",
          fontFamily: "'Material Symbols Rounded'", fontSize: px * 0.75, align: "center",
          whiteSpaceHandling: "pre", padding: lively.Rectangle.inset(0, 0, 0, 0),
          textColor: Color.rgb(r, g, b), fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
        m.eventsAreIgnored = true;
        return m;
      },

      // A line of text with no fill (it sits on white and on the card's tint alike). `pt` is a point size.
      _txt: function (str, x, y, w, h, pt, r, g, b, bold) {
        var t = new lively.morphic.Text(lively.rect(x, y, w, h), str || "");
        t.applyStyle({ allowInput: false, selectable: false, fontSize: pt,
          textColor: Color.rgb(r, g, b), fontWeight: bold ? "bold" : "normal",
          fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
        t.draggingEnabled = false; t.droppingEnabled = false; t.grabbingEnabled = false;
        t.eventsAreIgnored = true;
        return t;
      },

      // Width of a string in the page font, measured on a canvas (the same approach ProfileCard uses for its pills).
      _textW: function (str, pt, bold) {
        var ctx = document.createElement("canvas").getContext("2d");
        ctx.font = (bold ? "bold " : "") + (pt * 4 / 3) + "px 'Atkinson Hyperlegible', Helvetica, Arial, sans-serif";
        return Math.ceil(ctx.measureText(str).width);
      },

      // Button label colour: applyStyle({textColor}) updates the model but not the label's DOM (CLAUDE.md), so write it directly.
      _tint: function (btn, r, g, b) {
        var c = "rgb(" + r + "," + g + "," + b + ")";
        var n = btn.label && btn.label.renderContext().shapeNode;
        if (!n) return;
        n.style.color = c;
        var kids = n.querySelectorAll("*");
        for (var i = 0; i < kids.length; i++) kids[i].style.color = c;
      },

      // A pill button the way the profile window draws them: 26 high, fully rounded, 12 pt (a smaller one for a row: pass h 22, it is drawn at 10 pt).
      // kind: "primary" (green), "pink", "plain".
      _pill: function (owner, label, x, y, w, kind, name, h) {
        var fill = Color.white, edge = Color.rgb(204, 0, 87), ink = [204, 0, 87];
        h = h || 26;
        if (kind === "primary") { fill = Color.rgb(0x2f, 0x9e, 0x5b); edge = fill; ink = [255, 255, 255]; }
        if (kind === "plain")   { edge = Color.rgb(90, 90, 98); ink = [90, 90, 98]; }
        if (kind === "on")      { fill = Color.rgb(204, 0, 87); edge = fill; ink = [255, 255, 255]; }       // a chosen option: pink with white text
        if (kind === "off")     { edge = Color.rgb(200, 200, 205); ink = [150, 150, 156]; }                // an option that cannot be chosen now
        var b = new lively.morphic.Button(lively.rect(x, y, w, h), label);
        b.applyStyle({ fill: fill, borderColor: edge, borderRadius: h / 2, fontSize: h < 26 ? 10 : 12, textColor: Color.rgb(ink[0], ink[1], ink[2]), borderWidth: 1 });
        b.setAppearanceStylingMode(false);
        b.setBorderStylingMode(false);
        if (name) b.name = name;
        b._ink = ink;
        owner.addMorph(b);
        this._tint(b, ink[0], ink[1], ink[2]);
        return b;
      },

      // The icon and colour of a state. A state has its own colour and never the accent pink: amber is what waits, green what is open, grey what
      // is not for the person or not there, red what needs attention.
      _meta: function (state) {
        var m = {
          approve:     { icon: "key",              rgb: [170, 110, 10] },
          give:        { icon: "key",              rgb: [170, 110, 10] },
          open:        { icon: "lock_open",        rgb: [46, 125, 50] },
          notin:       { icon: "block",            rgb: [110, 110, 120] },
          unreachable: { icon: "cloud_off",        rgb: [170, 90, 20] },
          missing:     { icon: "search_off",       rgb: [110, 110, 120] },
          plain:       { icon: "public",           rgb: [70, 100, 150] },
          trouble:     { icon: "error",            rgb: [200, 40, 60] },
          wait:        { icon: "hourglass_empty",  rgb: [170, 110, 10] },
          nokeys:      { icon: "hourglass_empty",  rgb: [110, 110, 120] },
          unchecked:   { icon: "help",             rgb: [110, 110, 120] },
        };
        return m[state] || m.unchecked;
      },

      // ── the pane ─────────────────────────────────────────────────────────────

      // The rows grouped by what the person has to do, in this order, each drawn only when it has rows. `states` are the shell's own state words.
      //   approve      keys wait for the person's passkey: the one thing to act on, and the only section with a button
      //   attention    something is wrong and the person can look at it (a key that would not open, an address the host does not know)
      //   open         the keys made for the person are open on this device
      //   notready     nothing to do here; it can clear on its own (host not reachable, waiting for the host, no key made yet, not read yet)
      //   cant         will not become readable here whatever the person does (not private, not made for the person); can be folded away
      _sections: function (items) {
        var defs = [
          { key: "approve",   title: "Needs your approval", icon: "key",              rgb: [170, 110, 10], states: ["approve"] },
          { key: "give",      title: "The key is due",      icon: "key",              rgb: [170, 110, 10], states: ["give"] },
          { key: "attention", title: "Needs attention",     icon: "error",            rgb: [200, 40, 60],  states: ["trouble", "missing"] },
          { key: "open",      title: "Open",                icon: "lock_open",        rgb: [46, 125, 50],  states: ["open"] },
          { key: "notready",  title: "Not ready yet",       icon: "hourglass_empty",  rgb: [110, 110, 120], states: ["unreachable", "wait", "nokeys", "unchecked"] },
          { key: "cant",      title: "Can't be read here",  icon: null,               rgb: [110, 110, 120], states: ["plain", "notin"], collapsible: true },
        ];
        var out = [];
        defs.forEach(function (d) {
          d.rows = (items || []).filter(function (r) { return d.states.indexOf(r.state) >= 0; });
          if (d.rows.length) out.push(d);
        });
        // A state the shell may add later is not dropped: it goes with the ones that need a look.
        var known = {};
        defs.forEach(function (d) { d.states.forEach(function (s) { known[s] = 1; }); });
        var other = (items || []).filter(function (r) { return !known[r.state]; });
        if (other.length) {
          var a = out.filter(function (d) { return d.key === "attention"; })[0];
          if (a) a.rows = a.rows.concat(other);
          else out.unshift({ key: "attention", title: "Needs attention", icon: "error", rgb: [200, 40, 60], states: [], rows: other });
        }
        return out;
      },

      _render: function _render() {
        var self = this;
        var pane = this.targetMorph;
        if (!pane) return;

        // What was typed survives the rebuild.
        var oldAddr = pane.get("cxAddress");
        if (oldAddr) self._draft = oldAddr.textString;
        if (self._clearDraft) { self._draft = ""; self._clearDraft = false; }
        pane.removeAllMorphs();
        pane._win = self;
        if (pane.doNotSerialize && pane.doNotSerialize.indexOf("_win") === -1) pane.doNotSerialize.push("_win");
        if (!self._collapsed) self._collapsed = {};

        var pw = pane.getExtent().x;
        var user = lively.identity.did.currentUser();
        var did = (user && user.did) || "";
        var items = self._items;
        // The list grows with what is in it and scrolls past this: as much as the screen leaves after the rest of the window (about 320 px).
        var screenH = lively.morphic.World.current().visibleBounds().height;
        var MAX_BOX = Math.max(220, Math.min(480, screenH - 320));

        // header: the identity's picture and short DID, as the profile window shows them
        var av = new lively.morphic.Image(lively.rect(12, 14, 36, 36));
        if (did) av.setImageURL(lively.identity.postCardUtils.identiconDataUrl(did, 36));
        av.applyStyle({ borderRadius: 18, borderWidth: 0, clipMode: "hidden" });
        av.eventsAreIgnored = true;
        pane.addMorph(av);
        pane.addMorph(self._txt("Your constellations", 58, 12, pw - 70, 24, 13, 20, 20, 20, true));
        pane.addMorph(self._txt(did ? lively.identity.localIdentity.shortDid(did) + " · the groups you are in on a host, and their keys" : "", 58, 34, pw - 70, 16, 10, 120, 120, 120, false));

        var y = 66;
        var listW = pw - 24;

        // Row heights follow the sentence under the address (one line, two, ...), worked out from its measured width in the page font (a little over,
        // so a line that wraps early at a word is not cut off); the state and the Remove button sit on the address line, so the sentence has the whole row.
        var ROW_GAP = 6, SEC_GAP = 12;
        // A row of a constellation the person owns or administers carries a line of buttons under its sentence (Give the key when the log needs it, Add a friend).
        var canAdd = function (rec) { return (rec.role === "owner" || rec.role === "admin") && rec.state !== "unreachable" && rec.state !== "missing" && rec.state !== "unchecked"; };
        var actionsH = function (rec) { return (rec.state === "give" || canAdd(rec)) ? 34 : 0; };
        var rowH = function (rec, rw) {
          var lines = Math.min(4, Math.max(1, Math.ceil(self._textW(String(rec.text || ""), 10, false) * 1.06 / (rw - 54 - 6))));
          return 24 + lines * 14 + 8 + actionsH(rec);
        };
        var headH = function (sec) { return 28 + (sec.key === "approve" ? 18 : 0); };
        var sections = items ? self._sections(items) : [];
        var total = function (rw) {
          var t = 0;
          sections.forEach(function (sec) {
            t += headH(sec) + 4;
            if (!(sec.collapsible && self._collapsed[sec.key])) sec.rows.forEach(function (r) { t += rowH(r, rw) + ROW_GAP; });
            t += SEC_GAP;
          });
          return Math.max(0, t - SEC_GAP);
        };
        var scrolls = total(listW) > MAX_BOX;
        var rw = listW - (scrolls ? 14 : 0);
        var inner = total(rw);
        var rows = items ? items.length : 0;
        var boxH = items === null ? 60 : rows === 0 ? 110 : Math.min(inner, MAX_BOX);

        var box = new lively.morphic.Box(lively.rect(12, y, listW, boxH));
        box.name = "cxList";
        if (items === null || rows === 0) box.applyStyle({ fill: Color.rgb(247, 246, 249), borderRadius: 12, borderColor: Color.rgb(232, 230, 236), borderWidth: 1 });
        else box.applyStyle({ fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
        box.draggingEnabled = false; box.droppingEnabled = false; box.grabbingEnabled = false;
        if (items && scrolls) box.applyStyle({ clipMode: "auto" });
        pane.addMorph(box);

        if (items === null) {
          box.addMorph(self._txt(self._note && self._note.kind === "error" ? self._note.text : "Reading your constellations ...", 16, 20, pw - 56, 20, 11, 120, 120, 120, false));
        } else if (rows === 0) {
          box.addMorph(self._ico("groups", (pw - 24) / 2 - 12, 10, 24, 204, 0, 87));
          var t1 = self._txt("No constellations on your list yet", 0, 42, pw - 26, 20, 12, 30, 30, 30, true);
          t1.applyStyle({ align: "center" });
          box.addMorph(t1);
          var t2 = self._txt("Paste the address of one below, or make your own. It looks like example.com/c/garden. Whoever made one can give you its address.", 20, 64, pw - 66, 32, 10, 120, 120, 120, false);
          t2.applyStyle({ align: "center" });
          box.addMorph(t2);
        } else {
          var yy = 0;
          sections.forEach(function (sec) {
            var folded = !!(sec.collapsible && self._collapsed[sec.key]);
            var n = sec.rows.length;

            // the section's header: icon (or a chevron), title, how many, and for the first section the one button that needs the passkey
            if (sec.collapsible) box.addMorph(self._ico(folded ? "chevron_right" : "expand_more", 8, yy + 1, 18, 90, 90, 98));
            else box.addMorph(self._ico(sec.icon, 8, yy + 1, 18, sec.rgb[0], sec.rgb[1], sec.rgb[2]));
            var title = self._txt(sec.title, 36, yy + 3, self._textW(sec.title, 12, true) + 12, 20, 12, 30, 30, 30, true);
            title.name = "cxSectionTitle";
            box.addMorph(title);
            var count = (sec.key === "approve" ? n + (n === 1 ? " constellation" : " constellations") : String(n));
            var suffix = "";
            if (sec.collapsible) {
              var seen = [];
              sec.rows.forEach(function (r) { if (seen.indexOf(r.label) < 0) seen.push(r.label); });
              suffix = "  (" + seen.join(", ") + ")";
            }
            var cx = 36 + self._textW(sec.title, 12, true) + 12;
            var cnt = self._txt("· " + count + suffix, cx, yy + 5, Math.max(60, rw - cx - 110), 18, 10, 110, 110, 118, false);
            cnt.name = "cxSectionCount";
            box.addMorph(cnt);
            // The click area is added LAST so it is the top element of the header: a morph that ignores events still takes a real click away from what is
            // under it (kernel CLAUDE.md, eventsAreIgnored), so the title and the count must not be above it.
            if (sec.collapsible) {
              var hit = new lively.morphic.Box(lively.rect(0, yy, rw, 26));
              hit.name = "cxToggle_" + sec.key;
              hit.applyStyle({ fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
              hit.draggingEnabled = false; hit.droppingEnabled = false; hit.grabbingEnabled = false;
              hit._sectionKey = sec.key;
              hit.onMouseUp = function (evt) {
                var win = lively.identity.LocalConstellations.windowOf(this);
                evt.stop();
                if (win) win._toggleSection(this._sectionKey);
                return true;
              };
              box.addMorph(hit);
            }
            if (sec.key === "approve") {
              var open = self._pill(box, "Approve", rw - 80, yy - 1, 80, "primary", "cxOpenKeys");
              open.addScript(function doAction() {
                var win = lively.identity.LocalConstellations.windowOf(this);
                if (win) win._doApprove();
              });
              lively.bindings.connect(open, "fire", open, "doAction");
              if (self._busy) open.setActive(false);
              // Says what Approve will do: how many keys, in how many constellations, for one prompt (the rows' own counts added up).
              var keys = 0;
              sec.rows.forEach(function (r) { keys += r.waiting || 0; });
              var what = keys > 0 ? "Approve opens " + keys + (keys === 1 ? " key" : " keys") + " made for you, in " + n + (n === 1 ? " constellation" : " constellations") + ". " : "";
              var sayWhat = self._txt(what + "Your passkey is asked once.", 36, yy + 28, rw - 48, 16, 10, 110, 110, 118, false);
              sayWhat.name = "cxApproveWhat";
              box.addMorph(sayWhat);
            }
            yy += headH(sec) + 4;
            if (folded) { yy += SEC_GAP; return; }

            sec.rows.forEach(function (rec) {
              var h = rowH(rec, rw);
              var row = new lively.morphic.Box(lively.rect(0, yy, rw, h));
              row.name = "cxRow";
              // what cannot be read here sits a little greyer than the rest
              row.applyStyle({ fill: sec.key === "cant" ? Color.rgb(249, 248, 250) : Color.white, borderRadius: 10, borderColor: Color.rgb(232, 230, 236), borderWidth: 1 });
              row.draggingEnabled = false; row.droppingEnabled = false; row.grabbingEnabled = false;
              box.addMorph(row);
              var meta = self._meta(rec.state);
              row.addMorph(self._ico("groups", 12, 6, 18, 204, 0, 87));
              // the Remove pill, then the state (icon and its words) to the left of it, both on the address line
              var rmX = rw - 12 - 62;
              // A row whose keys are open on this device can be read: an Open pill sits between the state and Remove (the lounge, a world of its own)
              var openW = rec.state === "open" ? 54 : 0;
              var labW = self._textW(rec.label, 10, true) + 12;
              var labX = rmX - openW - 10 - labW;
              row.addMorph(self._txt(rec.address, 42, 4, Math.max(80, labX - 16 - 42), 20, 12, 30, 30, 30, true));
              row.addMorph(self._ico(meta.icon, labX - 18, 5, 14, meta.rgb[0], meta.rgb[1], meta.rgb[2]));
              var lab = self._txt(rec.label, labX, 6, labW, 18, 10, meta.rgb[0], meta.rgb[1], meta.rgb[2], true);
              lab.name = "cxState";
              row.addMorph(lab);
              var sentence = self._txt(rec.text, 42, 24, rw - 54, h - 26 - actionsH(rec), 10, 90, 90, 98, false);
              sentence.name = "cxSentence";
              row.addMorph(sentence);
              if (actionsH(rec)) {
                var bx = 42, by = h - 30;
                if (rec.state === "give") {
                  var gv = self._pill(row, "Give the key", bx, by, 104, "primary", "cxGive", 22);
                  gv._address = rec.address;
                  gv.addScript(function doAction() {
                    var win = lively.identity.LocalConstellations.windowOf(this);
                    if (win) win._doGive(this._address);
                  });
                  lively.bindings.connect(gv, "fire", gv, "doAction");
                  if (self._busy) gv.setActive(false);
                  bx += 112;
                }
                if (canAdd(rec)) {
                  var ad = self._pill(row, "Add a friend", bx, by, 100, "pink", "cxInvite", 22);
                  ad._address = rec.address;
                  ad.addScript(function doAction() {
                    var win = lively.identity.LocalConstellations.windowOf(this);
                    if (win) win._doInviteMenu(this._address, this);
                  });
                  lively.bindings.connect(ad, "fire", ad, "doAction");
                  if (self._busy) ad.setActive(false);
                }
              }
              if (openW) {
                var op = self._pill(row, "Open", rmX - openW + 2, 4, 48, "pink", "cxLounge", 22);
                op._address = rec.address;
                op.addScript(function doAction() {
                  var win = lively.identity.LocalConstellations.windowOf(this);
                  if (win) win._doOpenLounge(this._address);
                });
                lively.bindings.connect(op, "fire", op, "doAction");
                if (self._busy) op.setActive(false);
              }
              var rm = self._pill(row, "Remove", rmX, 4, 62, "plain", "cxRemove", 22);
              rm._address = rec.address;
              rm.addScript(function doAction() {
                var win = lively.identity.LocalConstellations.windowOf(this);
                if (win) win._doRemove(this._address);
              });
              lively.bindings.connect(rm, "fire", rm, "doAction");
              if (self._busy) rm.setActive(false);
              yy += h + ROW_GAP;
            });
            yy += SEC_GAP - ROW_GAP;
          });
        }

        // one address and three things to do with it: Add (put it on the list), Join (become a member of an open one), Make (start it, with the options below)
        var y0 = y + boxH + 20;
        pane.addMorph(self._txt("Add, join or make a constellation", 12, y0, 400, 20, 12, 30, 30, 30, true));
        pane.addMorph(self._txt("Its address, like example.com/c/garden (a scheme in front is fine)", 12, y0 + 24, pw - 24, 16, 10, 120, 120, 120, false));
        var BW = 64, BG = 8;
        var inp = new lively.morphic.Text(lively.rect(12, y0 + 44, pw - 24 - 3 * (BW + BG), 24), self._draft || "");
        inp.name = "cxAddress";
        inp.applyStyle({ allowInput: true, fontSize: 12, fill: Color.rgb(252, 252, 252),
          borderColor: Color.rgb(200, 200, 200), borderWidth: 1, borderRadius: 6 });
        inp.beInputLine();
        pane.addMorph(inp);
        var bxs = pw - 12 - 3 * BW - 2 * BG;
        var add = self._pill(pane, "Add", bxs - BG, y0 + 43, BW, "pink", "cxAdd");
        add.addScript(function doAction() {
          var win = lively.identity.LocalConstellations.windowOf(this);
          if (win) win._doAdd();
        });
        lively.bindings.connect(add, "fire", add, "doAction");
        if (self._busy) add.setActive(false);
        var join = self._pill(pane, "Join", bxs + BW, y0 + 43, BW, "pink", "cxJoin");
        join.addScript(function doAction() {
          var win = lively.identity.LocalConstellations.windowOf(this);
          if (win) win._doJoin();
        });
        lively.bindings.connect(join, "fire", join, "doAction");
        if (self._busy) join.setActive(false);
        var make = self._pill(pane, "Make", bxs + 2 * BW + BG, y0 + 43, BW, "primary", "cxMake");
        make.addScript(function doAction() {
          var win = lively.identity.LocalConstellations.windowOf(this);
          if (win) win._doCreate();
        });
        lively.bindings.connect(make, "fire", make, "doAction");
        if (self._busy) make.setActive(false);

        // what Make asks for: choices, not actions (a chosen one is pink with white text), on two short lines so they fit the window
        var mk = self._make, ox = 12, oy = y0 + 76;
        var choice = function (label, on, name, enabled, what) {
          var w = self._textW(label, 10, false) + 24;
          var c = self._pill(pane, label, ox, oy, w, enabled ? (on ? "on" : "pink") : "off", name, 22);
          c._what = what;
          c.addScript(function doAction() {
            var win = lively.identity.LocalConstellations.windowOf(this);
            if (win) win._toggleMake(this._what);
          });
          lively.bindings.connect(c, "fire", c, "doAction");
          if (!enabled) c.setActive(false);
          ox += w + 6;
        };
        pane.addMorph(self._txt("Who may join one you make:", ox, oy + 3, 230, 18, 10, 90, 90, 98, true));
        ox += 236;
        choice("Anyone", mk.join === "open", "cxJoinOpen", true, "open");
        choice("Only people I add", mk.join === "invite", "cxJoinInvite", true, "invite");
        ox = 12; oy += 28;
        pane.addMorph(self._txt("Whether it is private:", ox, oy + 3, 230, 18, 10, 90, 90, 98, true));
        ox += 236;
        choice("Private", mk.sealed, "cxPrivate", true, "sealed");
        choice("New people read what came before", mk.sealed && mk.history, "cxHistory", mk.sealed, "history");

        pane.addMorph(self._txt("Add puts one on your list and does not make you a member of it: one you are not in reads \"Not made for you\". Join makes you a member of an open one, as yourself. Make starts a new one with you as its owner; a private one is sealed with a key only its members hold. You are asked once more before anything is sent.", 12, y0 + 136, pw - 24, 50, 10, 120, 120, 120, false));

        // one line for what just happened (what a refusal says can be long)
        var note = self._note;
        var noteY = y0 + 194;
        var showNote = !!(note && !(items === null && note.kind === "error"));
        // room is made for the line only while there is one (the window grows when a note comes, as it always did for a long one)
        var noteH = showNote ? Math.max(34, Math.ceil(String(note.text || "").length / 84) * 19 + 4) : 0;
        if (showNote) {
          var rgb = note.kind === "error" ? [204, 0, 87] : note.kind === "ok" ? [46, 125, 50] : [90, 90, 98];
          var nt = self._txt(note.text, 12, noteY, pw - 24, noteH, 11, rgb[0], rgb[1], rgb[2], note.kind === "error");
          nt.name = "cxNote";
          pane.addMorph(nt);
        }

        // size the window to what is in it, then the Close button on the pane's bottom edge
        var paneH = Math.max(noteY + noteH + 44, 330);
        var we = self.getExtent();
        self.setExtent(lively.pt(we.x, paneH + 25));
        // A window that grew must not hang off the bottom of the screen with its Close button out of reach: it moves up, but never above the top.
        var vb = lively.morphic.World.current().visibleBounds(), wp = self.getPosition(), wh = paneH + 25;
        if (wp.y + wh > vb.bottom() - 8) self.setPosition(lively.pt(wp.x, Math.max(vb.y + 8, vb.bottom() - 8 - wh)));
        var close = self._pill(pane, "Close", pw - 12 - 74, paneH - 38, 74, "pink", "cxClose");
        close.addScript(function doAction() {
          var win = lively.identity.LocalConstellations.windowOf(this);
          if (win) win.remove();
        });
        lively.bindings.connect(close, "fire", close, "doAction");
      },

      // Folds or opens a section (only "Can't be read here" folds) and draws again; nothing is asked of the shell.
      _toggleSection: function (key) {
        if (!this._collapsed) this._collapsed = {};
        this._collapsed[key] = !this._collapsed[key];
        this._render();
      },

      // ── acts ─────────────────────────────────────────────────────────────────

      // How a refusal reads: the person saying No to the shell's question is not an error, it is just that nothing happened.
      _noteFor: function (err) {
        var msg = String((err && err.message) || err || "That did not work.");
        if (/not confirmed/i.test(msg)) return { kind: "info", text: msg + " Nothing was sent." };
        return { kind: "error", text: msg };
      },

      _after: function (okText) {
        // read the shell again (what it holds is the truth)
        this._busy = false;
        this._note = { kind: "ok", text: okText };
        this.load();
      },

      _doAdd: function _doAdd() {
        var self = this, pane = this.targetMorph;
        if (self._busy) return;
        var inp = pane.get("cxAddress");
        self._draft = inp ? inp.textString : "";
        var address = self._draft.trim();
        if (!address) {
          self._note = { kind: "error", text: "Type the address of a constellation, like example.com/c/garden." };
          self._render();
          return;
        }
        self._busy = true;
        self._note = { kind: "busy", text: "Waiting for you: keo asks a question first." };
        self._render();
        lively.identity.localIdentity.cxAdd(address, function (err, res) {
          if (err) {
            self._busy = false;
            self._note = self._noteFor(err);
            self._render();
            return;
          }
          self._clearDraft = true;
          self._after(res && res.added === false ? (res.address || address) + " is on your list already."
            : (res && res.address ? res.address : address) + " is on your list. Its state is read below.");
        });
      },

      // Taking one off the list asks nothing: nothing is sent anywhere, and the keys already on this device stay.
      _doRemove: function _doRemove(address) {
        var self = this;
        if (self._busy || !address) return;
        self._busy = true;
        lively.identity.localIdentity.cxRemove(address, function (err) {
          if (err) {
            self._busy = false;
            self._note = self._noteFor(err);
            self._render();
            return;
          }
          self._after(address + " is off your list. The keys this device already holds stay on it.");
        });
      },

      // Chooses what Make will ask for. "history" is only for a private constellation, and turning private off drops it.
      _toggleMake: function (what) {
        var mk = this._make;
        if (what === "open" || what === "invite") mk.join = what;
        else if (what === "sealed") { mk.sealed = !mk.sealed; if (!mk.sealed) mk.history = false; }
        else if (what === "history" && mk.sealed) mk.history = !mk.history;
        this._render();
      },

      // "host/c/name" as typed (a scheme in front and a slash after are fine) -> { host, name } or null. The shell checks both again, so this only splits.
      _splitAddress: function (text) {
        var m = /^(?:https?:\/\/)?([^\/\s@]+)\/c\/([^\/\s@]+)\/?$/i.exec(String(text || "").trim());
        return m ? { host: m[1], name: m[2] } : null;
      },

      // The address typed, or null with a sentence in the note.
      _typedAddress: function () {
        var inp = this.targetMorph.get("cxAddress");
        this._draft = inp ? inp.textString : "";
        if (!this._draft.trim()) {
          this._note = { kind: "error", text: "Type the address of a constellation, like example.com/c/garden." };
          this._render();
          return null;
        }
        return this._draft.trim();
      },

      // A write came back: what it says, then read the shell again (what it holds is the truth). A `problem` (the constellation was made but its key was not,
      // or it could not be put on the list) is shown as the sentence it is, not as success.
      _wrote: function (okText, problem) {
        this._busy = false;
        this._note = problem ? { kind: "error", text: okText + " " + problem } : { kind: "ok", text: okText };
        this.load();
      },

      _doCreate: function _doCreate() {
        var self = this;
        if (self._busy) return;
        var typed = self._typedAddress();
        if (!typed) return;
        var parts = self._splitAddress(typed), mk = self._make;
        if (!parts) {
          self._note = { kind: "error", text: "To make a constellation, type its address like example.com/c/garden: the host that will keep it, then /c/, then its name." };
          self._render();
          return;
        }
        self._busy = true;
        self._note = { kind: "busy", text: "Waiting for you: keo asks a question first." };
        self._render();
        lively.identity.localIdentity.cxCreate({ name: parts.name, host: parts.host, join: mk.join, sealed: mk.sealed, history: mk.sealed && mk.history }, function (err, res) {
          if (err) { self._busy = false; self._note = self._noteFor(err); self._render(); return; }
          self._clearDraft = true;
          self._wrote(res.address + " is made, and you are its owner." + (res.sealed && res.keyed ? " Its first key is made." : ""), res.problem);
        });
      },

      _doJoin: function _doJoin() {
        var self = this;
        if (self._busy) return;
        var typed = self._typedAddress();
        if (!typed) return;
        self._busy = true;
        self._note = { kind: "busy", text: "Waiting for you: keo asks a question first." };
        self._render();
        lively.identity.localIdentity.cxJoin(typed, function (err, res) {
          if (err) { self._busy = false; self._note = self._noteFor(err); self._render(); return; }
          self._clearDraft = true;
          if (res.already) { self._wrote("You are already in " + res.address + "; it is on your list.", res.problem); return; }
          self._wrote("You joined " + res.address + "." + (res.sealed ? " It is private: you can read it after an owner or an admin gives you its key." : ""), res.problem);
        });
      },

      // Gives out the key the log says is due: the shell asks its question, then the passkey (at most once for the host).
      _doGive: function _doGive(address) {
        var self = this;
        if (self._busy || !address) return;
        self._busy = true;
        self._note = { kind: "busy", text: "Waiting for you: keo asks a question first." };
        self._render();
        lively.identity.localIdentity.cxKeychange(address, function (err, res) {
          if (err) { self._busy = false; self._note = self._noteFor(err); self.load(); return; }
          if (res && res.due === false) { self._wrote("No key was due in " + address + "."); return; }
          self._wrote("The key of " + address + " is given to " + res.people + (res.people === 1 ? " person." : " people."));
        });
      },

      // "Open" on a row whose keys are open here: the lounge, a world of its own, as a page of the wiki is. The shell checks the address is on the list and, if
      // it moves the world, this window goes with the world it was in; a refusal comes back as a sentence in the note.
      _doOpenLounge: function _doOpenLounge(address) {
        var self = this;
        if (self._busy || !address) return;
        lively.identity.localIdentity.loungeGo(address, function (err) {
          if (err) { self._note = self._noteFor(err); self._render(); }
        });
      },

      // "Add a friend" on a row: the friends the person has added, as a menu; choosing one asks the shell, which puts its own question.
      _doInviteMenu: function _doInviteMenu(address, button) {
        var self = this;
        if (self._busy || !address) return;
        lively.identity.localIdentity.friendList(function (err, list) {
          if (err) { self._note = { kind: "error", text: "Could not read your friends: " + (err.message || err) }; self._render(); return; }
          var friends = (list || []).filter(function (f) { return f && f.did; });
          if (!friends.length) { self._note = { kind: "info", text: "You have no friends added yet. Add one in the Friends window first; only a friend can be added here." }; self._render(); return; }
          var items = friends.slice(0, 20).map(function (f) { return [f.name || "A friend", function () { self._doInvite(address, f.did, f.name); }]; });
          var menu = new lively.morphic.Menu("Add a friend", items);
          menu.openIn(lively.morphic.World.current(), button.getGlobalTransform().transformPoint(lively.pt(0, button.getExtent().y)), false);
        });
      },

      _doInvite: function _doInvite(address, did, name) {
        var self = this;
        if (self._busy) return;
        self._busy = true;
        self._note = { kind: "busy", text: "Waiting for you: keo asks a question first." };
        self._render();
        lively.identity.localIdentity.cxInvite(address, did, function (err, res) {
          if (err) { self._busy = false; self._note = self._noteFor(err); self._render(); return; }
          self._wrote((res.name || name || "They") + " is in " + res.address + "." + (res.sealed ? " Give the key so they can read it." : ""));
        });
      },

      // Opening the keys that wait: the shell asks the question, then the passkey once, and answers with what was opened and the screen as that run
      // found it. A sentence for each thing that did not open is shown as it comes.
      _doApprove: function _doApprove() {
        var self = this;
        if (self._busy) return;
        self._busy = true;
        self._note = { kind: "busy", text: "Waiting for you: keo asks a question first, then your passkey." };
        self._render();
        lively.identity.localIdentity.cxApprove(function (err, res) {
          self._busy = false;
          if (err) {
            self._note = self._noteFor(err);
            self.load();
            return;
          }
          var s = (res && res.summary) || { opened: 0, followed: 0, problems: [] };
          var n = (s.opened || 0) + (s.followed || 0);
          var said = n ? "Opened " + n + (n === 1 ? " key." : " keys.") : "No key was opened.";
          if (s.problems && s.problems.length) self._note = { kind: "error", text: said + " " + s.problems.join(" ") };
          else self._note = { kind: "ok", text: said };
          if (res && res.view) { self._take(res.view); self._render(); } else self.load();
        });
      },
    });

    lively.identity.LocalConstellations = {
      // One window: a second request brings the open one forward and reads again. `opts.approve` is the toast's "Approve": once the window has
      // drawn what the shell says, and only if keys still wait, it does what its own Approve button does (the shell asks its question first, the
      // passkey comes only after that, and only from this click).
      open: function (opts) {
        var world = lively.morphic.World.current();
        var win = world.submorphs.filter(function (m) { return m.name === "LocalConstellationsWindow"; })[0];
        if (!win) {
          win = lively.BuildSpec("lively.identity.LocalConstellations").createMorph();
          win.openInWorldCenter();
        }
        win._note = null;
        win.comeForward();
        win.load(opts && opts.approve ? function () { if (win._notice && !win._busy) win._doApprove(); } : null);
        return win;
      },
      // The window a button belongs to (the buttons sit a few levels down, in rows and panes).
      windowOf: function (morph) {
        var m = morph;
        while (m) { if (m._isLocalConstellationsWindow) return m; m = m.owner; }
        return null;
      },
    };

  }); // end of module
