/**
 * lively.identity.ClusterMakeDialog
 *
 * The window that makes a CLUSTER (a room of a constellation), opened by the "New cluster" button of the lounge's Clusters panel when the lounge is read on this
 * device (ConstellationLounge local mode). It sends LocalIdentity.cxMakeRoom, the shell's cx.makeroom, and asks the person NOTHING of its own: the shell's question
 * is part of the act, and everything the shell can refuse it refuses in words before that question, which this window shows above its buttons.
 *
 * What is chosen: the name, who may join (only people an owner or an admin adds, or anyone in the constellation), what the cluster has (chat only, voice, or voice and
 * video: video carries voice, so it is one choice), whether the chat is kept, and whether it is private (sealed with a key only its members hold; its first key is made
 * in the same act; it starts ON, and a cluster of a private constellation is private too, so there it cannot be turned off). A private cluster may let people who join
 * later read what came before.
 *
 * Look: a morphic Window like PeerDialog (Arial 12 px, a light body, a white title), its frame in the green of the Clusters pill, rounded inside and out. Pills are as wide
 * as their words; every tick box sits in one column with its words beside it.
 *
 * Opened with lively.identity.ClusterMakeDialog.open({ address, parentName, parentPrivate, onMade }): `address` is the constellation's address as the shell knows it,
 * `parentName` the name shown ("c/plaza"), `onMade(result)` is called with the shell's answer when the cluster was made (the window is closed by then). A second call
 * while the window is open brings it forward.
 *
 * Dependencies: lively.identity.LocalIdentity (cxMakeRoom)
 */

module("lively.identity.ClusterMakeDialog")
  .requires(
    "lively.identity.LocalIdentity",
    "lively.persistence.BuildSpec",
    "lively.morphic.Complete",
  )
  .toRun(function () {
    // the green of the Clusters pill in the lounge (ROOM_GREEN there), and the shade it goes under the pointer
    var GREEN = Color.rgb(46, 160, 90), GREEN_CSS = "#2ea05a", GREEN_HOVER_CSS = "#28904f";
    var BODY_W = 474, PAD = 16, LABEL_W = 104, COL_GAP = 12, ROW_GAP = 14, PILL_H = 28, BTN_H = 30;
    var CX = PAD + LABEL_W + COL_GAP, CW = BODY_W - PAD - CX, INNER_W = BODY_W - PAD * 2;
    var INK = Color.rgb(70, 70, 70), DARK = Color.rgb(30, 30, 30), SOFT = Color.rgb(106, 106, 114), WARN_INK = Color.rgb(138, 86, 10);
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
      return y + lines * lineH + (o.gap === undefined ? 0 : o.gap);
    }

    // The window itself: a classic Window like PeerDialog, in the green of the Clusters pill, with rounder corners than the kernel's 7.
    lively.BuildSpec("lively.identity.ClusterMakeWindow", {
      _BorderRadius: 14,
      _Extent: lively.pt(480, 440),
      _Fill: Color.rgb(46, 160, 90),   // GREEN above (a BuildSpec is rebuilt from its own text: it takes no module variable)
      _ZIndex: 1000,   // above every other morph (see LoginDialog)
      className: "lively.morphic.Window",
      contentOffset: lively.pt(3, 22),
      draggingEnabled: true,
      droppingEnabled: false,
      layout: { adjustForNewBounds: true },
      name: "IdentityClusterMakeDialog",
      titleBar: "New cluster",
      submorphs: [
        {
          _BorderRadius: 11,
          _Extent: lively.pt(474, 412),
          _Fill: Color.rgb(250, 250, 250),
          _Position: lively.pt(3, 22),
          className: "lively.morphic.Box",
          layout: { adjustForNewBounds: true, resizeHeight: true, resizeWidth: true },
          name: "clusterMakeContent",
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
        if (!document.getElementById("cluster-make-style")) {
          var own = document.createElement("style");
          own.id = "cluster-make-style";
          own.textContent = ".cluster-make-dialog [data-make=name], .cluster-make-dialog [data-make=name] * { outline: none !important; }";
          document.head.appendChild(own);
        }
      },
    });

    Object.subclass("lively.identity.ClusterMakeController",
      {
        initialize: function (o) {
          this._o = o || {};
          // sealed starts ON for every cluster. Only a private cluster can be written in (the shell sends no line of chat to one that is not private, because the host keeps the log of
          // such a cluster in the clear), and "by invitation" only says who may join, so a cluster that LOOKS member-only must not be made unsealed by leaving a box alone. For a cluster of a
          // private constellation it also stays on: the row is locked.
          this._mk = { name: "", join: "invite", media: "chat", ephemeral: false, sealed: true, history: false, busy: false, note: "", noteMorph: null, field: null, focus: true };
          this._win = null;
        },

        open: function () {
          var self = this;
          var win = this._win = lively.BuildSpec("lively.identity.ClusterMakeWindow").createMorph();
          win._clusterMake = this;
          win.openInWorldCenter();
          this._render();
        },

        close: function () { if (this._win && this._win.world()) this._win.remove(); },

        _content: function () { return this._win && this._win.get("clusterMakeContent"); },

        // What is typed in the name field now (the content is drawn again after every choice, and the field with it)
        _readName: function () {
          var mk = this._mk;
          if (mk.field && mk.field.owner) mk.name = mk.field.textString || "";
        },

        // One of a few choices side by side, drawn as a pill as wide as its words: the one that is on is green. -> the pill's width.
        _pill: function (content, x, y, label, on, key, onClick) {
          var W = Math.ceil(textWidth(label, 12, false)) + 28;
          var b = noDrag(new lively.morphic.Box(lively.rect(x, y, W, PILL_H)));
          b.setFill(on ? GREEN : Color.white);
          b.applyStyle({ borderWidth: 0, borderRadius: PILL_H / 2 });
          var t = new lively.morphic.Text(lively.rect(0, 5, W, 18), label);
          t.applyStyle({ allowInput: false, selectable: false, fontFamily: FONT, fontSize: 9, align: "center", textColor: on ? Color.white : INK,
            fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          t.eventsAreIgnored = true;
          noDrag(t);
          b.addMorph(t);
          b.onMouseDown = function () { onClick(); };
          content.addMorph(b);
          var inner = t.renderContext().shapeNode.querySelector("div");
          if (inner) { inner.style.whiteSpace = "nowrap"; inner.style.overflow = "hidden"; }
          var node = b.renderContext().shapeNode;
          node.style.cursor = "pointer";
          node.style.background = on ? GREEN_CSS : "#fff";
          node.style.boxShadow = on ? "none" : "inset 0 0 0 1px #cbcbcb";
          node.setAttribute("data-make", key);
          node.setAttribute("role", "radio");
          node.setAttribute("aria-checked", on ? "true" : "false");
          node.setAttribute("aria-label", label);
          return W;
        },

        // A tick box with its words beside it and, under them, a line in grey. Every one sits at x, so the boxes make one column. `locked` is on and cannot be changed
        // (a cluster of a private constellation is private). The whole row takes the press. -> the y below it.
        _tick: function (content, x, y, w, label, sub, on, key, locked, onClick) {
          var BOX = 18, TX = x + BOX + 10, TW = w - BOX - 10;
          var tb = noDrag(new lively.morphic.Box(lively.rect(x, y, BOX, BOX)));
          tb.setFill(on ? (locked ? Color.rgb(154, 154, 162) : GREEN) : Color.white);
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
          content.addMorph(tb);
          if (!on) tb.renderContext().shapeNode.style.boxShadow = "inset 0 0 0 1px #b4b4bc";
          var yy = text(content, label, TX, y, TW, { bold: true, color: locked ? SOFT : DARK });
          if (sub) yy = text(content, sub, TX, yy, TW, { pt: 7.875, color: SOFT, lineH: 14 });
          var hit = noDrag(new lively.morphic.Box(lively.rect(x, y, w, yy - y)));
          hit.applyStyle({ fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          if (!locked) hit.onMouseDown = function () { onClick(); };
          content.addMorph(hit);
          var node = hit.renderContext().shapeNode;
          node.style.cursor = locked ? "default" : "pointer";
          node.setAttribute("data-make", key);
          node.setAttribute("role", "checkbox");
          node.setAttribute("aria-checked", on ? "true" : "false");
          node.setAttribute("aria-label", label);
          if (locked) node.setAttribute("aria-disabled", "true");
          return yy;
        },

        // A round button: white with an inset grey ring, or (primary) green with white words. -> the box, placed by the caller.
        _button: function (label, onClick, primary) {
          var W = Math.ceil(textWidth(label, 12, !!primary)) + (primary ? 40 : 36);
          var box = noDrag(new lively.morphic.Box(lively.rect(0, 0, W, BTN_H)));
          box.setFill(primary ? GREEN : Color.white);
          box.applyStyle({ borderWidth: 0, borderRadius: BTN_H / 2 });
          var t = new lively.morphic.Text(lively.rect(0, 6, W, 18), label);
          t.applyStyle({ allowInput: false, selectable: false, fontFamily: FONT, fontSize: 9, fontWeight: primary ? "bold" : "normal", align: "center",
            textColor: primary ? Color.white : INK, fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          t.eventsAreIgnored = true;
          noDrag(t);
          box.addMorph(t);
          box.onMouseDown = function () { onClick(); };
          return box;
        },

        // The ring, the pointer and the colour under the pointer go on the real node once the box is in its owner (a border from the model comes out short at a fractional
        // pixel ratio and one written before addMorph is lost: kernel CLAUDE.md)
        _finishButton: function (box, primary) {
          var node = box.renderContext().shapeNode;
          node.style.cursor = "pointer";
          if (primary) {
            node.style.background = GREEN_CSS;
            node.addEventListener("mouseenter", function () { node.style.background = GREEN_HOVER_CSS; });
            node.addEventListener("mouseleave", function () { node.style.background = GREEN_CSS; });
            return;
          }
          node.style.boxShadow = "inset 0 0 0 1px #cbcbcb";
          node.addEventListener("mouseenter", function () { node.style.background = "#f3f4f6"; });
          node.addEventListener("mouseleave", function () { node.style.background = "#fff"; });
        },

        // The whole content is drawn again after each choice; the window is sized to it. The window's extent is set first (its layout stretches the content by the change of
        // its height), the content's last.
        _render: function () {
          var self = this, content = this._content(), mk = this._mk, o = this._o;
          if (!content) return;
          this._readName();
          content.removeAllMorphs();
          content.addStyleClassName("cluster-make-dialog");
          var parentName = o.parentName || "", parentPrivate = o.parentPrivate === true;
          var y = PAD;

          y = text(content, "A smaller room inside " + parentName + ", with its own people.", PAD, y, INNER_W, { color: SOFT, gap: ROW_GAP });

          // Name
          text(content, "Name", PAD, y + 7, LABEL_W, { oneLine: true });
          var nb = noDrag(new lively.morphic.Box(lively.rect(CX, y, CW, 32)));
          nb.setFill(Color.white);
          nb.applyStyle({ borderWidth: 0, borderRadius: 10 });
          content.addMorph(nb);
          nb.renderContext().shapeNode.style.boxShadow = "inset 0 0 0 1px #cbcbcb";
          var placeholder = lively.morphic.Text.makeLabel("for example studio", { fontSize: 9, textColor: Color.rgb(138, 138, 146) });
          placeholder.applyStyle({ fontFamily: FONT });
          placeholder.eventsAreIgnored = true;
          placeholder.setExtent(lively.pt(CW - 24, 18));
          placeholder.setPosition(lively.pt(12, 7));
          nb.addMorph(placeholder);
          placeholder.setVisible(!mk.name);
          var field = new lively.morphic.Text(lively.rect(12, 7, CW - 24, 18), mk.name || "");
          field.applyStyle({ allowInput: true, fixedWidth: true, fixedHeight: true, fontFamily: FONT, fontSize: 9, textColor: DARK, fill: null, borderWidth: 0 });
          field.beInputLine();
          var superKeyDown = field.onKeyDown;
          field.onKeyDown = function (evt) {
            // Enter makes it (the shell's question follows); every other key is an edit, so the sentence about the last try goes
            if (evt.getKeyCode && evt.getKeyCode() === 13) { evt.stop(); self._make(); return true; }
            if (evt.isCommandKey && evt.isCommandKey() && (evt.getKeyChar() || "").toLowerCase() === "a") field.charsTyped = "";
            var result = superKeyDown.call(this, evt);
            if (mk.noteMorph) { mk.noteMorph.remove(); mk.noteMorph = null; mk.note = ""; self._fit(); }
            // the typed character is in the model a moment after its keydown, so the text is read again a frame later
            setTimeout(function () { if (mk.field !== field) return; mk.name = field.textString || ""; placeholder.setVisible(!mk.name); }, 16);
            return result;
          };
          nb.addMorph(field);
          var fnode = field.renderContext().shapeNode, nbNode = nb.renderContext().shapeNode;
          fnode.setAttribute("data-make", "name");
          // the browser's own outline would be drawn square inside the round box: the box's own border goes green instead (the same 1 px, so nothing moves)
          fnode.style.outline = "none";
          fnode.addEventListener("focusin", function () { nbNode.style.boxShadow = "inset 0 0 0 1px " + GREEN_CSS; });
          fnode.addEventListener("focusout", function () { nbNode.style.boxShadow = "inset 0 0 0 1px #cbcbcb"; });
          mk.field = field;
          y += 36;
          y = text(content, "3 to 32 letters, digits and hyphens.", CX, y, CW, { pt: 7.875, color: SOFT, lineH: 14, gap: ROW_GAP });

          // Choices side by side, hugging their words; they wrap onto the next line when they do not fit
          function choices(list) {
            var x = CX, rowTop = y;
            list.forEach(function (c) {
              var W = Math.ceil(textWidth(c.label, 12, false)) + 28;
              if (x > CX && x + W > CX + CW) { x = CX; rowTop += PILL_H + 6; }
              self._pill(content, x, rowTop, c.label, c.on, c.key, c.go);
              x += W + 8;
            });
            y = rowTop + PILL_H + ROW_GAP;
          }
          function pick(f, v) { return function () { mk[f] = v; self._render(); }; }

          text(content, "Who can join", PAD, y + 5, LABEL_W, { oneLine: true });
          choices([
            { label: "Only people I add", on: mk.join === "invite", key: "join-invite", go: pick("join", "invite") },
            { label: "Anyone in " + parentName, on: mk.join === "open", key: "join-open", go: pick("join", "open") },
          ]);
          text(content, "What it has", PAD, y + 5, LABEL_W, { oneLine: true });
          choices([
            { label: "Chat only", on: mk.media === "chat", key: "media-chat", go: pick("media", "chat") },
            { label: "Voice", on: mk.media === "voice", key: "media-voice", go: pick("media", "voice") },
            { label: "Voice and video", on: mk.media === "video", key: "media-video", go: pick("media", "video") },
          ]);
          y = this._tick(content, CX, y, CW, "Chat is not kept", "Nothing can be posted to it.", mk.ephemeral, "ephemeral", false,
            function () { mk.ephemeral = !mk.ephemeral; self._render(); }) + ROW_GAP;

          // Private: a cluster of a private constellation is private too
          text(content, "Private", PAD, y, LABEL_W, { oneLine: true });
          if (parentPrivate) {
            y = this._tick(content, CX, y, CW, "Yes, like " + parentName, "A cluster of a private constellation is private too.", true, "private", true, null);
          } else {
            y = this._tick(content, CX, y, CW, "Sealed with a key only its members hold", "Without it nothing in the cluster is sealed: anybody who can read the host's log can read it, and no chat can be written in it.", mk.sealed, "private",
              false, function () { mk.sealed = !mk.sealed; if (!mk.sealed) mk.history = false; self._render(); });
          }
          if (mk.sealed) {
            y += 12;
            y = this._tick(content, CX, y, CW, "New people can read what came before", "Each person added later is given the earlier keys too.", mk.history, "history", false,
              function () { mk.history = !mk.history; self._render(); });
          }
          y += ROW_GAP;

          // What the shell said about the last try, in a soft box
          mk.noteMorph = null;
          if (mk.note) {
            var lines = Math.max(1, Math.ceil(textWidth(mk.note, 12, false) * 1.06 / (INNER_W - 32)));
            var nh = lines * 18 + 16;
            var nbx = noDrag(new lively.morphic.Box(lively.rect(PAD, y, INNER_W, nh)));
            nbx.setFill(Color.rgb(255, 244, 222));
            nbx.applyStyle({ borderWidth: 0, borderRadius: 10 });
            content.addMorph(nbx);
            text(nbx, mk.note, 16, 8, INNER_W - 32, { color: WARN_INK });
            nbx.renderContext().shapeNode.setAttribute("data-make", "note");
            nbx.renderContext().shapeNode.setAttribute("role", "alert");
            mk.noteMorph = nbx;
            y += nh + ROW_GAP;
          }

          // Footer: a line, what will happen, and the two buttons
          var rule = noDrag(new lively.morphic.Box(lively.rect(PAD, y, INNER_W, 1)));
          rule.setFill(Color.rgb(228, 228, 228));
          rule.applyStyle({ borderWidth: 0 });
          rule.eventsAreIgnored = true;
          content.addMorph(rule);
          y += 13;
          var make = this._button(mk.busy ? "Making…" : "Make cluster", function () { self._make(); }, true);
          var cancel = this._button("Cancel", function () { self.close(); }, false);
          var mw = make.getExtent().x, cw = cancel.getExtent().x;
          make.setPosition(lively.pt(BODY_W - PAD - mw, y));
          content.addMorph(make);
          this._finishButton(make, true);
          make.renderContext().shapeNode.setAttribute("data-make", "make");
          cancel.setPosition(lively.pt(BODY_W - PAD - mw - 8 - cw, y));
          content.addMorph(cancel);
          this._finishButton(cancel, false);
          cancel.renderContext().shapeNode.setAttribute("data-make", "cancel");
          text(content, "You will be asked once before anything is sent.", PAD, y + 1, BODY_W - PAD * 2 - mw - cw - 8 - 12, { pt: 7.875, italic: true, color: SOFT, lineH: 14 });
          y += BTN_H + PAD - 2;

          this._height = y;
          this._fit();
          if (mk.focus) { mk.focus = false; field.focus(); }
        },

        // The window as high as its content needs; the first time it is put in the middle of the screen
        _fit: function () {
          var win = this._win, content = this._content();
          if (!win || !content || !this._height) return;
          win.setExtent(lively.pt(BODY_W + 6, this._height + 25));
          content.setExtent(lively.pt(BODY_W, this._height));
          if (!this._placed) {
            this._placed = true;
            var b = $world.visibleBounds ? $world.visibleBounds() : $world.getExtent().extentAsRectangle();
            win.setPosition(lively.pt(Math.max(8, b.x + (b.width - (BODY_W + 6)) / 2), Math.max(8, b.y + (b.height - this._height - 25) / 2)));
          }
        },

        _make: function () {
          var self = this, mk = this._mk, o = this._o;
          if (mk.busy) return;
          this._readName();
          mk.busy = true;
          mk.note = "";
          this._render();
          var args = { parent: o.address, name: mk.name, join: mk.join, sealed: mk.sealed, history: mk.sealed && mk.history,
            voice: mk.media !== "chat", video: mk.media === "video", ephemeral: mk.ephemeral };
          lively.identity.localIdentity.cxMakeRoom(args, function (err, r) {
            mk.busy = false;
            if (err || !r) {
              mk.note = (err && err.message) || "The cluster was not made.";
              if (self._win && self._win.world()) self._render();      // closed meanwhile: the sentence is not wanted anywhere
              return;
            }
            self.close();
            if (typeof o.onMade === "function") o.onMade(r);
          });
        },
      });

    lively.identity.ClusterMakeDialog = {
      open: function (o) {
        var open = $world.submorphs.filter(function (m) { return m.name === "IdentityClusterMakeDialog"; })[0];
        if (open) return open.comeForward();
        new lively.identity.ClusterMakeController(o).open();
      },
    };
  });
