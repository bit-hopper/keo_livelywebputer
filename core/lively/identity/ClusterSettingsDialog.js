/**
 * lively.identity.ClusterSettingsDialog
 *
 * The window that changes a CLUSTER (a room of a constellation) that already exists, opened by the gear on a cluster's card in the lounge's Clusters panel when the lounge
 * is read on this device (ConstellationLounge local mode). It reads the cluster's settings and look (LocalIdentity.cxRoom, the shell's cx.room) and sends them back with
 * LocalIdentity.cxRoomSet, the shell's cx.roomset, and asks the person NOTHING of its own: the shell's question is part of the act, and everything the shell can refuse it
 * refuses in words before that question, which this window shows above its buttons.
 *
 * Three tabs, as pills like the profile card's (the last one red):
 *   Looks  the name the cluster is shown under (its title, at most 80 characters: the cluster's address does not change), the line about what is going on (at most 40),
 *          and whether it is pinned. In a private cluster these are sealed with the cluster's key; in one that is not private they are written in the clear, and the
 *          window says which.
 *   Rules  what it has (chat only, voice, or video, which carries voice), who may join, and whether the chat is kept. Whether it is private is shown and cannot be changed:
 *          it is decided when the cluster is made.
 * The shell wants everything stated every time (a setting left out is cleared), so one Save sends both tabs; what was typed on one tab is kept while the other is looked at.
 *
 *   Danger zone  archiving the cluster and, once archived, restoring it (LocalIdentity.cxArchive, the shell's cx.archive; the shell's question is part of the act, as for Save).
 *          An archived cluster is off the cluster list and read-only; nothing is deleted and an owner or an admin can restore it. There is no permanent delete: the cluster is
 *          part of its constellation's signed log, and the tab says so. Nothing on this tab needs Save, and it needs no key, so it works for a private cluster whose key this
 *          device does not hold. While the cluster is archived the Looks and Rules tabs are dimmed, with the sentence that says why, and Save is off.
 *
 * Not here yet: a header picture.
 *
 * A private cluster whose key this device does not hold cannot be read or changed: its fields are dimmed, the window says why and Save is off.
 *
 * Look: a morphic Window like ClusterMakeDialog (Arial 12 px, a light body, a white title), its frame in the green of the Clusters pill.
 *
 * Opened with lively.identity.ClusterSettingsDialog.open({ address, name, onSaved }): `address` is the cluster's address as the shell knows it, `name` its name for the
 * title, `onSaved(result)` is called with the shell's answer when the change was sent (the window is closed by then), `onChanged(result)` the same after an archive or a restore
 * (the answer is { address, archived, id, seq }). A second call for the same cluster brings the window
 * forward.
 *
 * Dependencies: lively.identity.LocalIdentity (cxRoom, cxRoomSet, cxArchive)
 */

module("lively.identity.ClusterSettingsDialog")
  .requires(
    "lively.identity.LocalIdentity",
    "lively.persistence.BuildSpec",
    "lively.morphic.Complete",
  )
  .toRun(function () {
    var GREEN = Color.rgb(46, 160, 90), GREEN_CSS = "#2ea05a";
    var SAVE_CSS = "#2f9e5b", SAVE_HOVER_CSS = "#278a4d";
    // The Danger zone tab is red (the owner's choice): a red fill with white words when it is the one shown, white with a red ring and red words when it is not.
    var RED = Color.rgb(200, 55, 45), RED_CSS = "#c8372d", RED_RING_CSS = "#e3a39e", RED_INK = Color.rgb(155, 44, 32);
    var BODY_W = 574, PAD = 18, ROW_GAP = 14, PILL_H = 28, BTN_H = 30, TAB_W = 124;
    var INNER_W = BODY_W - PAD * 2;
    var MAX_TITLE = 80, MAX_ACTIVITY = 40;
    var INK = Color.rgb(80, 80, 80), DARK = Color.rgb(30, 30, 30), SOFT = Color.rgb(106, 106, 114), WARN_INK = Color.rgb(138, 86, 10);
    var FONT = "Arial, sans-serif";

    // Plain Box/Text morphs default to draggable/droppable/grabbable (kernel CLAUDE.md: three flags, and every visible child)
    function noDrag(m) { m.draggingEnabled = false; m.droppingEnabled = false; m.grabbingEnabled = false; return m; }

    // Width of a short label in the window's font, measured on a canvas (a span's width read in the turn it was added can be 0: kernel CLAUDE.md)
    function textWidth(str, px, bold) {
      var ctx = document.createElement("canvas").getContext("2d");
      ctx.font = (bold ? "bold " : "") + px + "px " + FONT;
      return ctx.measureText(str).width;
    }

    // One piece of text at (x, y), w wide, its glyphs starting at x. o: { pt (points, 9 is 12 px), color, bold, italic, oneLine, lineH, gap, align }.
    // -> the y below it, with the gap.
    function text(owner, str, x, y, w, o) {
      o = o || {};
      var pt = o.pt || 9, lineH = o.lineH || 18;
      var lines = o.oneLine ? 1 : Math.max(1, Math.ceil(textWidth(str, pt * 4 / 3, o.bold) * 1.06 / Math.max(40, w - 8)));
      var t = new lively.morphic.Text(lively.rect(x - 4, y, w + 8, lines * lineH + 4), str);
      t.applyStyle({ allowInput: false, selectable: false, fontFamily: FONT, fontSize: pt, textColor: o.color || INK, fontWeight: o.bold ? "bold" : "normal",
        fontStyle: o.italic ? "italic" : "normal", align: o.align || "left", fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
      t.eventsAreIgnored = true;
      noDrag(t);
      owner.addMorph(t);
      if (o.oneLine) {
        var inner = t.renderContext().shapeNode.querySelector("div");
        if (inner) { inner.style.whiteSpace = "nowrap"; inner.style.overflow = "hidden"; }
      }
      o.morph = t;
      return y + lines * lineH + (o.gap === undefined ? 0 : o.gap);
    }

    // The window itself: a classic Window like PeerDialog, in the green of the Clusters pill, with rounder corners than the kernel's 7.
    lively.BuildSpec("lively.identity.ClusterSettingsWindow", {
      _BorderRadius: 14,
      _Extent: lively.pt(580, 520),
      _Fill: Color.rgb(46, 160, 90),   // GREEN above (a BuildSpec is rebuilt from its own text: it takes no module variable)
      _ZIndex: 1000,   // above every other morph (see LoginDialog)
      className: "lively.morphic.Window",
      contentOffset: lively.pt(3, 22),
      draggingEnabled: true,
      droppingEnabled: false,
      layout: { adjustForNewBounds: true },
      name: "IdentityClusterSettingsDialog",
      titleBar: "Cluster Settings",
      submorphs: [
        {
          _BorderColor: Color.rgb(95, 94, 95),
          _BorderRadius: 11,
          _BorderWidth: 1,
          _Extent: lively.pt(574, 492),
          _Fill: Color.rgb(243, 243, 243),
          _Position: lively.pt(3, 22),
          className: "lively.morphic.Box",
          layout: { adjustForNewBounds: true, resizeHeight: true, resizeWidth: true },
          name: "clusterSettingsContent",
          submorphs: [],
        },
      ],

      onFromBuildSpecCreated: function onFromBuildSpecCreated() {
        // see LoginDialog: skipping $super() leaves the window without a title bar
        $super();
        var STYLE_ID = "identity-accent-chrome-style";
        if (!document.getElementById(STYLE_ID)) {
          var styleEl = document.createElement("style");
          styleEl.id = STYLE_ID;
          styleEl.textContent = [
            ".Window.identity-accent-chrome .Text.window-title { color: #fff; }",
            ".Window.identity-accent-chrome.highlighted .Text.window-title { color: #fff; font-weight: bold; }",
          ].join("\n");
          document.head.appendChild(styleEl);
        }
        this.addStyleClassName("identity-accent-chrome");
        if (!document.getElementById("cluster-settings-style")) {
          var own = document.createElement("style");
          own.id = "cluster-settings-style";
          own.textContent = ".cluster-settings-dialog [data-cset=title], .cluster-settings-dialog [data-cset=title] *, .cluster-settings-dialog [data-cset=activity], " +
            ".cluster-settings-dialog [data-cset=activity] * { outline: none !important; }";
          document.head.appendChild(own);
        }
      },
    });

    Object.subclass("lively.identity.ClusterSettingsController",
      {
        initialize: function (o) {
          this._o = o || {};
          // state: loading (reading the cluster), ready, wait (private, key not held here), error (could not be read)
          this._st = "loading";
          this._room = null;
          this._why = "";
          this._tab = "looks";
          this._archived = false;
          this._v = { title: "", activity: "", pinned: false, media: "chat", join: "invite", ephemeral: false };
          this._fields = {};
          this._counters = {};
          this._busy = false;
          this._note = "";
          this._noteMorph = null;
          this._formH = 332;      // the height of the taller tab (Rules), so the window does not change height when the tabs are switched
          this._win = null;
          this._focus = true;
        },

        open: function () {
          var self = this, o = this._o;
          var win = this._win = lively.BuildSpec("lively.identity.ClusterSettingsWindow").createMorph();
          win._clusterSettings = this;
          win.openInWorldCenter();
          win.setTitle("Cluster Settings — " + (o.name || ""));
          this._render();
          lively.identity.localIdentity.cxRoom(o.address, function (err, r) {
            if (!self._win || !self._win.world()) return;      // closed meanwhile
            if (err || !r) { self._st = "error"; self._why = (err && err.message) || "This cluster could not be read."; self._render(); return; }
            self._room = r;
            self._archived = r.archived === true;
            var v = self._v;
            v.media = r.video ? "video" : r.voice ? "voice" : "chat";
            v.join = r.join === "open" ? "open" : "invite";
            v.ephemeral = r.ephemeral === true;
            if (r.lookState === "open" && r.look) { v.title = r.look.title || ""; v.activity = r.look.activity || ""; v.pinned = r.look.pinned === true; }
            if (r.lookState === "wait") { self._st = "wait"; self._why = r.why || "How this cluster looks is under a key this device does not hold."; }
            else {
              self._st = "ready";
              if (r.lookState === "broken") self._note = "The old look of this cluster could not be read, so saving sets a new one.";
            }
            self._render();
          });
        },

        close: function () { if (this._win && this._win.world()) this._win.remove(); },

        _content: function () { return this._win && this._win.get("clusterSettingsContent"); },

        // What is typed in the two text fields now (the content is drawn again after every choice, and the fields with it)
        _readFields: function () {
          var self = this;
          Object.keys(this._fields).forEach(function (k) {
            var f = self._fields[k];
            if (f && f.owner) self._v[k] = f.textString || "";
          });
        },

        // A tab: a pill 124 wide, filled green when it is the one shown (red for the Danger zone: `danger`).
        _tabPill: function (content, x, y, label, on, key, onClick, danger) {
          var b = noDrag(new lively.morphic.Box(lively.rect(x, y, TAB_W, PILL_H)));
          b.setFill(on ? (danger ? RED : GREEN) : Color.white);
          b.applyStyle({ borderWidth: 0, borderRadius: PILL_H / 2 });
          var t = new lively.morphic.Text(lively.rect(0, 5, TAB_W, 18), label);
          t.applyStyle({ allowInput: false, selectable: false, fontFamily: FONT, fontSize: 9, fontWeight: on ? "bold" : "normal", align: "center",
            textColor: on ? Color.white : danger ? RED_INK : Color.rgb(90, 90, 98), fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          t.eventsAreIgnored = true;
          noDrag(t);
          b.addMorph(t);
          b.onMouseDown = function () { onClick(); };
          content.addMorph(b);
          var node = b.renderContext().shapeNode;
          node.style.cursor = "pointer";
          node.style.background = on ? (danger ? RED_CSS : GREEN_CSS) : "#fff";
          node.style.boxShadow = on ? "none" : "inset 0 0 0 1px " + (danger ? RED_RING_CSS : "#dedee4");
          node.setAttribute("data-cset", "tab-" + key);
          node.setAttribute("role", "tab");
          node.setAttribute("aria-selected", on ? "true" : "false");
          node.setAttribute("aria-label", label);
          return b;
        },

        // One of a few choices side by side, drawn as a pill as wide as its words: the one that is on is green. -> the pill's width.
        _pill: function (owner, x, y, label, on, key, onClick) {
          var W = Math.ceil(textWidth(label, 12, false)) + 28;
          var b = noDrag(new lively.morphic.Box(lively.rect(x, y, W, PILL_H)));
          b.setFill(on ? GREEN : Color.white);
          b.applyStyle({ borderWidth: 0, borderRadius: PILL_H / 2 });
          var t = new lively.morphic.Text(lively.rect(0, 5, W, 18), label);
          t.applyStyle({ allowInput: false, selectable: false, fontFamily: FONT, fontSize: 9, align: "center", textColor: on ? Color.white : Color.rgb(70, 70, 70),
            fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          t.eventsAreIgnored = true;
          noDrag(t);
          b.addMorph(t);
          b.onMouseDown = function () { onClick(); };
          owner.addMorph(b);
          var inner = t.renderContext().shapeNode.querySelector("div");
          if (inner) { inner.style.whiteSpace = "nowrap"; inner.style.overflow = "hidden"; }
          var node = b.renderContext().shapeNode;
          node.style.cursor = "pointer";
          node.style.background = on ? GREEN_CSS : "#fff";
          node.style.boxShadow = on ? "none" : "inset 0 0 0 1px #cbcbcb";
          node.setAttribute("data-cset", key);
          node.setAttribute("role", "radio");
          node.setAttribute("aria-checked", on ? "true" : "false");
          node.setAttribute("aria-label", label);
          return W;
        },

        // A chip with a Material glyph and a word (Video, Voice, Chat): light green with a green ring and green ink when it is on.
        _chip: function (owner, x, y, glyph, label, on, key, onClick) {
          var W = 34 + Math.ceil(textWidth(label, 12, false)) + 14, H = 32;
          var ink = on ? Color.rgb(20, 120, 60) : Color.rgb(120, 120, 128);
          var chip = noDrag(new lively.morphic.Box(lively.rect(x, y, W, H)));
          chip.setFill(on ? Color.rgb(227, 246, 232) : Color.white);
          chip.applyStyle({ borderWidth: 0, borderRadius: H / 2 });
          // allowInput and selectable false keep the glyph a ligature (kernel RoomSettingsDialog: without them it is drawn as its literal name)
          var icon = new lively.morphic.Text(lively.rect(11, 6, 18, 20), glyph);
          icon.applyStyle({ fontFamily: "'Material Symbols Rounded'", fontSize: 12, textColor: ink, borderWidth: 0, allowInput: false, selectable: false, clipMode: "visible", fill: null });
          icon.eventsAreIgnored = true;
          noDrag(icon);
          chip.addMorph(icon);
          var lbl = new lively.morphic.Text(lively.rect(32, 7, W - 32, 18), label);
          lbl.applyStyle({ allowInput: false, selectable: false, fontFamily: FONT, fontSize: 9, textColor: ink, fontWeight: on ? "bold" : "normal", fill: null, borderWidth: 0 });
          lbl.eventsAreIgnored = true;
          noDrag(lbl);
          chip.addMorph(lbl);
          chip.onMouseDown = function () { onClick(); };
          owner.addMorph(chip);
          var node = chip.renderContext().shapeNode;
          node.style.cursor = "pointer";
          node.style.background = on ? "#e3f6e8" : "#fff";
          node.style.boxShadow = on ? "inset 0 0 0 1px " + GREEN_CSS : "inset 0 0 0 1px #cbcbcb";
          node.setAttribute("data-cset", key);
          node.setAttribute("role", "radio");
          node.setAttribute("aria-checked", on ? "true" : "false");
          node.setAttribute("aria-label", label);
          return W;
        },

        // A tick box with its words beside it and, under them, a line in grey. The whole row takes the press. -> the y below it.
        _tick: function (owner, x, y, w, label, sub, on, key, onClick) {
          var BOX = 18, TX = x + BOX + 10, TW = w - BOX - 10;
          var tb = noDrag(new lively.morphic.Box(lively.rect(x, y, BOX, BOX)));
          tb.setFill(on ? GREEN : Color.white);
          tb.applyStyle({ borderWidth: 0, borderRadius: 6 });
          tb.eventsAreIgnored = true;
          if (on) {
            var ck = lively.morphic.Text.makeLabel("check", { fontSize: 11, textColor: Color.white });
            ck.applyStyle({ fontFamily: "'Material Symbols Rounded'", borderWidth: 0 });
            ck.eventsAreIgnored = true;
            ck.setExtent(lively.pt(16, 16));
            ck.setPosition(lively.pt(1, 1));
            tb.addMorph(ck);
          }
          owner.addMorph(tb);
          if (!on) tb.renderContext().shapeNode.style.boxShadow = "inset 0 0 0 1px #b4b4bc";
          var yy = text(owner, label, TX, y, TW, { bold: true, color: DARK });
          if (sub) yy = text(owner, sub, TX, yy, TW, { pt: 7.875, color: SOFT, lineH: 14 });
          var hit = noDrag(new lively.morphic.Box(lively.rect(x, y, w, yy - y)));
          hit.applyStyle({ fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          hit.onMouseDown = function () { onClick(); };
          owner.addMorph(hit);
          var node = hit.renderContext().shapeNode;
          node.style.cursor = "pointer";
          node.setAttribute("data-cset", key);
          node.setAttribute("role", "checkbox");
          node.setAttribute("aria-checked", on ? "true" : "false");
          node.setAttribute("aria-label", label);
          return yy;
        },

        // A single-line text field in a round white box, with a counter at the right of the label row. key: "title" or "activity". -> the y below the box.
        _field: function (owner, y, label, key, max) {
          var self = this, v = this._v;
          text(owner, label, PAD, y, INNER_W - 80, { bold: true, oneLine: true });
          var counter = { morph: null };
          function counterText() { var n = (v[key] || "").length; return n + " / " + max; }
          var cm = new lively.morphic.Text(lively.rect(PAD + INNER_W - 84, y, 88, 18), counterText());
          cm.applyStyle({ allowInput: false, selectable: false, fontFamily: FONT, fontSize: 7.875, textColor: SOFT, align: "right", fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          cm.eventsAreIgnored = true;
          noDrag(cm);
          owner.addMorph(cm);
          function paintCounter() {
            cm.textString = counterText();
            cm.applyStyle({ textColor: (v[key] || "").length > max ? WARN_INK : SOFT });
          }
          paintCounter();
          y += 22;
          var nb = noDrag(new lively.morphic.Box(lively.rect(PAD, y, INNER_W, 32)));
          nb.setFill(Color.white);
          nb.applyStyle({ borderWidth: 0, borderRadius: 10 });
          owner.addMorph(nb);
          nb.renderContext().shapeNode.style.boxShadow = "inset 0 0 0 1px #cbcbcb";
          var field = new lively.morphic.Text(lively.rect(12, 7, INNER_W - 24, 18), v[key] || "");
          field.applyStyle({ allowInput: true, fixedWidth: true, fixedHeight: true, fontFamily: FONT, fontSize: 9, textColor: DARK, fill: null, borderWidth: 0 });
          field.beInputLine();
          var superKeyDown = field.onKeyDown;
          field.onKeyDown = function (evt) {
            // Enter saves (the shell's question follows); every other key is an edit, so the sentence about the last try goes
            if (evt.getKeyCode && evt.getKeyCode() === 13) { evt.stop(); self._save(); return true; }
            if (evt.isCommandKey && evt.isCommandKey() && (evt.getKeyChar() || "").toLowerCase() === "a") field.charsTyped = "";
            var result = superKeyDown.call(this, evt);
            if (self._noteMorph) { self._noteMorph.remove(); self._noteMorph = null; self._note = ""; self._fit(); }
            // the typed character is in the model a moment after its keydown, so the text is read again a frame later
            setTimeout(function () { if (self._fields[key] !== field) return; v[key] = field.textString || ""; paintCounter(); }, 16);
            return result;
          };
          nb.addMorph(field);
          var fnode = field.renderContext().shapeNode, nbNode = nb.renderContext().shapeNode;
          fnode.setAttribute("data-cset", key);
          // the browser's own outline would be drawn square inside the round box: the box's own border goes green instead (the same 1 px, so nothing moves)
          fnode.style.outline = "none";
          fnode.addEventListener("focusin", function () { self._lastFocus = key; nbNode.style.boxShadow = "inset 0 0 0 1px " + GREEN_CSS; });
          fnode.addEventListener("focusout", function () { nbNode.style.boxShadow = "inset 0 0 0 1px #cbcbcb"; });
          this._fields[key] = field;
          return y + 36;
        },

        _divider: function (owner, y) {
          var rule = noDrag(new lively.morphic.Box(lively.rect(PAD, y + 4, INNER_W, 1)));
          rule.setFill(Color.rgb(228, 228, 228));
          rule.applyStyle({ borderWidth: 0 });
          rule.eventsAreIgnored = true;
          owner.addMorph(rule);
          return y + 18;
        },

        // A round button: white with an inset grey ring, or (primary) green with white words, or (disabled) a flat grey that takes no press. -> the box, placed by the caller.
        // `ink` (a colour, optional) is the words' colour of a quiet button: the Danger zone's Archive button has red words.
        _button: function (label, onClick, primary, disabled, ink) {
          var W = Math.ceil(textWidth(label, 12, !!primary)) + (primary ? 40 : 36);
          var box = noDrag(new lively.morphic.Box(lively.rect(0, 0, W, BTN_H)));
          box.setFill(disabled ? Color.rgb(190, 198, 193) : primary ? GREEN : Color.white);
          box.applyStyle({ borderWidth: 0, borderRadius: BTN_H / 2 });
          var t = new lively.morphic.Text(lively.rect(0, 6, W, 18), label);
          t.applyStyle({ allowInput: false, selectable: false, fontFamily: FONT, fontSize: 9, fontWeight: primary ? "bold" : "normal", align: "center",
            textColor: primary ? Color.white : ink || Color.rgb(70, 70, 70), fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          t.eventsAreIgnored = true;
          noDrag(t);
          box.addMorph(t);
          if (!disabled) box.onMouseDown = function () { onClick(); };
          return box;
        },

        // The ring, the pointer and the colour under the pointer go on the real node once the box is in its owner (a border from the model comes out short at a fractional
        // pixel ratio and one written before addMorph is lost: kernel CLAUDE.md)
        _finishButton: function (box, primary, disabled) {
          var node = box.renderContext().shapeNode;
          if (disabled) { node.style.background = "#bec6c1"; node.style.cursor = "default"; node.setAttribute("aria-disabled", "true"); return; }
          node.style.cursor = "pointer";
          if (primary) {
            node.style.background = SAVE_CSS;
            node.addEventListener("mouseenter", function () { node.style.background = SAVE_HOVER_CSS; });
            node.addEventListener("mouseleave", function () { node.style.background = SAVE_CSS; });
            return;
          }
          node.style.boxShadow = "inset 0 0 0 1px #cbcbcb";
          node.addEventListener("mouseenter", function () { node.style.background = "#f3f4f6"; });
          node.addEventListener("mouseleave", function () { node.style.background = "#fff"; });
        },

        _switchTab: function (tab) {
          if (this._tab === tab) return;
          this._readFields();
          this._tab = tab;
          this._render();
        },

        // The tab's own content, drawn into `form` (local y from 0). -> its height.
        _drawLooks: function (form) {
          var self = this, v = this._v, r = this._room || {}, y = 0;
          y = this._field(form, y, "Name", "title", MAX_TITLE);
          y = text(form, "Shown at the top of its card and page. Its address does not change.", PAD, y, INNER_W, { pt: 7.875, color: SOFT, lineH: 14, gap: ROW_GAP });
          y = this._field(form, y, "Activity name (optional)", "activity", MAX_ACTIVITY);
          y = text(form, "A short line on its card.", PAD, y, INNER_W, { pt: 7.875, color: SOFT, lineH: 14, gap: 4 });
          y = this._divider(form, y);
          y = this._tick(form, PAD, y, INNER_W, "Pin this cluster", "Pinned clusters show first for everyone in this constellation.", v.pinned, "pinned",
            function () { self._readFields(); v.pinned = !v.pinned; self._render(); }) + 4;
          y = this._divider(form, y);
          y = text(form, r.sealed
            ? "Its name and activity line are sealed with the cluster's key: the host and everyone outside the cluster cannot read them."
            : "Its name and activity line are written in the clear: anybody who can read the host's log can read them, and that cannot be taken back.",
            PAD, y, INNER_W, { pt: 7.875, color: SOFT, lineH: 14 });
          return y;
        },

        _drawRules: function (form) {
          var self = this, v = this._v, r = this._room || {}, y = 0, parentName = r.parent ? "c/" + r.parent : "the constellation";
          function set(f, val) { return function () { self._readFields(); f(val); self._render(); }; }
          text(form, "Cluster Type", PAD, y, INNER_W, { bold: true, gap: 0 });
          y += 24;
          var x = PAD;
          // video always carries voice, and voice off cannot leave video on; chat is lit exactly when neither is
          x += this._chip(form, x, y, "videocam", "Video", v.media === "video", "media-video", set(function () { v.media = v.media === "video" ? "voice" : "video"; })) + 8;
          x += this._chip(form, x, y, "headset", "Voice", v.media === "voice" || v.media === "video", "media-voice", set(function () { v.media = v.media === "chat" ? "voice" : "chat"; })) + 8;
          this._chip(form, x, y, "chat", "Chat", v.media === "chat", "media-chat", set(function () { v.media = "chat"; }));
          y += 38;
          y = text(form, "Chat is a text-only cluster (neither voice nor video). Video always includes voice.", PAD, y, INNER_W, { pt: 7.875, color: SOFT, lineH: 14 });
          y = this._divider(form, y);

          text(form, "Access", PAD, y, INNER_W, { bold: true, gap: 0 });
          y += 24;
          x = PAD;
          x += this._pill(form, x, y, "Anyone in " + parentName, v.join === "open", "join-open", set(function () { v.join = "open"; })) + 8;
          this._pill(form, x, y, "Only people added by an admin", v.join === "invite", "join-invite", set(function () { v.join = "invite"; }));
          y += PILL_H + 6;
          y = text(form, v.join === "open" ? "Anybody in " + parentName + " can join the cluster." : "Only people an owner or an admin of the cluster adds can be in it.", PAD, y, INNER_W, { pt: 7.875, color: SOFT, lineH: 14 });
          y = this._divider(form, y);

          text(form, "Message retention", PAD, y, INNER_W, { bold: true, gap: 0 });
          y += 24;
          x = PAD;
          x += this._pill(form, x, y, "Persistent", !v.ephemeral, "keep-yes", set(function () { v.ephemeral = false; })) + 8;
          this._pill(form, x, y, "Ephemeral", v.ephemeral, "keep-no", set(function () { v.ephemeral = true; }));
          y += PILL_H + 6;
          y = text(form, v.ephemeral ? "The chat is not kept: nothing can be posted to the cluster." : "Posts are kept and can be read by whoever the cluster lets read them.", PAD, y, INNER_W, { pt: 7.875, color: SOFT, lineH: 14 });
          y = this._divider(form, y);

          text(form, "Encryption", PAD, y, INNER_W, { bold: true, gap: 0 });
          y += 22;
          y = text(form, r.sealed ? "Private. Sealed with a key only its members hold." : "Not private. Anybody who can read the host's log can read what is posted in it.", PAD, y, INNER_W, { color: DARK });
          y = text(form, "Set when the cluster is made. It cannot be changed here.", PAD, y, INNER_W, { pt: 7.875, color: SOFT, lineH: 14 });
          return y;
        },

        // The Danger zone: archive (or, when it is archived, restore) and why there is no delete. The press only asks the shell, which asks the person.
        _drawDanger: function (form) {
          var self = this, y = 0;
          function put(label, onClick, primary, ink, key) {
            var btn = self._button(self._busy ? (self._archived ? "Restoring…" : "Archiving…") : label, onClick, primary, self._busy, ink);
            btn.setPosition(lively.pt(PAD, y));
            form.addMorph(btn);
            self._finishButton(btn, primary, self._busy);
            btn.renderContext().shapeNode.setAttribute("data-cset", key);
            y += BTN_H + ROW_GAP;
          }
          if (this._archived) {
            y = text(form, "Restore this cluster", PAD, y, INNER_W, { bold: true, gap: 4 });
            y = text(form, "This cluster is archived. It is off the cluster list and read-only: nobody can post, join or call in it. Restoring puts it back on the list as it was.",
              PAD, y, INNER_W, { pt: 7.875, color: SOFT, lineH: 14, gap: ROW_GAP });
            put("Restore cluster", function () { self._archive(false); }, true, null, "restore");
          } else {
            y = text(form, "Archive this cluster", PAD, y, INNER_W, { bold: true, gap: 4 });
            y = text(form, "An archived cluster leaves the cluster list and becomes read-only: nobody can post, join or call in it. Nothing is deleted, what was written stays as it was, and an owner or an admin can restore it at any time.",
              PAD, y, INNER_W, { pt: 7.875, color: SOFT, lineH: 14, gap: ROW_GAP });
            put("Archive cluster", function () { self._archive(true); }, false, RED_INK, "archive");
          }
          y = this._divider(form, y);
          y = text(form, "There is no permanent delete", PAD, y, INNER_W, { bold: true, gap: 4 });
          y = text(form, "A cluster is part of its constellation's signed record, which cannot be rewritten, so it cannot be taken out. Archiving is how to put one away.",
            PAD, y, INNER_W, { pt: 7.875, color: SOFT, lineH: 14 });
          return y;
        },

        // The whole content is drawn again after each choice; the window is sized to it.
        _render: function () {
          var self = this, content = this._content(), st = this._st;
          if (!content) return;
          this._readFields();
          content.removeAllMorphs();
          this._fields = {};
          this._noteMorph = null;
          content.addStyleClassName("cluster-settings-dialog");
          var y = PAD;

          // the tabs
          this._tabPill(content, PAD, y, "Looks", this._tab === "looks", "looks", function () { self._switchTab("looks"); });
          this._tabPill(content, PAD + TAB_W + 8, y, "Rules", this._tab === "rules", "rules", function () { self._switchTab("rules"); });
          this._tabPill(content, PAD + (TAB_W + 8) * 2, y, "Danger zone", this._tab === "danger", "danger", function () { self._switchTab("danger"); }, true);
          y += PILL_H + ROW_GAP;

          // the tab's body, in a box of its own so it can be dimmed as a whole
          var form = noDrag(new lively.morphic.Box(lively.rect(0, y, BODY_W, 100)));
          form.setFill(Color.rgba(0, 0, 0, 0));
          form.applyStyle({ borderWidth: 0 });
          content.addMorph(form);
          var fh;
          if (st === "loading") fh = text(form, "Reading this cluster…", PAD, 0, INNER_W, { color: SOFT });
          else if (st === "error") fh = text(form, this._why, PAD, 0, INNER_W, { color: WARN_INK });
          else {
            fh = this._tab === "danger" ? this._drawDanger(form) : this._tab === "rules" ? this._drawRules(form) : this._drawLooks(form);
            // dimmed: a private cluster whose key is not here (its settings cannot be read) or an archived one (it cannot be changed); the Danger zone needs neither
            if (this._tab !== "danger" && (st === "wait" || this._archived)) {
              var fn = form.renderContext().shapeNode;
              fn.style.opacity = "0.45";
              fn.style.pointerEvents = "none";
              fn.setAttribute("aria-disabled", "true");
            }
          }
          this._formH = Math.max(this._formH, fh);
          form.setExtent(lively.pt(BODY_W, this._formH));
          y += this._formH + ROW_GAP;

          // what the shell (or the key) said, in a soft box
          var onDanger = this._tab === "danger";
          var message = onDanger ? this._note : st === "wait" ? this._why : this._archived ? "Restore this cluster to change its settings. Its Danger zone tab has the button." : this._note;
          if (message) {
            var lines = Math.max(1, Math.ceil(textWidth(message, 12, false) * 1.06 / (INNER_W - 32)));
            var nh = lines * 18 + 16;
            var nbx = noDrag(new lively.morphic.Box(lively.rect(PAD, y, INNER_W, nh)));
            nbx.setFill(Color.rgb(255, 244, 222));
            nbx.applyStyle({ borderWidth: 0, borderRadius: 10 });
            content.addMorph(nbx);
            text(nbx, message, 16, 8, INNER_W - 32, { color: WARN_INK });
            nbx.renderContext().shapeNode.setAttribute("data-cset", "note");
            nbx.renderContext().shapeNode.setAttribute("role", "alert");
            if (message === this._note) this._noteMorph = nbx;
            y += nh + ROW_GAP;
          }

          // Footer: a line, what will happen, and the two buttons
          var rule = noDrag(new lively.morphic.Box(lively.rect(PAD, y, INNER_W, 1)));
          rule.setFill(Color.rgb(222, 222, 222));
          rule.applyStyle({ borderWidth: 0 });
          rule.eventsAreIgnored = true;
          content.addMorph(rule);
          y += 13;
          var saveOff = st !== "ready" || this._archived, hint, btnsW;
          if (onDanger) {
            // nothing on this tab needs Save: one button that closes the window
            var closeBtn = this._button("Close", function () { self.close(); }, false, false);
            btnsW = closeBtn.getExtent().x;
            closeBtn.setPosition(lively.pt(BODY_W - PAD - btnsW, y));
            content.addMorph(closeBtn);
            this._finishButton(closeBtn, false, false);
            closeBtn.renderContext().shapeNode.setAttribute("data-cset", "close");
            hint = "You will be asked once before anything is sent. Nothing on this tab needs Save.";
          } else {
            var save = this._button(this._busy ? "Saving…" : "Save changes", function () { self._save(); }, true, saveOff);
            var cancel = this._button("Cancel", function () { self.close(); }, false, false);
            var sw = save.getExtent().x, cw = cancel.getExtent().x;
            btnsW = sw + cw + 8;
            save.setPosition(lively.pt(BODY_W - PAD - sw, y));
            content.addMorph(save);
            this._finishButton(save, true, saveOff);
            save.renderContext().shapeNode.setAttribute("data-cset", "save");
            cancel.setPosition(lively.pt(BODY_W - PAD - sw - 8 - cw, y));
            content.addMorph(cancel);
            this._finishButton(cancel, false, false);
            cancel.renderContext().shapeNode.setAttribute("data-cset", "cancel");
            hint = this._archived ? "Nothing can be saved while the cluster is archived." : st === "wait" ? "Nothing can be saved until this device holds the key." : "You will be asked once before anything is sent.";
          }
          text(content, hint, PAD, y + 1, BODY_W - PAD * 2 - btnsW - 12, { pt: 7.875, italic: true, color: SOFT, lineH: 14 });
          y += BTN_H + PAD - 2;

          this._height = y;
          this._fit();
          // the first time the title is where the caret goes; after a sentence from the shell the field the person was in gets it back (the redraw took it)
          if (this._refocus && this._fields[this._refocus]) { var rf = this._fields[this._refocus]; this._refocus = null; this._focus = false; rf.focus(); }
          else if (this._focus && this._fields.title && st === "ready" && this._tab === "looks") { this._focus = false; this._fields.title.focus(); }
        },

        // The window as high as its content needs; the first time it is put in the middle of the screen
        _fit: function () {
          var win = this._win, content = this._content();
          if (!win || !content || !this._height) return;
          win.setExtent(lively.pt(BODY_W + 6, this._height + 25));
          content.setExtent(lively.pt(BODY_W, this._height));
          var b = $world.visibleBounds ? $world.visibleBounds() : $world.getExtent().extentAsRectangle();
          if (!this._placed || this._placedFor !== this._st) {
            this._placed = true;
            this._placedFor = this._st;
            win.setPosition(lively.pt(Math.max(8, b.x + (b.width - (BODY_W + 6)) / 2), Math.max(8, b.y + (b.height - this._height - 25) / 2)));
          }
        },

        // Archive or restore: the shell asks the person first and sends one signed event; no key is needed, so this works in the "wait" state too. The window closes on success
        // and `onChanged` is told, so the lounge reads the list again; whatever the shell says about a refusal is shown in the box above the buttons.
        _archive: function (toArchived) {
          var self = this, o = this._o;
          if (this._busy || (this._st !== "ready" && this._st !== "wait")) return;
          this._busy = true;
          this._note = "";
          this._render();
          lively.identity.localIdentity.cxArchive({ address: o.address, archived: toArchived === true }, function (err, r) {
            self._busy = false;
            if (err || !r) {
              self._note = (err && err.message) || (toArchived ? "The cluster was not archived." : "The cluster was not restored.");
              if (self._win && self._win.world()) self._render();
              return;
            }
            self.close();
            if (typeof o.onChanged === "function") o.onChanged(r);
          });
        },

        // Send everything, as the shell wants it: the three settings, who may join, and the look with only the fields that have something in them
        _save: function () {
          var self = this, o = this._o, v = this._v;
          if (this._busy || this._st !== "ready" || this._archived) return;
          this._readFields();
          this._busy = true;
          this._note = "";
          this._render();
          var look = {}, title = (v.title || "").trim(), activity = (v.activity || "").trim();
          if (title) look.title = title;
          if (activity) look.activity = activity;
          if (v.pinned) look.pinned = true;
          var args = { address: o.address, voice: v.media !== "chat", video: v.media === "video", ephemeral: v.ephemeral, join: v.join, look: look };
          lively.identity.localIdentity.cxRoomSet(args, function (err, r) {
            self._busy = false;
            if (err || !r) {
              self._note = (err && err.message) || "The cluster was not changed.";
              self._refocus = self._tab === "looks" ? self._lastFocus : null;
              if (self._win && self._win.world()) self._render();      // closed meanwhile: the sentence is not wanted anywhere
              return;
            }
            self.close();
            if (typeof o.onSaved === "function") o.onSaved(r);
          });
        },
      });

    lively.identity.ClusterSettingsDialog = {
      open: function (o) {
        var open = $world.submorphs.filter(function (m) { return m.name === "IdentityClusterSettingsDialog"; })[0];
        if (open) {
          if (open._clusterSettings && open._clusterSettings._o.address === o.address) return open.comeForward();
          open.remove();
        }
        new lively.identity.ClusterSettingsController(o).open();
      },
    };
  });
