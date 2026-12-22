/**
 * lively.identity.WebIDDialog
 *
 * The "webIDs" window: the names a keo-server host keeps for this identity, written name@host. Opened from the "Manage" link
 * of the profile window (ProfileCard, local mode only). A webID is claimed, left or moved to another host here; nothing else on the
 * device touches a host.
 *
 * What this window does NOT do: talk to a host, hold a key, or decide anything. It asks the shell (lively.identity.localIdentity
 * hostRecords / hostClaim / hostRelease / hostMove over the bridge) and draws what the shell answers. The shell puts the person a question
 * of its own before any claim, leave or move, drawn outside the world, and then asks for the passkey, so a click here is a request,
 * never the act. Every sentence the shell or a host sends back (a refusal, a name already taken) is shown as it comes.
 *
 * Look: the same frame as the profile window (pink fill showing as a margin around a white pane, a title bar of white text), the
 * profile's card fill and border for the list, its pill buttons and its input lines. Sizes are points as everywhere in this
 * kernel (px * 0.75). The claim button is green with white text, the repo's rule for a primary button; the rest of the profile's
 * buttons are pink. A webID is "Held" and says since when (the day the host granted it): a name has no expiry and
 * nothing here renews anything, so there is no "ends soon" or "ran out". What the host says NOW is the host's to say; this window
 * only shows what this device kept.
 *
 * Built like ProfileCard: the whole pane is rebuilt on every change, from data kept on the window. Anything a method needs from
 * outside its own body is reached through this.* or a fully qualified global, never a module variable (BuildSpec methods are
 * rebuilt from source text and lose their closure).
 *
 * Open: lively.identity.WebIDDialog.open({ card })   card = the profile window to refresh after a change (optional)
 */

module("lively.identity.WebIDDialog")
  .requires(
    "lively.identity.DID",
    "lively.identity.LocalIdentity",
    "lively.identity.PostCardUtils",
    "lively.persistence.BuildSpec",
    "lively.morphic.Complete",
  )
  .toRun(function () {

    lively.BuildSpec("lively.identity.WebIDDialog", {
      _Extent:         lively.pt(600, 420),
      _BorderRadius:   10,
      // Fill-frame/mat technique (ProfileCard.js): the window's own fill shows through as the coloured margin.
      _Fill:           Color.rgb(0xCC, 0x00, 0x57),
      className:       "lively.morphic.Window",
      contentOffset:   lively.pt(3, 22),
      draggingEnabled: true,
      droppingEnabled: false,
      layout:          { adjustForNewBounds: true },
      name:            "WebIDWindow",

      submorphs: [{
        _Extent:       lively.pt(594, 395),
        _Fill:         Color.rgb(255, 255, 255),
        _Position:     lively.pt(3, 22),
        _BorderRadius: 10,
        className:     "lively.morphic.Box",
        layout:    { adjustForNewBounds: true, resizeHeight: true, resizeWidth: true },
        name:      "WebIDPane",
        submorphs: [],
      }],

      onFromBuildSpecCreated: function onFromBuildSpecCreated() {
        this.targetMorph  = this.get("WebIDPane");
        this._isWebIDWindow = true;
        this._items       = null;      // what the shell holds: null until read, then a list
        this._busy        = false;     // a claim or a leave is waiting on the person
        this._note        = null;      // { kind: 'error' | 'info' | 'ok' | 'busy', text }
        this._draft       = { name: "", host: "" };
        this._card        = null;
        if (this.doNotSerialize && this.doNotSerialize.indexOf("_card") === -1) this.doNotSerialize.push("_card");
        var titleBar = this.makeTitleBar("webIDs", this.getExtent().x);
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

      load: function load() {
        var self = this;
        if (!lively.identity.localIdentity.isAvailable()) {
          self._items = null;
          self._note = { kind: "error", text: "webIDs need the keo app: there is no shell to ask." };
          self._render();
          return;
        }
        lively.identity.localIdentity.hostRecords(function (err, list) {
          if (err) {
            self._items = null;
            self._note = { kind: "error", text: "Could not read your webIDs: " + (err.message || err) };
          } else {
            self._items = Array.isArray(list) ? list : [];
          }
          self._render();
        });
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

      // A pill button the way the profile window draws them: 26 high, fully rounded, 12 pt. kind: "primary" (green), "pink", "plain".
      _pill: function (owner, label, x, y, w, kind, name) {
        var fill = Color.white, edge = Color.rgb(204, 0, 87), ink = [204, 0, 87];
        if (kind === "primary") { fill = Color.rgb(0x2f, 0x9e, 0x5b); edge = fill; ink = [255, 255, 255]; }
        if (kind === "plain")   { edge = Color.rgb(90, 90, 98); ink = [90, 90, 98]; }
        var b = new lively.morphic.Button(lively.rect(x, y, w, 26), label);
        b.applyStyle({ fill: fill, borderColor: edge, borderRadius: 13, fontSize: 12, textColor: Color.rgb(ink[0], ink[1], ink[2]), borderWidth: 1 });
        b.setAppearanceStylingMode(false);
        b.setBorderStylingMode(false);
        if (name) b.name = name;
        b._ink = ink;
        owner.addMorph(b);
        this._tint(b, ink[0], ink[1], ink[2]);
        return b;
      },

      // The words and colour of one record: held since the day the host granted it. A record has no expiry; `rec.time` is when the
      // host said it, and the name itself is the host's to keep.
      _describe: function (rec) {
        var months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        var t = Date.parse(rec.time), d = new Date(t);
        if (isNaN(t)) return { icon: "help", word: "Not confirmed", more: "", rgb: [170, 130, 20] };
        return { icon: "check_circle", word: "Held", more: "since " + months[d.getMonth()] + " " + d.getDate(), rgb: [46, 125, 50] };
      },

      // ── the pane ─────────────────────────────────────────────────────────────

      _render: function _render() {
        var self = this;
        var pane = this.targetMorph;
        if (!pane) return;

        // What was typed survives the rebuild.
        var oldName = pane.get("webidName"), oldHost = pane.get("webidHost");
        if (oldName) self._draft.name = oldName.textString;
        if (oldHost) self._draft.host = oldHost.textString;
        // ...except after a claim went through: the name is spent, the host stays for the next one
        if (self._clearName) { self._draft.name = ""; self._clearName = false; }
        pane.removeAllMorphs();
        pane._win = self;
        if (pane.doNotSerialize && pane.doNotSerialize.indexOf("_win") === -1) pane.doNotSerialize.push("_win");

        var pw = pane.getExtent().x;
        var user = lively.identity.did.currentUser();
        var did = (user && user.did) || self._did || "";
        var items = self._items;
        var ROW_H = 56, ROW_GAP = 8, MAX_ROWS = 3;

        // header: the identity's picture and short DID, as the profile window shows them
        var av = new lively.morphic.Image(lively.rect(12, 14, 36, 36));
        if (did) av.setImageURL(lively.identity.postCardUtils.identiconDataUrl(did, 36));
        av.applyStyle({ borderRadius: 18, borderWidth: 0, clipMode: "hidden" });
        av.eventsAreIgnored = true;
        pane.addMorph(av);
        pane.addMorph(self._txt(self._label || "Your webIDs", 58, 12, pw - 70, 24, 13, 20, 20, 20, true));
        pane.addMorph(self._txt(did ? lively.identity.localIdentity.shortDid(did) + " · the names hosts keep for this identity" : "", 58, 34, pw - 70, 16, 10, 120, 120, 120, false));

        // the list: the profile's soft card fill, white rows with the same border
        var rows = items ? items.length : 0;
        var shown = Math.min(rows, MAX_ROWS);
        var boxH = items === null ? 60 : rows === 0 ? 96 : shown * (ROW_H + ROW_GAP) + ROW_GAP;
        var box = new lively.morphic.Box(lively.rect(12, 66, pw - 24, boxH));
        box.name = "webidList";
        box.applyStyle({ fill: Color.rgb(247, 246, 249), borderRadius: 12, borderColor: Color.rgb(232, 230, 236), borderWidth: 1 });
        box.draggingEnabled = false; box.droppingEnabled = false; box.grabbingEnabled = false;
        if (rows > MAX_ROWS) box.applyStyle({ clipMode: "auto" });
        pane.addMorph(box);

        if (items === null) {
          box.addMorph(self._txt(self._note && self._note.kind === "error" ? self._note.text : "Reading your webIDs ...", 16, 20, pw - 56, 20, 11, 120, 120, 120, false));
        } else if (rows === 0) {
          box.addMorph(self._ico("alternate_email", (pw - 24) / 2 - 12, 8, 24, 204, 0, 87));
          var t1 = self._txt("You hold no webID yet", 0, 40, pw - 26, 20, 12, 30, 30, 30, true);
          t1.applyStyle({ align: "center" });
          box.addMorph(t1);
          var t2 = self._txt("Pick a name and the host that should keep it. It shows up here once the host agrees.", 20, 62, pw - 66, 30, 10, 120, 120, 120, false);
          t2.applyStyle({ align: "center" });
          box.addMorph(t2);
        } else {
          items.forEach(function (rec, i) {
            var rowY = ROW_GAP + i * (ROW_H + ROW_GAP);
            var rowW = pw - 24 - 16 - (rows > MAX_ROWS ? 14 : 0);
            var row = new lively.morphic.Box(lively.rect(8, rowY, rowW, ROW_H));
            row.name = "webidRow";
            row.applyStyle({ fill: Color.white, borderRadius: 10, borderColor: Color.rgb(232, 230, 236), borderWidth: 1 });
            row.draggingEnabled = false; row.droppingEnabled = false; row.grabbingEnabled = false;
            box.addMorph(row);
            var info = self._describe(rec);
            row.addMorph(self._ico("alternate_email", 12, 14, 18, 204, 0, 87));
            row.addMorph(self._txt(rec.address, 42, 5, rowW - 230, 22, 12, 30, 30, 30, true));
            row.addMorph(self._ico(info.icon, 42, 28, 14, info.rgb[0], info.rgb[1], info.rgb[2]));
            var wordW = self._textW(info.word, 10, false) + 14;
            row.addMorph(self._txt(info.word, 58, 28, wordW, 18, 10, info.rgb[0], info.rgb[1], info.rgb[2], false));
            if (info.more) row.addMorph(self._txt("· " + info.more, 58 + wordW, 28, 160, 18, 10, 120, 120, 120, false));
            var leave = self._pill(row, "Leave", rowW - 84, 14, 72, "pink", "webidLeave");
            leave._address = rec.address;
            leave.addScript(function doAction() {
              var win = lively.identity.WebIDDialog.windowOf(this);
              if (win) win._doLeave(this._address);
            });
            lively.bindings.connect(leave, "fire", leave, "doAction");
            if (self._busy) leave.setActive(false);
            // Move reads the Name and Host boxes below (the host is needed; an empty name keeps the name), so one pair of boxes serves both.
            var mv = self._pill(row, "Move", rowW - 162, 14, 72, "pink", "webidMove");
            mv._address = rec.address;
            mv.addScript(function doAction() {
              var win = lively.identity.WebIDDialog.windowOf(this);
              if (win) win._doMove(this._address);
            });
            lively.bindings.connect(mv, "fire", mv, "doAction");
            if (self._busy) mv.setActive(false);
          });
        }

        // claim: a name, @, a host, and the button
        var y0 = 66 + boxH + 20;
        pane.addMorph(self._txt("Claim a webID", 12, y0, 300, 20, 12, 30, 30, 30, true));
        pane.addMorph(self._txt("Name", 12, y0 + 26, 100, 16, 10, 120, 120, 120, false));
        pane.addMorph(self._txt("Host", 216, y0 + 26, 100, 16, 10, 120, 120, 120, false));
        function field(name, x, w, value) {
          var inp = new lively.morphic.Text(lively.rect(x, y0 + 44, w, 24), value || "");
          inp.name = name;
          inp.applyStyle({ allowInput: true, fontSize: 12, fill: Color.rgb(252, 252, 252),
            borderColor: Color.rgb(200, 200, 200), borderWidth: 1, borderRadius: 6 });
          inp.beInputLine();
          pane.addMorph(inp);
          return inp;
        }
        field("webidName", 12, 190, self._draft.name);
        var at = self._txt("@", 202, y0 + 44, 14, 24, 12, 120, 120, 120, false);
        at.applyStyle({ align: "center" });
        pane.addMorph(at);
        field("webidHost", 216, 240, self._draft.host);
        var claim = self._pill(pane, "Claim", 480, y0 + 43, 68, "primary", "webidClaim");
        claim.addScript(function doAction() {
          var win = lively.identity.WebIDDialog.windowOf(this);
          if (win) win._doClaim();
        });
        lively.bindings.connect(claim, "fire", claim, "doAction");
        if (self._busy) claim.setActive(false);

        pane.addMorph(self._txt("You are asked once more before anything is sent. Your passkey is asked once (twice if your identity has quantum-safe keys), to vouch for this device to the host.", 12, y0 + 78, pw - 24, 32, 10, 120, 120, 120, false));

        // how to move one: only worth saying when there is a webID to move
        var moveHint = rows > 0;
        if (moveHint) {
          var mh = self._txt("To move a webID to another host, type that host above (and a new name if you want one) and press Move on its row. You are asked once, then your passkey up to twice (up to four times if your identity has quantum-safe keys).", 12, y0 + 114, pw - 24, 32, 10, 120, 120, 120, false);
          mh.name = "webidMoveHint";
          pane.addMorph(mh);
        }

        // one line for what just happened (a refusal after a move began can be long: it says the person now holds both names)
        var note = self._note;
        // (a line holds about 72 characters of it; with the Move sentence in the window the Close button sits below the note, not over it)
        var noteY = y0 + (moveHint ? 150 : 118);
        // (the lines are counted from the measured width, bold for an error, so a long sentence with no webID listed also gets its room)
        var noteText = String((note && note.text) || "");
        var noteBold = !!(note && note.kind === "error");
        var noteW = noteText ? self._textW(noteText, 11, noteBold) : 0;
        var noteLines = noteText ? Math.max(1, Math.ceil(noteW / (pw - 24 - 16))) : 1;
        var noteH = Math.max(34, noteLines * 19 + 4);
        var noteNeedsRoom = !!noteText && (noteLines > 1 || noteW > pw - 24 - 100);
        if (note && !(items === null && note.kind === "error")) {
          var rgb = note.kind === "error" ? [204, 0, 87] : note.kind === "ok" ? [46, 125, 50] : [90, 90, 98];
          var nt = self._txt(note.text, 12, noteY, pw - 24, noteH, 11, rgb[0], rgb[1], rgb[2], note.kind === "error");
          nt.name = "webidNote";
          pane.addMorph(nt);
        }

        // size the window to what is in it, then the Close button on the pane's bottom edge
        var paneH = Math.max(moveHint ? noteY + noteH + 44 : y0 + 168, noteNeedsRoom ? noteY + noteH + 44 : 0, 330);
        var we = self.getExtent();
        self.setExtent(lively.pt(we.x, paneH + 25));
        var close = self._pill(pane, "Close", pw - 12 - 74, paneH - 38, 74, "pink", "webidClose");
        close.addScript(function doAction() {
          var win = lively.identity.WebIDDialog.windowOf(this);
          if (win) win.remove();
        });
        lively.bindings.connect(close, "fire", close, "doAction");
      },

      // ── acts ─────────────────────────────────────────────────────────────────

      // How a refusal reads: the person saying No to the shell's question is not an error, it is just that nothing happened.
      _noteFor: function (err) {
        var msg = String((err && err.message) || err || "That did not work.");
        // A host that decides by approval holds the request: nothing was given and nothing went wrong, so it is information in the shell's own words. The typed name and host stay in their boxes.
        if (err && err.name === "HostPending") return { kind: "info", text: msg };
        if (/not confirmed/i.test(msg)) return { kind: "info", text: msg + " Nothing was sent." };
        return { kind: "error", text: msg };
      },

      _after: function (okText) {
        // read the shell again (what it holds is the truth), then tell the profile window behind to do the same
        var self = this;
        self._busy = false;
        self._note = { kind: "ok", text: okText };
        self.load();
        if (self._card && typeof self._card.loadProfile === "function") {
          try { self._card.loadProfile(self._card._handle); } catch (e) { /* the card was closed */ }
        }
      },

      _doClaim: function _doClaim() {
        var self = this, pane = this.targetMorph;
        if (self._busy) return;
        var nm = pane.get("webidName"), ho = pane.get("webidHost");
        self._draft = { name: nm ? nm.textString : "", host: ho ? ho.textString : "" };
        var name = self._draft.name.trim().toLowerCase(), host = self._draft.host.trim().toLowerCase();
        if (!name || !host) {
          self._note = { kind: "error", text: !name && !host ? "Type a name and a host." : !name ? "Type a name." : "Type a host." };
          self._render();
          return;
        }
        self._busy = true;
        self._note = { kind: "busy", text: "Waiting for you: keo asks a question first, then your passkey." };
        self._render();
        lively.identity.localIdentity.hostClaim(name, host, function (err, rec) {
          if (err) {
            self._busy = false;
            self._note = self._noteFor(err);
            self.load();
            return;
          }
          self._clearName = true;
          self._after((rec && rec.address ? rec.address : name + "@" + host) + " is yours.");
        });
      },

      // Leaving a name (the shell and the host still call it a release): the name is gone for good, nobody else is ever given it, and only this
      // identity may claim it again, which is what the note says.
      _doLeave: function _doLeave(address) {
        var self = this;
        if (self._busy || !address) return;
        self._busy = true;
        self._note = { kind: "busy", text: "Waiting for you: keo asks a question first, then your passkey." };
        self._render();
        lively.identity.localIdentity.hostRelease(address, function (err) {
          if (err) {
            self._busy = false;
            self._note = self._noteFor(err);
            self.load();
            return;
          }
          self._after("You left " + address + ". Nobody else can ever have this name; only you can take it again.");
        });
      },

      // Moving a webID to another host: the host to move to is the Host box (needed), the new name is the Name box (empty keeps the name). The shell
      // asks one question that names both addresses, then the passkey up to twice. If the second host fails after the first agreed, the shell's
      // sentence says the person now holds both names, and it is shown as it comes.
      _doMove: function _doMove(address) {
        var self = this, pane = this.targetMorph;
        if (self._busy || !address) return;
        var nm = pane.get("webidName"), ho = pane.get("webidHost");
        self._draft = { name: nm ? nm.textString : "", host: ho ? ho.textString : "" };
        var name = self._draft.name.trim().toLowerCase(), host = self._draft.host.trim().toLowerCase();
        if (!host) {
          self._note = { kind: "error", text: "Type the host to move " + address + " to, in the Host box." };
          self._render();
          return;
        }
        self._busy = true;
        self._note = { kind: "busy", text: "Waiting for you: keo asks a question first, then your passkey." };
        self._render();
        lively.identity.localIdentity.hostMove(address, name, host, function (err, res) {
          if (err) {
            self._busy = false;
            self._note = self._noteFor(err);
            self.load();
            return;
          }
          self._clearName = true;
          var to = (res && res.to) || ((name || address.split("@")[0]) + "@" + host);
          self._after(address + " moved to " + to + ". The old address now points there; nobody else can ever have it, and only you can take it again.");
        });
      },
    });

    lively.identity.WebIDDialog = {
      // opts: { card, name }   card = the profile window to refresh after a change; name = the webName to put by the picture
      open: function (opts) {
        var world = lively.morphic.World.current();
        var win = world.submorphs.filter(function (m) { return m.name === "WebIDWindow"; })[0];
        if (!win) {
          win = lively.BuildSpec("lively.identity.WebIDDialog").createMorph();
          win.openInWorldCenter();
        }
        win._card = (opts && opts.card) || null;
        win._label = (opts && opts.name) || null;
        win._note = null;
        win.comeForward();
        win.load();
        return win;
      },
      // The webID window a button belongs to (the buttons sit a few levels down, in rows and panes).
      windowOf: function (morph) {
        var m = morph;
        while (m) { if (m._isWebIDWindow) return m; m = m.owner; }
        return null;
      },
    };

  }); // end of module
