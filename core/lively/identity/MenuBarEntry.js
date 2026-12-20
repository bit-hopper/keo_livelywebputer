module("lively.identity.MenuBarEntry")
  .requires(
    "lively.identity.DID",
    "lively.identity.SignedSerializer",
    "lively.identity.PostCardUtils",
    "lively.persistence.BuildSpec",
    "lively.morphic.tools.MenuBar",
  )
  .toRun(function () {

    // Advertise to the MenuBar system (same pattern as Wiki.js / Lively2Lively.js).
    // MenuBar calls module("lively.identity.MenuBarEntry").getMenuBarEntries(),
    // which resolves to lively.identity.MenuBarEntry — so the method must live here.
    Object.extend(lively.identity.MenuBarEntry, {
      getMenuBarEntries: function () {
        return [lively.BuildSpec("lively.identity.MenuBarEntry").createMorph()];
      },
    });

    // Keys waiting for the person's passkey in a constellation (a local identity only), shown on the same dot as unread replies and as "(n waiting)"
    // on the menu's Constellations entry. The number comes from the shell's own last reading (localIdentity.cxNotice answers from what the shell
    // knows, asks no host and no passkey), so asking often costs nothing; the shell reads the hosts itself when its reading is old. A read that fails
    // keeps the last number.
    //
    // A TOAST says it once when the number goes up (and none was said for it yet): a small box above the ambient presence panel, placed the way that
    // panel's own status popover is (an epi box with fixed positioning, 8 px above the panel, same pink frame), with one green "Approve". It is
    // never shown while the Constellations window is open (the window says it), is taken away when nothing waits any more, and goes by itself after
    // TOAST_MS. Showing it asks nothing of the shell. A click on its "Approve" opens the window and does what the window's own Approve does,
    // so the shell's question and then the passkey come from that click and from nothing else (never from a timer or from the count changing).
    Object.extend(lively.identity.MenuBarEntry, {
      KEYS_POLL_MS: 120000,
      TOAST_MS: 30000,
      waitingKeys: 0,
      _keysTimer: null,
      _keysToast: null,
      _toastedFor: 0,         // the largest number a toast was made for since nothing waited

      setWaitingKeys: function (n) {
        this.waitingKeys = n || 0;
        var e = this._entry;
        if (e && e.owner && e.showUnread) e.showUnread(this.unreadReplies);
        this._syncKeysToast();
      },

      _constellationsWindowOpen: function () {
        var w = lively.morphic.World.current();
        return !!(w && w.submorphs.some(function (m) { return m.name === "LocalConstellationsWindow"; }));
      },

      _syncKeysToast: function () {
        var n = this.waitingKeys;
        if (!n) { this._toastedFor = 0; this.hideKeysToast(); return; }
        if (n < this._toastedFor) this._toastedFor = n;
        if (this._constellationsWindowOpen()) { this._toastedFor = Math.max(this._toastedFor, n); this.hideKeysToast(); return; }
        if (this._keysToast) { if (this._keysToast._waiting !== n) this.showKeysToast(n); return; }
        if (n > this._toastedFor) { this._toastedFor = n; this.showKeysToast(n); }
      },

      hideKeysToast: function () {
        var t = this._keysToast;
        this._keysToast = null;
        if (!t) return;
        if (t._hideTimer) clearTimeout(t._hideTimer);
        if (t.owner) t.remove();
        this._placeCallToast();
      },

      showKeysToast: function (n) {
        var self = this, world = lively.morphic.World.current();
        if (!world) return;
        this.hideKeysToast();
        var W = 340, H = 92;
        var box = new lively.morphic.Box(lively.rect(0, 0, W, H));
        box.name = "KeysToast";
        box.isEpiMorph = true;
        box._waiting = n;
        box.applyStyle({ fill: Color.rgb(255, 247, 230), borderRadius: 12, borderWidth: 1, borderColor: Color.rgb(238, 205, 140) });
        box.draggingEnabled = false; box.droppingEnabled = false; box.grabbingEnabled = false;

        var key = new lively.morphic.Text(lively.rect(8, 32, 28, 28), "key");
        key.applyStyle({ allowInput: false, selectable: false, clipMode: "hidden", fontFamily: "'Material Symbols Rounded'", fontSize: 15, align: "center",
          whiteSpaceHandling: "pre", padding: lively.Rectangle.inset(0, 0, 0, 0), textColor: Color.rgb(170, 110, 10), fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
        key.eventsAreIgnored = true;
        box.addMorph(key);

        var say = function (str, y, h, pt, rgb, bold, name) {
          var t = new lively.morphic.Text(lively.rect(40, y, W - 40 - 104, h), str);
          t.applyStyle({ allowInput: false, selectable: false, fontSize: pt, textColor: Color.rgb(rgb[0], rgb[1], rgb[2]),
            fontWeight: bold ? "bold" : "normal", fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          t.eventsAreIgnored = true;
          t.name = name;
          box.addMorph(t);
        };
        say(n === 1 ? "1 constellation key needs your approval" : n + " constellation keys need your approval", 10, 36, 11, [30, 30, 30], true, "toastTitle");
        say("Opening them asks for your passkey once.", 48, 36, 10, [90, 90, 98], false, "toastText");

        var open = new lively.morphic.Button(lively.rect(W - 12 - 80, (H - 26) / 2, 80, 26), "Approve");
        open.applyStyle({ fill: Color.rgb(0x2f, 0x9e, 0x5b), borderColor: Color.rgb(0x2f, 0x9e, 0x5b), borderRadius: 13, fontSize: 12, textColor: Color.white, borderWidth: 1 });
        open.setAppearanceStylingMode(false);
        open.setBorderStylingMode(false);
        open.name = "toastOpenKeys";
        box.addMorph(open);
        var shape = open.label && open.label.renderContext().shapeNode;
        if (shape) { shape.style.color = "#fff"; var kids = shape.querySelectorAll("*"); for (var i = 0; i < kids.length; i++) kids[i].style.color = "#fff"; }
        open.addScript(function doAction() {
          var NS = lively.identity.MenuBarEntry;
          NS._toastedFor = Math.max(NS._toastedFor, NS.waitingKeys);
          lively.require("lively.identity.LocalConstellations").toRun(function () { lively.identity.LocalConstellations.open({ approve: true }); });
          // taken away after this click has been handled, not from inside it
          setTimeout(function () { NS.hideKeysToast(); }, 0);
        });
        lively.bindings.connect(open, "fire", open, "doAction");

        // Above the presence panel, right edges together; with no panel, the lower right corner of the screen.
        var P = lively.identity.AmbientPresencePanel, panel = P && P._panel && P._panel.world() ? P._panel : null;
        var vb = world.visibleBounds();
        var x = panel ? panel.getPosition().x + panel.getExtent().x - W : vb.right() - W - 12;
        var y = (panel ? panel.getPosition().y : vb.bottom() - 12) - H - 8;
        box.setPosition(lively.pt(x, y));
        world.addMorph(box);
        box.enableFixedPositioning();
        box._hideTimer = setTimeout(function () { if (self._keysToast === box) self.hideKeysToast(); }, this.TOAST_MS);
        this._keysToast = box;
        this._placeCallToast();
      },

      refreshWaitingKeys: function () {
        var self = this, did = lively.identity && lively.identity.did;
        var user = did && did.isLoggedIn() && did.currentUser();
        if (!user || !user.local || !lively.identity.localIdentity || !lively.identity.localIdentity.isAvailable()) return;
        lively.identity.localIdentity.cxNotice(function (err, r) {
          // A sign-out while the question was out must not bring the dot back.
          if (err || !r || !did.isLoggedIn()) return;
          self.setWaitingKeys(r.notice ? r.notice.waiting : 0);
        });
      },

      // The first answer starts the shell's reading, so a second one a little later has something to show.
      startWaitingKeys: function () {
        var self = this;
        if (this._keysTimer) return;
        this._keysTimer = setInterval(function () { if (!document.hidden) self.refreshWaitingKeys(); }, this.KEYS_POLL_MS);
        this.refreshWaitingKeys();
        setTimeout(function () { self.refreshWaitingKeys(); }, 20000);
      },

      stopWaitingKeys: function () {
        if (this._keysTimer) clearInterval(this._keysTimer);
        this._keysTimer = null;
        this.setWaitingKeys(0);
      },
    });

    // A CALL going on in a private constellation the person is in (a local identity only), told the way the waiting keys are: a box above the ambient presence panel, with a
    // green "Join" and a "Dismiss". The calls come from the shell's own last reading (localIdentity.cxCalls: members announce a call when they join and leave it, the shell reads
    // the constellations' logs at most once a minute and says which calls are on, never a DID or a key), so asking often costs nothing and nothing is asked of a host or the
    // person. The box says who is in the call and where, and STAYS while the call is on (it has no timer: a call is not a thing that passes by itself); it goes when the call
    // ends, when the person joins, or on "Dismiss", which hides that call for this session (a call somebody new joins afterwards is shown again). One call is shown at a
    // time, the one the shell lists first; the next one follows when it goes. "Join" does what the Join call button of a cluster's page does: it ASKS the shell for the call
    // and the shell puts its own panel in front of the person, where the microphone is asked for only by a real click on its Join. A refusal (a key that is due, a call that
    // ended) is said in the box in the shell's words. It sits above the keys box when both are there.
    Object.extend(lively.identity.MenuBarEntry, {
      CALLS_POLL_MS: 30000,
      _callsTimer: null,
      _callToast: null,

      showCallToast: function (call) {
        var self = this, world = lively.morphic.World.current();
        if (!world) return;
        this.hideCallToast();
        var W = 340, H = 92, n = call.count, nm = call.names || [];
        var who = n === 1 ? nm[0] + " is in a call" : n === 2 ? nm[0] + " and " + nm[1] + " are in a call" : nm[0] + ", " + nm[1] + " and " + (n - 2) + (n - 2 === 1 ? " other" : " others") + " are in a call";
        var box = new lively.morphic.Box(lively.rect(0, 0, W, H));
        box.name = "CallToast";
        box.isEpiMorph = true;
        box._address = call.address;
        box._callId = call.id;
        box.applyStyle({ fill: Color.rgb(255, 247, 230), borderRadius: 12, borderWidth: 1, borderColor: Color.rgb(238, 205, 140) });
        box.draggingEnabled = false; box.droppingEnabled = false; box.grabbingEnabled = false;

        var icon = new lively.morphic.Text(lively.rect(8, 32, 28, 28), "call");
        icon.applyStyle({ allowInput: false, selectable: false, clipMode: "hidden", fontFamily: "'Material Symbols Rounded'", fontSize: 15, align: "center",
          whiteSpaceHandling: "pre", padding: lively.Rectangle.inset(0, 0, 0, 0), textColor: Color.rgb(47, 158, 91), fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
        icon.eventsAreIgnored = true;
        box.addMorph(icon);

        var say = function (str, y, h, pt, rgb, bold, name) {
          var t = new lively.morphic.Text(lively.rect(40, y, W - 40 - 104, h), str);
          t.applyStyle({ allowInput: false, selectable: false, fontSize: pt, textColor: Color.rgb(rgb[0], rgb[1], rgb[2]),
            fontWeight: bold ? "bold" : "normal", fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          t.eventsAreIgnored = true;
          t.name = name;
          box.addMorph(t);
          return t;
        };
        say(who, 10, 36, 11, [30, 30, 30], true, "callToastTitle");
        say(call.address, 48, 36, 10, [90, 90, 98], false, "callToastText");

        var button = function (label, y, name, green) {
          var b = new lively.morphic.Button(lively.rect(W - 12 - 80, y, 80, 26), label);
          var fill = green ? Color.rgb(0x2f, 0x9e, 0x5b) : Color.rgb(0x6b, 0x70, 0x80);
          b.applyStyle({ fill: fill, borderColor: fill, borderRadius: 13, fontSize: 12, textColor: Color.white, borderWidth: 1 });
          b.setAppearanceStylingMode(false);
          b.setBorderStylingMode(false);
          b.name = name;
          box.addMorph(b);
          var shape = b.label && b.label.renderContext().shapeNode;
          if (shape) { shape.style.color = "#fff"; var kids = shape.querySelectorAll("*"); for (var i = 0; i < kids.length; i++) kids[i].style.color = "#fff"; }
          return b;
        };
        var join = button("Join", 14, "callToastJoin", true), dismiss = button("Dismiss", 52, "callToastDismiss", false);
        join.addScript(function doAction() {
          var NS = lively.identity.MenuBarEntry, t = NS._callToast;
          if (!t || !lively.identity.localIdentity) return;
          var text = t.get("callToastText");
          lively.identity.localIdentity.cxCall(t._address, function (err) {
            if (err) { if (text && NS._callToast === t) text.textString = err.message || String(err); return; }
            // the shell's panel is in front of the person now: this box has done its part
            setTimeout(function () { if (NS._callToast === t) NS.hideCallToast(); NS.refreshCalls(); }, 0);
          });
        });
        lively.bindings.connect(join, "fire", join, "doAction");
        dismiss.addScript(function doAction() {
          var NS = lively.identity.MenuBarEntry, t = NS._callToast;
          if (!t || !lively.identity.localIdentity) return;
          var address = t._address, id = t._callId;
          lively.identity.localIdentity.cxCallsDismiss(address, id, function () { NS.refreshCalls(); });
          setTimeout(function () { if (NS._callToast === t) NS.hideCallToast(); }, 0);
        });
        lively.bindings.connect(dismiss, "fire", dismiss, "doAction");

        world.addMorph(box);
        box.enableFixedPositioning();
        this._callToast = box;
        this._placeCallToast();
      },

      // Above the keys box when there is one, else above the presence panel, right edges together; with no panel, the lower right corner of the screen.
      _placeCallToast: function () {
        var box = this._callToast, world = lively.morphic.World.current();
        if (!box || !world || !box.owner) return;
        var W = box.getExtent().x, H = box.getExtent().y;
        var P = lively.identity.AmbientPresencePanel, panel = P && P._panel && P._panel.world() ? P._panel : null, vb = world.visibleBounds();
        var keys = this._keysToast && this._keysToast.owner ? this._keysToast : null;
        var right = panel ? panel.getPosition().x + panel.getExtent().x : vb.right() - 12;
        var base = keys ? keys.getPosition().y : (panel ? panel.getPosition().y : vb.bottom() - 12);
        box.setPosition(lively.pt(right - W, base - H - 8));
        if (this._placeLeftToast) this._placeLeftToast();
      },

      hideCallToast: function () {
        var t = this._callToast;
        this._callToast = null;
        if (t && t.owner) t.remove();
        if (this._placeLeftToast) this._placeLeftToast();
      },

      // what the shell says is going on: the first call it lists is shown, the box left alone while it is still the same call
      setCalls: function (calls) {
        var first = calls && calls[0], t = this._callToast;
        if (!first) { this.hideCallToast(); return; }
        if (t && t._address === first.address && t._callId === first.id) return;
        this.showCallToast(first);
      },

      refreshCalls: function () {
        var self = this, did = lively.identity && lively.identity.did;
        var user = did && did.isLoggedIn() && did.currentUser();
        if (!user || !user.local || !lively.identity.localIdentity || !lively.identity.localIdentity.isAvailable() || !lively.identity.localIdentity.cxCalls) return;
        lively.identity.localIdentity.cxCalls(function (err, r) {
          // a sign-out while the question was out must not bring the box back; a read that fails keeps what is shown
          if (err || !r || !did.isLoggedIn()) return;
          self.setCalls(r.calls);
        });
      },

      startCalls: function () {
        var self = this;
        if (this._callsTimer) return;
        this._callsTimer = setInterval(function () { if (!document.hidden) self.refreshCalls(); }, this.CALLS_POLL_MS);
        this.refreshCalls();
      },

      stopCalls: function () {
        if (this._callsTimer) clearInterval(this._callsTimer);
        this._callsTimer = null;
        this.hideCallToast();
      },
    });

    // PEOPLE WHO LEFT THE CONSTELLATION A PRIVATE CLUSTER BELONGS TO (a local identity that owns or administers the cluster), told the way calls are: a box above the call box
    // (or the keys box, or the presence panel), with a green "Renew key" and a grey "Later". The shell reads the logs itself (localIdentity.cxLeft: at most every five minutes,
    // never a DID or a key), so asking often costs nothing and nothing is asked of a host or the person. The box says how many left and where, and that they can still read the
    // cluster until its key is made again; it STAYS until that is done or the person says "Later" (hidden for this session; a different set of people shows it again). "Renew
    // key" ASKS the shell, which puts its own question in front of the person (who is taken off, who stays) and only after a "yes" takes them off the cluster's list and makes
    // the key again. A refusal or a "No" is said in the box in the shell's words; a key that could not be made after the people were taken off is said there too, and the box
    // then stays until it is closed.
    Object.extend(lively.identity.MenuBarEntry, {
      LEFT_POLL_MS: 30000,
      _leftTimer: null,
      _leftToast: null,

      showLeftToast: function (c) {
        var self = this, world = lively.morphic.World.current();
        if (!world) return;
        this.hideLeftToast();
        var W = 340, H = 92, n = c.count, short = c.address.split("/c/")[1] || c.address;
        var box = new lively.morphic.Box(lively.rect(0, 0, W, H));
        box.name = "LeftToast";
        box.isEpiMorph = true;
        box._address = c.address;
        box._leftId = c.id;
        box.applyStyle({ fill: Color.rgb(255, 247, 230), borderRadius: 12, borderWidth: 1, borderColor: Color.rgb(238, 205, 140) });
        box.draggingEnabled = false; box.droppingEnabled = false; box.grabbingEnabled = false;

        var icon = new lively.morphic.Text(lively.rect(8, 32, 28, 28), "person_remove");
        icon.applyStyle({ allowInput: false, selectable: false, clipMode: "hidden", fontFamily: "'Material Symbols Rounded'", fontSize: 15, align: "center",
          whiteSpaceHandling: "pre", padding: lively.Rectangle.inset(0, 0, 0, 0), textColor: Color.rgb(176, 106, 0), fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
        icon.eventsAreIgnored = true;
        box.addMorph(icon);

        var say = function (str, y, h, pt, rgb, bold, name) {
          var t = new lively.morphic.Text(lively.rect(40, y, W - 40 - 104, h), str);
          t.applyStyle({ allowInput: false, selectable: false, fontSize: pt, textColor: Color.rgb(rgb[0], rgb[1], rgb[2]),
            fontWeight: bold ? "bold" : "normal", fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          t.eventsAreIgnored = true;
          t.name = name;
          box.addMorph(t);
          return t;
        };
        say((n === 1 ? "1 person left " : n + " people left ") + c.parent, 10, 36, 11, [30, 30, 30], true, "leftToastTitle");
        say("They can still read " + short + " until its key is made again.", 48, 36, 10, [90, 90, 98], false, "leftToastText");

        var button = function (label, y, name, green) {
          var b = new lively.morphic.Button(lively.rect(W - 12 - 80, y, 80, 26), label);
          var fill = green ? Color.rgb(0x2f, 0x9e, 0x5b) : Color.rgb(0x6b, 0x70, 0x80);
          b.applyStyle({ fill: fill, borderColor: fill, borderRadius: 13, fontSize: 12, textColor: Color.white, borderWidth: 1 });
          b.setAppearanceStylingMode(false);
          b.setBorderStylingMode(false);
          b.name = name;
          box.addMorph(b);
          var shape = b.label && b.label.renderContext().shapeNode;
          if (shape) { shape.style.color = "#fff"; var kids = shape.querySelectorAll("*"); for (var i = 0; i < kids.length; i++) kids[i].style.color = "#fff"; }
          return b;
        };
        var renew = button("Renew key", 14, "leftToastRenew", true), later = button("Later", 52, "leftToastLater", false);
        renew.addScript(function doAction() {
          var NS = lively.identity.MenuBarEntry, t = NS._leftToast;
          if (!t || t._asking || !lively.identity.localIdentity) return;
          var text = t.get("leftToastText");
          t._asking = true;
          text.textString = "Waiting for your answer.";
          lively.identity.localIdentity.cxLeftRenew(t._address, function (err, r) {
            t._asking = false;
            if (NS._leftToast !== t) return;
            if (err) { text.textString = err.message || String(err); return; }
            if (r && r.problem) {
              // the people are off the list but the key was not made: the box stays, saying so, until it is closed
              t._pinned = true;
              text.textString = r.problem;
              var again = t.get("leftToastRenew"); if (again) again.setVisible(false);
              return;
            }
            NS.hideLeftToast();
            setTimeout(function () { NS.refreshLeft(); }, 3000);
          });
        });
        lively.bindings.connect(renew, "fire", renew, "doAction");
        later.addScript(function doAction() {
          var NS = lively.identity.MenuBarEntry, t = NS._leftToast;
          if (!t || !lively.identity.localIdentity) return;
          var address = t._address, id = t._leftId;
          if (!t._pinned) lively.identity.localIdentity.cxLeftDismiss(address, id, function () { NS.refreshLeft(); });
          setTimeout(function () { if (NS._leftToast === t) NS.hideLeftToast(); }, 0);
        });
        lively.bindings.connect(later, "fire", later, "doAction");

        world.addMorph(box);
        box.enableFixedPositioning();
        this._leftToast = box;
        this._placeLeftToast();
      },

      // Above the call box when there is one, else above the keys box, else above the presence panel, right edges together; with no panel, the lower right corner.
      _placeLeftToast: function () {
        var box = this._leftToast, world = lively.morphic.World.current();
        if (!box || !world || !box.owner) return;
        var W = box.getExtent().x, H = box.getExtent().y;
        var P = lively.identity.AmbientPresencePanel, panel = P && P._panel && P._panel.world() ? P._panel : null, vb = world.visibleBounds();
        var call = this._callToast && this._callToast.owner ? this._callToast : null, keys = this._keysToast && this._keysToast.owner ? this._keysToast : null;
        var right = panel ? panel.getPosition().x + panel.getExtent().x : vb.right() - 12;
        var base = call ? call.getPosition().y : keys ? keys.getPosition().y : (panel ? panel.getPosition().y : vb.bottom() - 12);
        box.setPosition(lively.pt(right - W, base - H - 8));
        if (this._placeBackupToast) this._placeBackupToast();
      },

      hideLeftToast: function () {
        var t = this._leftToast;
        this._leftToast = null;
        if (t && t.owner) t.remove();
        if (this._placeBackupToast) this._placeBackupToast();
      },

      // what the shell says: the first cluster it lists is shown, the box left alone while it is still the same set of people (and while it is saying the key was not made)
      setLeft: function (clusters) {
        var first = clusters && clusters[0], t = this._leftToast;
        if (t && t._pinned) return;
        if (!first) { this.hideLeftToast(); return; }
        if (t && t._address === first.address && t._leftId === first.id) return;
        this.showLeftToast(first);
      },

      refreshLeft: function () {
        var self = this, did = lively.identity && lively.identity.did;
        var user = did && did.isLoggedIn() && did.currentUser();
        if (!user || !user.local || !lively.identity.localIdentity || !lively.identity.localIdentity.isAvailable() || !lively.identity.localIdentity.cxLeft) return;
        lively.identity.localIdentity.cxLeft(function (err, r) {
          // a sign-out while the question was out must not bring the box back; a read that fails keeps what is shown
          if (err || !r || !did.isLoggedIn()) return;
          self.setLeft(r.clusters);
        });
      },

      startLeft: function () {
        var self = this;
        if (this._leftTimer) return;
        this._leftTimer = setInterval(function () { if (!document.hidden) self.refreshLeft(); }, this.LEFT_POLL_MS);
        this.refreshLeft();
        // the first answer starts the shell's reading, so a second one a little later has something to show
        setTimeout(function () { self.refreshLeft(); }, 20000);
      },

      stopLeft: function () {
        if (this._leftTimer) clearInterval(this._leftTimer);
        this._leftTimer = null;
        this.hideLeftToast();
      },
    });

    // A BACKUP COPY IS OWED (a local identity whose log grew since the last copy in its backup folder, or that has no copy there yet), told the way the others are: a box above
    // the left box (or the call box, the keys box, the presence panel), with a green "Back up now" and a grey "Later". The shell works out whether a copy is owed
    // (localIdentity.backupNotice: reads what it keeps, asks nothing) and says it in its own sentence, so this box holds no rule of its own. "Back up now" ASKS the shell, which puts
    // its question to the person (and, when the browser wants the OK to write to the folder again, the OK is that click) and then writes one copy; an answer of "no" or a refusal is
    // said in the box in the shell's words and the box stays. "Later" hides this sentence for this session; a different sentence shows it again. Nothing is shown when no folder
    // is chosen (a person who skipped it was told what that means when they chose to).
    Object.extend(lively.identity.MenuBarEntry, {
      BACKUP_POLL_MS: 30000,
      _backupTimer: null,
      _backupToast: null,
      _backupLater: null,

      showBackupToast: function (c) {
        var world = lively.morphic.World.current();
        if (!world) return;
        this.hideBackupToast();
        var W = 340, H = 112;
        var box = new lively.morphic.Box(lively.rect(0, 0, W, H));
        box.name = "BackupToast";
        box.isEpiMorph = true;
        box._text = c.text;
        box.applyStyle({ fill: Color.rgb(255, 247, 230), borderRadius: 12, borderWidth: 1, borderColor: Color.rgb(238, 205, 140) });
        box.draggingEnabled = false; box.droppingEnabled = false; box.grabbingEnabled = false;

        var icon = new lively.morphic.Text(lively.rect(8, 40, 28, 28), "backup");
        icon.applyStyle({ allowInput: false, selectable: false, clipMode: "hidden", fontFamily: "'Material Symbols Rounded'", fontSize: 15, align: "center",
          whiteSpaceHandling: "pre", padding: lively.Rectangle.inset(0, 0, 0, 0), textColor: Color.rgb(176, 106, 0), fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
        icon.eventsAreIgnored = true;
        box.addMorph(icon);

        var say = function (str, y, h, pt, rgb, bold, name) {
          var t = new lively.morphic.Text(lively.rect(40, y, W - 40 - 104, h), str);
          t.applyStyle({ allowInput: false, selectable: false, fontSize: pt, textColor: Color.rgb(rgb[0], rgb[1], rgb[2]),
            fontWeight: bold ? "bold" : "normal", fill: Color.rgba(0, 0, 0, 0), borderWidth: 0 });
          t.eventsAreIgnored = true;
          t.name = name;
          box.addMorph(t);
          return t;
        };
        say("Your backup is out of date", 10, 20, 11, [30, 30, 30], true, "backupToastTitle");
        say(c.text, 32, 72, 10, [90, 90, 98], false, "backupToastText");

        var button = function (label, y, name, green) {
          var b = new lively.morphic.Button(lively.rect(W - 12 - 80, y, 80, 26), label);
          var fill = green ? Color.rgb(0x2f, 0x9e, 0x5b) : Color.rgb(0x6b, 0x70, 0x80);
          b.applyStyle({ fill: fill, borderColor: fill, borderRadius: 13, fontSize: 12, textColor: Color.white, borderWidth: 1 });
          b.setAppearanceStylingMode(false);
          b.setBorderStylingMode(false);
          b.name = name;
          box.addMorph(b);
          var shape = b.label && b.label.renderContext().shapeNode;
          if (shape) { shape.style.color = "#fff"; var kids = shape.querySelectorAll("*"); for (var i = 0; i < kids.length; i++) kids[i].style.color = "#fff"; }
          return b;
        };
        var now = button("Back up now", 18, "backupToastNow", true), later = button("Later", 56, "backupToastLater", false);
        now.addScript(function doAction() {
          var NS = lively.identity.MenuBarEntry, t = NS._backupToast;
          if (!t || t._asking || !lively.identity.localIdentity) return;
          var text = t.get("backupToastText");
          t._asking = true;
          text.textString = "Waiting for your answer.";
          lively.identity.localIdentity.backupNow(function (err, r) {
            t._asking = false;
            if (NS._backupToast !== t) return;
            if (err) { text.textString = err.message || String(err); return; }
            NS.hideBackupToast();
            setTimeout(function () { NS.refreshBackup(); }, 1000);
          });
        });
        lively.bindings.connect(now, "fire", now, "doAction");
        later.addScript(function doAction() {
          var NS = lively.identity.MenuBarEntry, t = NS._backupToast;
          if (!t) return;
          NS._backupLater = t._text;
          setTimeout(function () { if (NS._backupToast === t) NS.hideBackupToast(); }, 0);
        });
        lively.bindings.connect(later, "fire", later, "doAction");

        world.addMorph(box);
        box.enableFixedPositioning();
        this._backupToast = box;
        this._placeBackupToast();
      },

      // Above the left box when there is one, else above the call box, else the keys box, else the presence panel, right edges together; with no panel, the lower right corner.
      _placeBackupToast: function () {
        var box = this._backupToast, world = lively.morphic.World.current();
        if (!box || !world || !box.owner) return;
        var W = box.getExtent().x, H = box.getExtent().y;
        var P = lively.identity.AmbientPresencePanel, panel = P && P._panel && P._panel.world() ? P._panel : null, vb = world.visibleBounds();
        var up = function (m) { return m && m.owner ? m : null; };
        var above = up(this._leftToast) || up(this._callToast) || up(this._keysToast);
        var right = panel ? panel.getPosition().x + panel.getExtent().x : vb.right() - 12;
        var base = above ? above.getPosition().y : (panel ? panel.getPosition().y : vb.bottom() - 12);
        box.setPosition(lively.pt(right - W, base - H - 8));
      },

      hideBackupToast: function () {
        var t = this._backupToast;
        this._backupToast = null;
        if (t && t.owner) t.remove();
      },

      // what the shell says: shown while a copy is owed, the box left alone while the sentence is the same (and while it is asking), taken away once nothing is owed
      setBackup: function (r) {
        var t = this._backupToast;
        if (!r || r.show !== true || typeof r.text !== "string" || !r.text) { this.hideBackupToast(); return; }
        if (this._backupLater === r.text) { this.hideBackupToast(); return; }
        if (t && (t._asking || t._text === r.text)) return;
        this.showBackupToast(r);
      },

      refreshBackup: function () {
        var self = this, did = lively.identity && lively.identity.did;
        var user = did && did.isLoggedIn() && did.currentUser();
        if (!user || !user.local || !lively.identity.localIdentity || !lively.identity.localIdentity.isAvailable() || !lively.identity.localIdentity.backupNotice) return;
        lively.identity.localIdentity.backupNotice(function (err, r) {
          // a sign-out while the question was out must not bring the box back; a read that fails keeps what is shown
          if (err || !r || !did.isLoggedIn()) return;
          self.setBackup(r);
        });
      },

      startBackup: function () {
        var self = this;
        if (this._backupTimer) return;
        this._backupTimer = setInterval(function () { if (!document.hidden) self.refreshBackup(); }, this.BACKUP_POLL_MS);
        this.refreshBackup();
      },

      stopBackup: function () {
        if (this._backupTimer) clearInterval(this._backupTimer);
        this._backupTimer = null;
        this._backupLater = null;
        this.hideBackupToast();
      },
    });

    // Unread-reply count for the Mailbox, shown as a dot on the identity
    // entry (and "Mailbox (n)" in its menu). The count comes from
    // GET /@handle/inbox?limit=1 (its unreadReplies covers every thread). It
    // is refreshed on a slow poll, whenever the tab becomes visible again,
    // and by the Mailbox window itself (PostCardMailbox._setInboxBadge) so the
    // two never disagree. Lives on the namespace, not in the BuildSpec: spec
    // methods are rebuilt from source and lose their closure.
    Object.extend(lively.identity.MenuBarEntry, {
      UNREAD_POLL_MS: 60000,
      unreadReplies: 0,
      _entry: null,
      _timer: null,
      _visibilityHooked: false,

      setUnreadReplies: function (n) {
        this.unreadReplies = n || 0;
        var e = this._entry;
        if (e && e.owner && e.showUnread) e.showUnread(this.unreadReplies);
      },

      refreshUnread: function () {
        var self = this;
        var did = lively.identity && lively.identity.did;
        var user = did && did.isLoggedIn() && did.currentUser();
        if (!user) return;
        // A local identity has no inbox on a server (no host): nothing to ask.
        if (/^did:keo:/.test(user.handle)) return;
        fetch(did.baseUrl() + "/@" + encodeURIComponent(user.handle) + "/inbox?limit=1", {
          credentials: "include",
          headers: { Accept: "application/json" },
        })
          .then(function (res) { return res.ok ? res.json() : null; })
          .then(function (data) {
            // A sign-out while the request was in flight must not resurrect the dot.
            if (data && did.isLoggedIn()) self.setUnreadReplies(data.unreadReplies || 0);
          })
          .catch(function () { /* keep the last known count */ });
      },

      startUnreadPolling: function (entry) {
        var self = this;
        if (this._timer && this._entry === entry) return;
        this._entry = entry;
        if (this._timer) clearInterval(this._timer);
        this._timer = setInterval(function () {
          if (!document.hidden) self.refreshUnread();
        }, this.UNREAD_POLL_MS);
        if (!this._visibilityHooked) {
          this._visibilityHooked = true;
          document.addEventListener("visibilitychange", function () {
            if (!document.hidden && self._timer) self.refreshUnread();
          });
        }
        this.refreshUnread();
      },

      stopUnreadPolling: function () {
        if (this._timer) clearInterval(this._timer);
        this._timer = null;
        this.setUnreadReplies(0);
      },

      // A local identity (inside keo) receives messages over its direct connections. Listening starts at sign-in, not when
      // Messages is first opened, so a message that arrives before then is taken and saved too. Safe to call again.
      startLocalMessages: function () {
        lively.require("lively.identity.DMChat").toRun(function () {
          lively.identity.DMChat.startLocal();
        });
      },

      // Ends the local half of a session and leaves for the welcome page: clears
      // IndexedDB (so restoreSession() can't revive it), tells other tabs, then
      // navigates. Used by sign-out (after the server logout) and by account
      // deletion (the server already dropped the session).
      finishSignOut: function () {
        var did = lively.identity.did;
        did._currentUser = null;
        lively.bindings.signal(did, "identityChanged", null);
        // Clear IndexedDB so restoreSession() cannot revive this session.
        did.clearSession(function () {
          // Notify other tabs only after the server session is gone so
          // their /welcome.html redirect won't see a live session.
          if (typeof BroadcastChannel !== "undefined") {
            var _ch = new BroadcastChannel("lively-identity");
            _ch.postMessage({ type: "signed-out" });
            _ch.close();
          }
          if (lively.Config) lively.Config.askBeforeQuit = false;
          window.location.href = "/welcome.html";
        });
      },

      // Confirm, then end the session. A namespace function (not only the
      // entry's own method) so the Settings dialog can call it too.
      signOut: function () {
        var self = this;
        var did = lively.identity.did;
        var user = did.currentUser();
        // A local identity: the shell ends its session and shows the sign-in screen again.
        if (user.local) {
          return $world.confirm("Sign out " + user.displayLabel + "?", function (ok) {
            if (ok) lively.identity.localIdentity.signOut(function () {});
          });
        }
        $world.confirm(
          "Sign out as @" + user.handle + "?",
          function (ok) {
            if (!ok) return;
            // Clear in-memory state immediately so the menubar updates now.
            did._currentUser = null;
            lively.bindings.signal(did, "identityChanged", null);
            // Wait for the server to commit the session deletion before
            // navigating — otherwise /welcome.html sees a live cookie and
            // bounces back to the user's home world.
            fetch("/nodejs/IdentityServer/logout", {
              method: "POST",
              credentials: "include",
            }).then(function () { self.finishSignOut(); }).catch(function (err) {
              console.warn("[Identity] Server logout failed:", err.message);
              self.finishSignOut();
            });
          },
        );
      },
    });

    lively.require("lively.identity.AmbientPresencePanel").toRun(function () {
      lively.identity.AmbientPresencePanel.init();
    });

    // Self-registers against DID's identityChanged signal on load -- see
    // UploadMigration.js's own header for what it does and why it lives
    // here (this module is already the load-bearing "make identity
    // machinery reachable everywhere login can happen" require).
    lively.require("lively.identity.UploadMigration").toRun(function () {});

    // Whether the desktop app can keep a file where it lies is learned when this loads, so the menu below can offer it at once.
    lively.require("lively.identity.LocalFiles").toRun(function () {});

    // Auto-launches a ?template= preset (e.g. Shop) into a freshly created
    // world -- see WorldTemplateLauncher.js's own header for the full flow.
    lively.require("lively.identity.WorldTemplateLauncher").toRun(function () {
      lively.identity.WorldTemplateLauncher.runIfRequested();
      // Also here: returning from a game-store sign-in opens Settings > Connected.
      lively.identity.WorldTemplateLauncher.runIfLinkReturned();
    });

    lively.BuildSpec(
      "lively.identity.MenuBarEntry",
      lively.BuildSpec("lively.morphic.tools.MenuBarEntry").customize({

        name: "IdentityMenuBarEntry",
        menuBarAlign: "right",
        textString: "sign in",

        style: lively.lang.obj.merge(
          lively.BuildSpec("lively.morphic.tools.MenuBarEntry").attributeStore.style,
          {
            extent: lively.pt(80, 25),
            toolTip: "Identity — sign in or manage your account",
          },
        ),

        // avatar shown to the left of the "@handle" label, once signed in
        AVATAR_SIZE:   16,
        AVATAR_GAP:    2,
        BASE_PADDING:  6,
        BASE_WIDTH:    80,
        UNREAD_DOT_SIZE: 9,

        morphMenuItems: function morphMenuItems() {
          var self = this;
          if (!lively.identity.did || !lively.identity.did.isLoggedIn()) {
            return [
              ["sign in",         function () { self.openLoginDialog(); }],
              ["Create identity", function () { self.openRegisterDialog(); }],
            ].concat(lively.identity.localIdentity && lively.identity.localIdentity.isAvailable()
              ? [["Link this webputer to an identity ...", function () { self.linkThisWebputer(); }]] : []);
          }
          if (lively.identity.did.currentUser().local) {
            var did = lively.identity.did.currentUser().did;
            // What is about the identity itself (its DID, its name) sits in a submenu, so the top level stays short and
            // is what a person reaches for: their page, and signing out.
            return [
              ["My homestar",        function () { self.openMyHomestar(); }],
              ["My worlds",          function () { self.openMyWorlds(); }],
              ["My files",           function () { self.openMyFiles(); }],
              ["Wiki",               function () { self.openWiki(); }],
              ["Diary",              function () { self.openDiary(); }],
              ["Messages",           function () { self.openMessages(); }],
              ["Connect a device ...", function () { self.openPeerDialog(); }],
            ].concat(lively.identity.localIdentity && lively.identity.localIdentity.phoneReady
              ? [["WarpDrop ...", function () { self.openPhoneDialog(); }]] : []).concat([
              ["Friends ...",        function () { self.openFriendsDialog(); }],
              // Its own entry in the top level (not under Identity): it is something a person comes back to, and the notice that keys wait leads here.
              ["Constellations ..." + (lively.identity.MenuBarEntry.waitingKeys ? "  (" + lively.identity.MenuBarEntry.waitingKeys + " waiting)" : ""),
                                     function () { self.openConstellations(); }],
            ]).concat(lively.identity.localFiles && lively.identity.localFiles.pointAvailable
              ? [["Point to a local file ...", function () { self.pointToLocalFile(); }]] : []).concat([
              ["Identity", [
                [lively.identity.localIdentity.shortDid(did) + "   (copy DID)", function () { self.copyDid(); }],
                ["Copy DID",           function () { self.copyDid(); }],
                ["My profile ...",     function () { self.openMyProfile(); }],
                ["Change webName ...", function () { self.renameLocal(); }],
                ["Link a new webputer ...", function () { self.linkNewWebputer(); }],
                ["Move my data ...",   function () { self.moveMyData(); }],
                ["Trusted sites ...",  function () { self.openTrustedSites(); }],
              ]],
              ["Sign out",           function () { self.signOut(); }],
            ]);
          }
          return [
            ["My homestar",        function () { self.openMyHomestar(); }],
            ["Compose",            function () { self.newPostcard(); }],
            ["My profile",         function () { self.openMyProfile(); }],
            ["Messages",           function () { self.openMessages(); }],
            ["My worlds",          function () { self.openMyWorlds(); }],
            ["My Constellations",  function () { self.openMyConstellations(); }],
            ["Transit",            function () { self.openTransit(); }],
            ["Calendar",           function () { self.openCalendar(); }],
            ["Wallet",             function () { self.openWallet(); }],
            ["Mailbox" + (lively.identity.MenuBarEntry.unreadReplies
                ? " (" + lively.identity.MenuBarEntry.unreadReplies + ")" : ""),
                                   function () { self.openMailbox(); }],
            ["Files",              function () { self.openFiles(); }],
            ["Settings",           function () { self.openSettings(); }],
            ["Add device",         function () { self.openRegisterDialog(); }],
            ["Sign out",    function () { self.signOut(); }],
          ];
        },

        // The desktop app only: the shell asks the person which file, and keeps it where it lies. The world then shows it as a dropped
        // file of that kind would be shown, in the middle of the screen. A cancelled question does nothing; a refusal is told in words.
        pointToLocalFile: function pointToLocalFile() {
          lively.require("lively.identity.LocalFiles").toRun(function () {
            lively.identity.localFiles.point(function (err, info) {
              if (err) return $world.inform("This file could not be added:\n" + (err.message || err));
              if (!info) return;
              lively.data.FileUpload.placeLibraryFile(info, function (e) {
                if (e) $world.inform(e.message || String(e));
              });
            });
          });
        },

        openLoginDialog: function openLoginDialog() {
          lively.require("lively.identity.LoginDialog").toRun(function () {
            lively.BuildSpec("lively.identity.LoginDialog")
              .createMorph().openInWorldCenter();
          });
        },

        // The person asked, in the toolbar popup, to reconnect to a friend: open the Connect a device window made for that friend (or
        // bring the one already open for it forward). The shell has checked it is a friend; this only draws.
        openReconnect: function openReconnect(did, name) {
          if (typeof did !== "string") return;
          var open = $world.submorphs.filter(function (m) { return m.name === "IdentityPeerDialog" && m._p && m._p.reconnect && m._p.reconnect.did === did && m._p.phase === "invited"; })[0];
          if (open) return open.comeForward();
          lively.require("lively.identity.PeerDialog").toRun(function () {
            var d = lively.BuildSpec("lively.identity.PeerDialog").createMorph();
            d.openInWorldCenter();
            d.reconnectTo(did, name);
          });
        },

        // Linking another webputer to the identity signed in here, and (nobody signed in) linking this one to an identity that lives
        // elsewhere. The shell draws the dialog; these only ask for it and say so if it refuses.
        linkNewWebputer: function linkNewWebputer() { this._askShellToLink("old"); },
        linkThisWebputer: function linkThisWebputer() { this._askShellToLink("new"); },
        _askShellToLink: function _askShellToLink(mode) {
          lively.identity.localIdentity.enrollOpen(mode, function (err) {
            if (err) $world.setStatusMessage(err.message || String(err), Color.red, 5);
          });
        },

        // Saving this identity's saved worlds and library as a file, and adding such a file made on another webputer. The shell draws the
        // dialog; this only asks for it and says so if it refuses.
        moveMyData: function moveMyData() {
          lively.identity.localIdentity.transferOpen(function (err) {
            if (err) $world.setStatusMessage(err.message || String(err), Color.red, 5);
          });
        },

        // The sites a person said not to be warned about when a link to them leaves keo, with a way to take each back.
        openTrustedSites: function openTrustedSites() {
          lively.require("lively.identity.LinkWarning").toRun(function () { lively.identity.LinkWarning.openTrusted(); });
        },

        // A direct connection to another device, and file sharing over it (inside keo only: the connection lives in its shell).
        openPeerDialog: function openPeerDialog() {
          lively.require("lively.identity.PeerDialog").toRun(function () {
            lively.BuildSpec("lively.identity.PeerDialog").createMorph().openInWorldCenter();
          });
        },

        // Files from a phone over the local network (the desktop app only: it runs the server). One window at a time: a second request brings
        // the open one forward.
        openPhoneDialog: function openPhoneDialog() {
          lively.require("lively.identity.PhoneDialog").toRun(function () {
            var open = $world.get("IdentityPhoneDialog");
            if (open) { open.comeForward(); return; }
            lively.BuildSpec("lively.identity.PhoneDialog").createMorph().openInWorldCenter();
          });
        },

        // The devices this identity has added as friends (inside keo only: the list lives in its shell).
        openFriendsDialog: function openFriendsDialog() {
          lively.require("lively.identity.FriendsDialog").toRun(function () {
            lively.BuildSpec("lively.identity.FriendsDialog").createMorph().openInWorldCenter();
          });
        },

        // The constellations on this device's list and the keys of the private ones (inside keo only: the list and the keys live in its shell).
        // `opts.approve` is the toast's "Approve" (see LocalConstellations.open).
        openConstellations: function openConstellations(opts) {
          lively.require("lively.identity.LocalConstellations").toRun(function () {
            lively.identity.LocalConstellations.open(opts);
          });
        },

        openRegisterDialog: function openRegisterDialog() {
          lively.require("lively.identity.RegisterDialog").toRun(function () {
            lively.BuildSpec("lively.identity.RegisterDialog")
              .createMorph().openInWorldCenter();
          });
        },

        signOut: function signOut() {
          lively.identity.MenuBarEntry.signOut();
        },

        // A local identity: the full DID to the clipboard (the menu shows only its short form).
        copyDid: function copyDid() {
          var did = lively.identity.did.currentUser().did;
          lively.identity.localIdentity.copyText(did, function (ok) {
            $world.setStatusMessage(ok ? "Copied " + lively.identity.localIdentity.shortDid(did) : "Could not copy the DID", ok ? Color.green : Color.red, 3);
          });
        },

        renameLocal: function renameLocal() {
          var u = lively.identity.did.currentUser();
          $world.prompt("Your webName on this device:", function (name) {
            if (!name || !name.trim()) return;
            lively.identity.localIdentity.rename(u.did, name, function (err, id) {
              if (err) return $world.inform("Could not change the webName: " + (err.message || err));
              u.displayLabel = u.displayName = id.label;
              lively.bindings.signal(lively.identity.did, "identityChanged", u);
            });
          }, u.displayLabel);
        },

        // One window at a time (the window finds itself by name): asking again brings the open one forward. Looked for once the module
        // has loaded, because a second request made while it was still loading would otherwise see no window yet and open another.
        openMyWorlds: function openMyWorlds() {
          lively.require("lively.identity.WorldsBrowser").toRun(function () {
            var open = $world.submorphs.filter(function (m) { return m.name === "WorldsBrowser"; })[0];
            if (open) return open.comeForward();
            lively.BuildSpec("lively.identity.WorldsBrowser").createMorph().openInWorldCenter();
          });
        },

        // The files kept on this device (a local identity): one window at a time, found by name, like My worlds.
        openMyFiles: function openMyFiles() {
          lively.require("lively.identity.MyFilesBrowser").toRun(function () {
            lively.identity.MyFilesBrowser.open();       // finds the open one and brings it forward, or opens a new one
          });
        },

        // The person's wiki (a local identity): goes to the index of their pages, a world of its own, as the "Wiki page" card of My worlds'
        // Create picker does, but without asking for a new page. What was typed in a page that is open is saved first (the shell waits for
        // it), and a move that cannot save it stops, with the reason in the status line.
        openWiki: function openWiki() {
          lively.identity.localIdentity.wikiIndexGo({}, function (err) {
            if (err) $world.setStatusMessage(err.message || String(err), Color.red, 5);
          });
        },

        // The same as picking Diary in My worlds' Create picker (Template, then Diary): My worlds opens on the form that asks for the new
        // Diary world's name, and "Back" there leads to the template list as it does from the picker. The window's first list of worlds
        // arrives later and is dropped when the list is not what the window shows (WorldsBrowser.loadLocal), so it does not draw over the form.
        // One window at a time, like openMyWorlds: an open one is brought forward and shows the form.
        openDiary: function openDiary() {
          lively.require("lively.identity.WorldsBrowser").toRun(function () {
            var win = $world.submorphs.filter(function (m) { return m.name === "WorldsBrowser"; })[0];
            if (win) win.comeForward();
            else win = lively.BuildSpec("lively.identity.WorldsBrowser").createMorph().openInWorldCenter();
            if (win && win.showCreateForm) win.showCreateForm("diary");
          });
        },

        newPostcard: function newPostcard() {
          var handle = lively.identity.did.currentUser().handle;
          lively.require("lively.identity.PostCardEditor").toRun(function () {
            // _handle is bare (no '@') — PostCardEditor's PUT/GET URL building
            // literally prepends '/@' to it (same convention as PostCardMailbox's
            // inbox/deliveries/settings routes).
            lively.identity.PostCardEditor.newCard(handle);
          });
        },

        openMailbox: function openMailbox(tab) {
          lively.require("lively.identity.PostCardMailbox").toRun(function () {
            lively.identity.PostCardMailbox.open(tab);
          });
        },

        openMyConstellations: function openMyConstellations() {
          lively.require("lively.identity.ConstellationsBrowser").toRun(function () {
            lively.identity.ConstellationsBrowser.open();
          });
        },

        openFiles: function openFiles() {
          lively.require("lively.identity.FilesBrowser").toRun(function () {
            lively.identity.FilesBrowser.open();
          });
        },

        openSettings: function openSettings() {
          lively.require("lively.identity.SettingsDialog").toRun(function () {
            lively.identity.SettingsDialog.open();
          });
        },

        openTransit: function openTransit() {
          lively.require("lively.transit.TransitMapApp").toRun(function () {
            lively.transit.TransitMapApp.open();
          });
        },

        openCalendar: function openCalendar() {
          lively.require("lively.calendar.CalendarApp").toRun(function () {
            lively.calendar.CalendarApp.open();
          });
        },

        openWallet: function openWallet() {
          lively.require("lively.identity.Wallet").toRun(function () {
            lively.identity.Wallet.open();
          });
        },

        openMyHomestar: function openMyHomestar() {
          if (lively.identity.did.currentUser().local) return lively.identity.localIdentity.go("homestar");
          window.location.href = "/@" + encodeURIComponent(lively.identity.did.currentUser().handle);
        },

        openMyProfile: function openMyProfile() {
          lively.require("lively.identity.ProfileCard").toRun(function () {
            lively.identity.ProfileCard.open();
          });
        },

        // Opens the P2P E2EE direct-message thread list (p2pchat.md) —
        // the menu-bar entry point for reaching an existing conversation
        // without going through a friend's profile first. Individual
        // conversations are also reachable from the "Message" icon on each
        // friend nameplate row in ProfileCard.js's Friends widget.
        openMessages: function openMessages() {
          lively.require("lively.identity.DMChat").toRun(function () {
            lively.identity.DMChat.openInbox();
          });
        },

        update: function update() {
          if (!lively.identity || !lively.identity.did) return;
          var loggedIn = lively.identity.did.isLoggedIn();
          var user = loggedIn && lively.identity.did.currentUser();
          this.textString = loggedIn ? lively.identity.did.handleLabel() : "sign in";
          // A local identity's handle IS its DID: the avatar follows the identity, so renaming it does not change it (and
          // it matches the one on the home page and in the sign-in dialog).
          this.updateAvatar(loggedIn ? user.handle : null);
          this.fitWidth();
          this.placeUnreadDot();
          if (loggedIn) lively.identity.MenuBarEntry.startUnreadPolling(this);
          else lively.identity.MenuBarEntry.stopUnreadPolling();
          if (loggedIn && user.local) lively.identity.MenuBarEntry.startLocalMessages();
          if (loggedIn && user.local) lively.identity.MenuBarEntry.startWaitingKeys();
          else lively.identity.MenuBarEntry.stopWaitingKeys();
          if (loggedIn && user.local) lively.identity.MenuBarEntry.startCalls();
          else lively.identity.MenuBarEntry.stopCalls();
          if (loggedIn && user.local) lively.identity.MenuBarEntry.startLeft();
          else lively.identity.MenuBarEntry.stopLeft();
          if (loggedIn && user.local) lively.identity.MenuBarEntry.startBackup();
          else lively.identity.MenuBarEntry.stopBackup();
        },

        // A small red dot on the entry's top-right corner while there are
        // unread replies; n === 0 removes it. The count itself is in the
        // tooltip and in the menu's "Mailbox (n)" item.
        showUnread: function showUnread(n) {
          var D = this.UNREAD_DOT_SIZE;
          var w = lively.identity.MenuBarEntry.waitingKeys || 0, tips = [];
          if (n) tips.push(n + " unread " + (n === 1 ? "reply" : "replies") + " in your Mailbox");
          if (w) tips.push("keys are waiting for you in " + (w === 1 ? "one constellation" : w + " constellations"));
          this.setToolTip && this.setToolTip(tips.length ? tips.join("; ") : "Identity — sign in or manage your account");
          if (!n && !w) {
            if (this._unreadDot) { this._unreadDot.remove(); this._unreadDot = null; }
            return;
          }
          if (!this._unreadDot) {
            var dot = new lively.morphic.Box(lively.rect(0, 0, D, D));
            dot.applyStyle({
              fill: Color.rgb(225, 29, 72),
              borderWidth: 1.5,
              borderColor: Color.white,
              borderRadius: D / 2,
            });
            // Purely decorative: clicks must reach the entry underneath.
            dot.eventsAreIgnored = true;
            dot.draggingEnabled = false;
            dot.droppingEnabled = false;
            dot.grabbingEnabled = false;
            this._unreadDot = this.addMorph(dot);
            dot.renderContext().shapeNode.style.pointerEvents = "none";
          }
          this.placeUnreadDot();
        },

        placeUnreadDot: function placeUnreadDot() {
          if (!this._unreadDot) return;
          var D = this.UNREAD_DOT_SIZE;
          this._unreadDot.setPosition(lively.pt(this.getExtent().x - D - 1, 1));
        },

        // Widen the entry (never below its base width) so a long label — a
        // domain handle like "@tinylil.world" — isn't clipped. The label is
        // 13.33px Helvetica on one line (white-space: pre), measured with a
        // canvas in that font so it doesn't depend on the DOM having rendered
        // yet; padding is the entry's own left (incl. avatar) and right insets.
        fitWidth: function fitWidth() {
          var PAD = this.BASE_PADDING;
          var extra = this._avatarMorph ? this.AVATAR_SIZE + this.AVATAR_GAP : 0;
          var ctx = document.createElement("canvas").getContext("2d");
          ctx.font = '13.3333px "Helvetica Neue", Helvetica, sans-serif';
          var textW = Math.ceil(ctx.measureText(this.textString || "").width);
          var want = Math.max(this.BASE_WIDTH + extra, textW + PAD + extra + PAD + 4);
          if (Math.abs(this.getExtent().x - want) < 1) return;
          this.setExtent(this.getExtent().withX(want));
          this.owner && this.owner.relayout && this.owner.relayout();
          this.recenterText();
        },

        // Shows a small identicon (or the user's uploaded avatarUrl, once
        // fetched) to the left of the "@handle" label. Grows/shrinks this
        // entry's width to make room and re-triggers the bar's relayout,
        // same as updateText() does for label-width changes.
        updateAvatar: function updateAvatar(handle) {
          var self = this;
          var AV = this.AVATAR_SIZE, GAP = this.AVATAR_GAP, PAD = this.BASE_PADDING;

          if (!handle) {
            if (!this._avatarMorph) return;
            this._avatarMorph.remove();
            this._avatarMorph = null;
            this._avatarHandle = null;
            this.applyStyle({ padding: lively.Rectangle.inset(PAD, 0, PAD, 0) });
            this.setExtent(this.getExtent().withX(this.BASE_WIDTH));
            this.owner && this.owner.relayout && this.owner.relayout();
            this.recenterText();
            return;
          }

          if (!this._avatarMorph) {
            var img = new lively.morphic.Image(lively.rect(PAD, 0, AV, AV));
            img.applyStyle({ borderRadius: AV / 2, borderWidth: 0, clipMode: "hidden" });
            this._avatarMorph = this.addMorph(img);
            this.applyStyle({ padding: lively.Rectangle.inset(PAD + AV + GAP, 0, PAD, 0) });
            this.setExtent(this.getExtent().withX(this.BASE_WIDTH + AV + GAP));
            this.owner && this.owner.relayout && this.owner.relayout();
            this.recenterText();
          }
          this._avatarMorph.setPosition(
            lively.pt(PAD, Math.max(0, (this.getExtent().y - AV) / 2)));

          if (this._avatarHandle === handle) return;
          this._avatarHandle = handle;

          this._avatarMorph.setImageURL(
            lively.identity.postCardUtils.identiconDataUrl(handle, AV));

          // A local identity has no profile on a server to fetch an uploaded avatar from.
          if (/^did:keo:/.test(handle)) return;

          fetch("/@" + handle + "/profile", { credentials: "include" })
            .then(function (res) { return res.ok ? res.json() : null; })
            .then(function (env) {
              if (!env || self._avatarHandle !== handle || !self._avatarMorph) return;
              var payload = (env.record && env.record.payload) || {};
              if (payload.avatarUrl) self._avatarMorph.setImageURL(payload.avatarUrl);
            })
            .catch(function () {});
        },

        // Called when the morph is added to the world from a saved world file,
        // and by onFromBuildSpecCreated when created fresh.
        onLoad: function onLoad() {
          var self = this;
          this.listenForReconnect();
          var connect = function () {
            self.update();
            lively.bindings.connect(
              lively.identity.did, "identityChanged",
              self, "update",
            );
            lively.bindings.connect(
              lively.identity.did, "displayHandleChanged",
              self, "update",
            );
          };
          // If DID.js is already loaded (normal path: module loads before world
          // deserializes), connect immediately. Otherwise defer — toRun() fires
          // as soon as the module's onload callbacks run.
          if (lively.identity && lively.identity.did) {
            connect();
          } else {
            lively.require("lively.identity.DID").toRun(connect);
          }
        },

        onFromBuildSpecCreated: function onFromBuildSpecCreated() {
          this.onLoad();
          this.listenForReconnect();
        },

        // Once per page, whichever menu bar entry is made first (a flag on the window, not on the morph: a saved world must not
        // carry "already listening" into a page that is not).
        listenForReconnect: function listenForReconnect() {
          var li = lively.identity.localIdentity, self = this;
          if (!li || !li.isAvailable() || window.keoReconnectListening) return;
          window.keoReconnectListening = true;
          li.onReconnectRequest(function (ev) { if (ev && typeof ev.did === "string") self.openReconnect(ev.did, typeof ev.name === "string" ? ev.name : ""); });
          li.onOpenRequest(function (ev) { if (ev) self.openFromPopup(ev); });
        },

        // What else the toolbar popup can ask for (see LocalIdentity.onOpenRequest): the shell has already checked it.
        openFromPopup: function openFromPopup(ev) {
          var li = lively.identity.localIdentity;
          if (ev.what === "connect") return this.openPeerDialog();
          if (ev.what === "signout") return li.signOut(function () {});
          if (ev.what === "chat" && typeof ev.did === "string") {
            var label = typeof ev.name === "string" && ev.name ? ev.name : li.shortDid(ev.did);
            lively.require("lively.identity.DMChat").toRun(function () { lively.identity.DMChat.openLocal(label, ev.did); });
          }
        },
      }),
    );

  }); // end module('lively.identity.MenuBarEntry')
