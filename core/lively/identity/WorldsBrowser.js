/**
 * lively.identity.WorldsBrowser
 *
 * Floating window listing all worlds saved under the current user's identity.
 * Each row shows the entry's human-readable name, its web key (objId) followed
 * by a type label (World / Template · <key> / Wiki), and an "open" link
 * that navigates to /@handle/objId (or /@handle/wiki/<name> for a wiki page).
 * The search input filters by name (Enter to apply).
 * A "history" link drills into version history with per-version restore.
 *
 * A "Create" button opens a picker for three ways to make something new:
 *   - Blank world: a genuinely empty world under a chosen name. Built by
 *     fetching /blank.html (an already-proven, previously-saved empty world)
 *     and reusing its embedded <script type="text/x-lively-world"> JSON
 *     directly as the new envelope's record.payload — this sidesteps ever
 *     constructing/rendering a live World object (which would either miss
 *     internal setup World.createOn normally does, or clobber the live
 *     session's own $world if createOn were called directly).
 *   - Wiki page: a pure launcher into the existing NewWikiPageDialog/
 *     WikiEditor flow. Wiki pages save as type "wikipage", not "world", but
 *     are listed here too, labelled "Wiki". Inside keo (a local identity) the card goes to the person's wiki, the index of their pages (a
 *     world of its own, WikiIndex.openLocal, via LocalIdentity.wikiIndexGo) and has it ask for the new page's name, category and tags, as the
 *     host's card hands off to its wiki index with the same dialog; the pages this device holds are listed here, in the one list with the
 *     worlds, labelled "Wiki", and each has its own "open", which opens the page inside the wiki's index (in place when the index is the
 *     world already, else by restarting the world as the index with the page open; a page of someone else's that this device holds is gone
 *     to as a world of its own, LocalIdentity.wikiGo); no rename, tags, copy or delete: pages have none of those yet.
 *   - Template: a single list of presets that pre-populate a new world
 *     (Shop/Inventory/Gallery/Books/Music are wired up; Movie/Game are
 *     inert "Coming soon" placeholders for now). A chosen template is launched
 *     into the fresh world via a one-time ?template= query param, handled by
 *     WorldTemplateLauncher.js after the redirect.
 *
 * Dependencies:
 *   lively.identity.DID — isLoggedIn, currentUser
 *   lively.identity.WebKey — generateGenesisObjId (objId minting for new worlds)
 *   lively.identity.SignedSerializer — serializeToEnvelope (envelope build + sign)
 */

module("lively.identity.WorldsBrowser")
  .requires(
    "lively.identity.DID",
    "lively.identity.WebKey",
    "lively.identity.SignedSerializer",
    "lively.identity.LocalIdentity",
    "lively.identity.LocalFiles",
    "lively.persistence.BuildSpec",
    "lively.morphic.Complete",
  )
  .toRun(function () {
    lively.BuildSpec("lively.identity.WorldsBrowser", {
      _Extent: lively.pt(460, 400),
      _BorderRadius: 8,
      // Fill-frame/mat technique (see NewWikiPageDialog.js/ProfileCard.js):
      // the window's own fill shows through as a colored margin around the
      // gray content pane below and behind the title bar.
      _Fill: Color.rgb(0, 150, 136),
      className: "lively.morphic.Window",
      contentOffset: lively.pt(3, 22),
      draggingEnabled: true,
      droppingEnabled: false,
      layout: { adjustForNewBounds: true },
      name: "WorldsBrowser",
      submorphs: [
        {
          _Extent: lively.pt(454, 375),
          _BorderColor: Color.rgb(95, 94, 95),
          _BorderRadius: 4,
          _Fill: Color.rgb(243, 243, 243),
          _Position: lively.pt(3, 22),
          className: "lively.morphic.Box",
          layout: {
            adjustForNewBounds: true,
            resizeHeight: true,
            resizeWidth: true,
          },
          name: "worldsBrowserContent",
          submorphs: [],
        },
      ],

      // The base theme's default title-text color (#555) has too little contrast
      // against this window's teal _Fill, which shows through as the title bar's
      // own background (`.Window .TitleBar` is transparent by design). Scoped to
      // a shared class so it never affects any other window. Same technique, and
      // the same style element id, as AuthChoiceDialog.js / ProfileCard.js /
      // RegisterDialog.js, so whichever of them runs first installs it for all.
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

      onFromBuildSpecCreated: function onFromBuildSpecCreated() {
        this._ensureAccentChromeCss();
        this.addStyleClassName("identity-accent-chrome");
        this.targetMorph = this.get("worldsBrowserContent");
        var titleBar = this.makeTitleBar("My worlds", this.getExtent().x);
        this.titleBar = this.addMorph(titleBar);
        this.buildUI();
        this.loadWorlds();
        // Inside keo the worlds are on this device, not on a host: a change made anywhere (the world's own save, another window)
        // tells the page, and the list is read again while it is showing.
        if (this.isLocal()) {
          var self = this;
          // remove() runs whenever the window is taken out of the world, which also happens when it is brought forward (taken out and
          // put back at once), so the listener cannot be dropped there, nor a request still on its way be cancelled. A window that is
          // really closed is not in the world when the next event comes, and stops listening then; an answer or a search timer that
          // arrives for it is ignored because both check that the window is in the world.
          // "keo-wiki-changed" is the same for a wiki page the editor has just saved (a new page joins the list once it is first saved).
          this._onChanged = function () {
            if (!self.world()) {
              window.removeEventListener("keo-worlds-changed", self._onChanged);
              window.removeEventListener("keo-wiki-changed", self._onChanged);
              return;
            }
            self.refreshLocal();
          };
          window.addEventListener("keo-worlds-changed", this._onChanged);
          window.addEventListener("keo-wiki-changed", this._onChanged);
        }
      },

      // True inside keo with a local identity signed in: the worlds are saved on this device (shell/keo-worlds.js), searched and
      // changed through the shell, and nothing is asked of a host. Everywhere else this window works as it always did.
      isLocal: function isLocal() {
        var li = lively.identity.localIdentity, did = lively.identity.did;
        var user = did && did.isLoggedIn() && did.currentUser();
        return !!(li && li.isAvailable && li.isAvailable() && user && user.local);
      },

      buildUI: function buildUI() {
        var self = this;
        var content = this.get("worldsBrowserContent");
        if (!content) return;
        content.removeAllMorphs();

        var pad = 12;
        var w = content.getExtent().x - pad * 2;
        var y = pad;

        var createBtnW = 74;
        var searchW = w - createBtnW - 8;

        var searchInput = new lively.morphic.Text(lively.rect(pad, y, searchW, 26), "");
        searchInput.name = "searchInput";
        searchInput.applyStyle({
          allowInput: true,
          fontSize: 12,
          fill: Color.white,
          borderWidth: 1,
          borderColor: Color.rgb(190, 190, 190),
          borderRadius: 4,
          padding: lively.rect(26, 5, 0, 0),
        });
        searchInput.beInputLine();
        content.addMorph(searchInput);
        var local = this.isLocal();
        this._query = "";
        if (local) {
          // Searched as the person types (a short pause after the last key): the DOM's own `input` event, read from the field's text,
          // because a Text morph's onKeyUp can miss keys typed straight after the window opens. The browser's own focus ring (a black
          // box) is replaced by the accent colour on the field's border.
          var inputNode = searchInput.renderContext().shapeNode;
          inputNode.addEventListener("input", function () { self.setQuery(inputNode.textContent); });
          if (!document.getElementById("worlds-browser-style")) {
            var st = document.createElement("style");
            st.id = "worlds-browser-style";
            st.textContent = ".worlds-browser-input, .worlds-browser-input * { outline: none !important; }";
            document.head.appendChild(st);
          }
          inputNode.classList.add("worlds-browser-input");
          inputNode.addEventListener("focusin", function () { inputNode.style.borderColor = "rgb(240,26,105)"; });
          inputNode.addEventListener("focusout", function () { inputNode.style.borderColor = "rgb(190,190,190)"; });
        }

        var searchIcon = new lively.morphic.Text(lively.rect(pad + 6, y + 5, 16, 16), "search");
        searchIcon.applyStyle({
          allowInput: false,
          fontFamily: "'Material Symbols Rounded'",
          fontSize: 12,
          textColor: Color.rgb(150, 150, 150),
          fill: null,
          borderWidth: 0,
          borderColor: null,
        });
        searchIcon.eventsAreIgnored = true;
        searchIcon.draggingEnabled = false;
        searchIcon.droppingEnabled = false;
        searchIcon.grabbingEnabled = false;
        content.addMorph(searchIcon);
        searchIcon.renderContext().shapeNode.style.pointerEvents = "none";

        var createBtn = new lively.morphic.Text(lively.rect(pad + searchW + 8, y, createBtnW, 26), "Create");
        createBtn.name = "createBtn";
        createBtn.applyStyle({
          allowInput: false, fontSize: 13, fontWeight: "bold", textColor: Color.rgb(240, 26, 105),
          fill: Color.rgb(255, 240, 247), borderWidth: 1, borderColor: Color.rgb(240, 190, 210),
          borderRadius: 5,
        });
        createBtn.draggingEnabled = false;
        createBtn.droppingEnabled = false;
        createBtn.grabbingEnabled = false;
        createBtn.renderContext().shapeNode.style.cursor = "pointer";
        createBtn.onMouseOver = function () { createBtn.setFill(Color.rgb(255, 224, 238)); };
        createBtn.onMouseOut  = function () { createBtn.setFill(Color.rgb(255, 240, 247)); };
        createBtn.onMouseDown = function () {
          var win = lively.morphic.World.current().get("WorldsBrowser");
          if (win) win.showCreatePicker();
        };
        content.addMorph(createBtn);
        y += 34;

        // Locally, a row of three pills narrows the list to worlds or to wiki pages, and to its right a line says what the same words
        // find in My files. The filter is shown, not hidden: opening this window from My files with "Worlds" or "Wikis" lands here.
        if (local) {
          this._kind = "";
          this._filesHintText = "";
          // fontSize is in points (8.5 is about 11px). A pill is a small Box holding one label that is a line high and set in the middle,
          // because a Text taller than its line keeps its words at the top (see the kernel notes on centring a Text).
          var KIND_PILLS = [["All", "", 40], ["Worlds", "world", 62], ["Wikis", "wiki", 54]], px = pad;
          KIND_PILLS.forEach(function (k) {
            var pill = new lively.morphic.Box(lively.rect(px, y, k[2], 20));
            pill.name = "kindPill-" + (k[1] || "all");
            pill.applyStyle({ borderWidth: 1, borderRadius: 10 });
            pill.draggingEnabled = false; pill.droppingEnabled = false; pill.grabbingEnabled = false;
            pill.renderContext().shapeNode.style.cursor = "pointer";
            pill.onMouseDown = function () { self.setKind(k[1]); };
            content.addMorph(pill);
            var lbl = new lively.morphic.Text(lively.rect(0, 1, k[2], 17), k[0]);
            lbl.name = "kindPillLabel";
            lbl.applyStyle({ allowInput: false, fontSize: 8.5, align: "center", fill: null, borderWidth: 0, borderColor: null });
            lbl.eventsAreIgnored = true;
            lbl.draggingEnabled = false; lbl.droppingEnabled = false; lbl.grabbingEnabled = false;
            pill.addMorph(lbl);
            px += k[2] + 6;
          });
          var hint = new lively.morphic.Text(lively.rect(px + 8, y + 1, content.getExtent().x - pad - px - 8, 18), "");
          hint.name = "filesHint";
          hint.applyStyle({ allowInput: false, fontSize: 9, textColor: Color.rgb(240, 26, 105), fill: null, borderWidth: 0, borderColor: null });
          hint.draggingEnabled = false; hint.droppingEnabled = false; hint.grabbingEnabled = false;
          hint.renderContext().shapeNode.style.cursor = "pointer";
          hint.onMouseOver = function () { hint.setTextColor(Color.rgb(190, 15, 82)); };
          hint.onMouseOut  = function () { hint.setTextColor(Color.rgb(240, 26, 105)); };
          hint.onMouseDown = function () { self.showFilesWithQuery(); };
          hint.setVisible(false);
          content.addMorph(hint);
          this._paintKindPills();
          y += 28;
        }

        // Locally, a line under the list says what a change did (renamed, already exists, ...): a host-less list has no page to
        // navigate to that would show it.
        var listH = content.getExtent().y - y - pad - (local ? 22 : 0);
        var listBox = new lively.morphic.Box(lively.rect(pad, y, w, listH));
        listBox.name = "worldsList";
        listBox.applyStyle({
          fill: Color.white,
          clipMode: "auto",
          borderWidth: 1,
          borderColor: Color.rgb(220, 220, 220),
          borderRadius: 3,
        });
        content.addMorph(listBox);
        self.styleScrollList(listBox);
        if (local) {
          var statusText = new lively.morphic.Text(lively.rect(pad, y + listH + 3, w, 16), "");
          statusText.name = "worldsStatus";
          statusText.applyStyle({ allowInput: false, fontSize: 10, textColor: Color.rgb(140, 140, 140), fill: null, borderWidth: 0, borderColor: null });
          statusText.eventsAreIgnored = true;
          content.addMorph(statusText);
        }

        lively.bindings.connect(searchInput, "savedTextString", self, "filterWorlds");
      },

      loadWorlds: function loadWorlds() {
        if (this.isLocal()) return this.loadLocal();
        var self = this;
        var did = lively.identity.did;
        if (!did || !did.isLoggedIn()) {
          return self.showMessage("Sign in to view your worlds.");
        }
        var handle = did.currentUser().handle;
        self._handle = handle;
        self.showMessage("Loading...");

        fetch("/@" + handle, { credentials: "include", headers: { "Accept": "application/json" } })
          .then(function (r) { return r.json(); })
          .then(function (body) {
            var worlds = (body.objects || []).filter(function (e) {
              return e.type === "world" || e.type === "wikipage";
            });
            self._worlds = worlds;
            self.renderWorlds(worlds);
          })
          .catch(function (err) {
            self.showMessage("Could not load worlds: " + err.message);
          });
      },

      // ── this device's worlds (inside keo) ─────────────────────────────────────

      // Reads the library, or the search of it, from the shell. Every answer carries the number of the request that asked for it;
      // one that is no longer the latest (the person typed on) is dropped.
      loadLocal: function loadLocal() {
        var self = this, li = lively.identity.localIdentity, q = (this._query || "").trim();
        var seq = this._seq = (this._seq || 0) + 1;
        function done(err, items, skipped, wikiErr) {
          if (seq !== self._seq || !self.world() || !self.get("worldsList")) return;
          if (err) return self.showMessage("Could not load worlds: " + (err.message || err));
          self._worlds = items || [];
          self.renderLocalWorlds(self._worlds);
          self._loadFilesHint(q);
          self.refreshSpace();
          if (wikiErr) self.setLocalStatus("Your wiki pages could not be read: " + (wikiErr.message || wikiErr), true);
          else if (skipped) self.setLocalStatus(skipped + (skipped === 1 ? " world" : " worlds") + " could not be read for the search.", true);
        }
        // The wiki pages are kept in their own store, so they are read separately and put in the same list. Pages that cannot be read
        // leave the worlds showing, with a line that says so.
        function withWiki(err, items, skipped) {
          if (err || typeof li.wikiList !== "function") return done(err, items, skipped);
          li.wikiList(function (wikiErr, pages) {
            var wiki = wikiErr ? [] : self._wikiItems(pages, q);
            done(null, self._mergeWiki(items || [], wiki, q), skipped, wikiErr);
          });
        }
        if (q) li.worldSearch(q, function (err, r) { withWiki(err, r && r.hits, r && r.skipped); });
        else li.worldList(function (err, l) { withWiki(err, l, 0); });
      },

      // The shell's list of wiki pages as rows of this list: `wiki: true`, `savedAt` the time this device last took a change into the
      // page (an ISO time, like a world's). While searching, only the pages whose name holds the words (the shell searches worlds only).
      _wikiItems: function _wikiItems(pages, q) {
        var li = lively.identity.localIdentity;
        return li.wikiNameMatches(pages, q).map(function (p) {
          return { wiki: true, id: p.id, name: p.name, owner: p.owner, mine: !!p.mine, versions: p.versions, pending: p.pending || 0, savedAt: p.updated,
                   by: p.mine ? "yours" : "by " + li.shortDid(p.owner) };
        });
      },

      // One list, newest first. Both lists come newest first, so this is a merge that never reorders either: the worlds keep the order
      // the shell gave them. While searching the worlds keep their ranking and the pages follow.
      _mergeWiki: function _mergeWiki(worlds, wiki, q) {
        if (!wiki.length) return worlds;
        if (String(q || "").trim()) return worlds.concat(wiki);
        function t(x) { var v = Date.parse(x.savedAt); return isNaN(v) ? 0 : v; }
        var out = [], i = 0, j = 0;
        while (i < worlds.length || j < wiki.length) {
          if (j >= wiki.length || (i < worlds.length && t(worlds[i]) >= t(wiki[j]))) out.push(worlds[i++]);
          else out.push(wiki[j++]);
        }
        return out;
      },

      // The search field's text changed. A search opens every world's text in the shell, so it waits for a short pause in typing.
      setQuery: function setQuery(q, now) {
        var self = this;
        this._query = String(q == null ? "" : q);
        clearTimeout(this._debounce);
        if (now) return this.loadLocal();
        this._debounce = setTimeout(function () { if (self.world() && self.get("worldsList")) self.loadLocal(); }, 150);
      },

      // Reads the list again, but only while the list is what the window shows (not one of the Create pages).
      refreshLocal: function refreshLocal() {
        if (this.get("worldsList")) this.loadLocal();
      },

      // ── the filter pills, and the files that the same words find ─────────────────

      // "" (everything), "world" (worlds and templates) or "wiki" (wiki pages). Only what the list shows changes, so the answer the
      // list already has is drawn again and nothing is asked of the shell.
      setKind: function setKind(kind) {
        this._kind = kind === "world" || kind === "wiki" ? kind : "";
        this._paintKindPills();
        if (this.get("worldsList") && this._worlds) this.renderLocalWorlds(this._worlds);
      },

      _paintKindPills: function _paintKindPills() {
        var self = this;
        [["all", ""], ["world", "world"], ["wiki", "wiki"]].forEach(function (k) {
          var pill = self.get("kindPill-" + k[0]);
          if (!pill) return;
          var on = (self._kind || "") === k[1];
          var lbl = pill.get("kindPillLabel");
          pill.setFill(on ? Color.rgb(240, 26, 105) : Color.rgb(255, 240, 247));
          pill.setBorderColor(on ? Color.rgb(240, 26, 105) : Color.rgb(240, 190, 210));
          if (lbl) { lbl.setTextColor(on ? Color.white : Color.rgb(240, 26, 105)); lbl.setFontWeight(on ? "bold" : "normal"); }
        });
      },

      // What another window asks for: the words in the search field and the pill, as if the person had set them here. Nothing is
      // done outside keo (the host's list has neither).
      applyFilter: function applyFilter(opts) {
        if (!this.isLocal()) return;
        var o = opts || {}, search = this.get("searchInput");
        this._kind = o.kind === "world" || o.kind === "wiki" ? o.kind : "";
        this._paintKindPills();
        if (search) search.setTextString(String(o.query || ""));
        this.setQuery(String(o.query || ""), true);
      },

      // The rows that the pill lets through. A template is a world, so "Worlds" keeps it.
      _byKind: function _byKind(items) {
        var kind = this._kind;
        if (!kind) return items;
        return (items || []).filter(function (it) { return kind === "wiki" ? !!it.wiki : !it.wiki; });
      },

      // "Also in My files: 3 files", asked of the library after each search and shown at the right of the pills when there are words
      // and at least one file holds them. Nothing is shown otherwise (not "0 files"), and an answer that is no longer for the words in
      // the field, or that fails, leaves it hidden.
      _loadFilesHint: function _loadFilesHint(q) {
        var self = this, words = String(q || "").trim(), seq = this._hintSeq = (this._hintSeq || 0) + 1;
        function show(text) {
          var hint = self.get("filesHint");
          if (!hint) return;
          self._filesHintText = text || "";
          hint.setTextString(self._filesHintText);
          hint.setVisible(!!self._filesHintText);
        }
        if (!words) return show("");
        lively.identity.localFiles.search({ query: words, limit: 1, offset: 0 }, function (err, r) {
          if (seq !== self._hintSeq || !self.world()) return;
          var n = !err && r && r.total || 0;
          show(n > 0 ? "Also in My files: " + n + (n === 1 ? " file" : " files") : "");
        });
      },

      // A click on that line: My files, showing what the same words find there (every kind of file, every folder).
      showFilesWithQuery: function showFilesWithQuery() {
        var words = (this._query || "").trim();
        lively.require("lively.identity.MyFilesBrowser").toRun(function () {
          lively.identity.MyFilesBrowser.openWithQuery(words);
        });
      },

      // The line under the list: what a change did, or, when there is nothing to say, how much the library's files take and how much
      // room is left for more (the last answer from the shell, see refreshSpace).
      setLocalStatus: function setLocalStatus(msg, isError) {
        var t = this.get("worldsStatus");
        if (!t) return;
        this._statusMsg = msg || "";
        t.setTextString(this._statusMsg || this._spaceText || "");
        t.setTextColor(isError ? Color.rgb(200, 50, 50) : Color.rgb(140, 140, 140));
      },

      // "820 MB", "1.2 GB": 1024-based like the shell's sentences. Room is rounded down so the line never promises more than there is.
      _sizeText: function _sizeText(n, down) {
        var u = ["bytes", "KB", "MB", "GB", "TB"], i = 0, v = n;
        while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
        if (i === 0) return Math.round(v) + (Math.round(v) === 1 ? " byte" : " bytes");
        var r = (down ? Math.floor(v * 10) : Math.round(v * 10)) / 10;
        return (r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)) + " " + u[i];
      },

      // The sentence for the line: "Files 1.2 GB · room for about 8.9 GB more", "No files yet · room for about ...", or only the first
      // part when the browser does not say how much room there is. Empty when there is nothing to say.
      _spaceSentence: function _spaceSentence(sp) {
        if (!sp) return "";
        var files = sp.files > 0 ? "Files " + this._sizeText(sp.files, false) : "No files yet";
        if (typeof sp.free !== "number") return sp.files > 0 ? files : "";
        return files + " · " + (sp.free > 0 ? "room for about " + this._sizeText(sp.free, true) + " more" : "no room left for more");
      },

      // Asks the shell for the numbers and shows them when the line has nothing else to say. A failed question leaves the line as it was.
      refreshSpace: function refreshSpace() {
        var self = this, li = lively.identity.localIdentity;
        if (!li || typeof li.libSpace !== "function") return;
        li.libSpace(function (err, sp) {
          if (err || !self.world() || !self.get("worldsStatus")) return;
          self._spaceText = self._spaceSentence(sp);
          if (!self._statusMsg) self.setLocalStatus("");
        });
      },

      filterWorlds: function filterWorlds(query) {
        if (this.isLocal()) return this.setQuery(query, true);
        var self = this;
        var worlds = this._worlds || [];
        if (!query || !query.trim()) return this.renderWorlds(worlds);
        var q = query.trim().toLowerCase();
        this.renderWorlds(worlds.filter(function (e) {
          return self._entryName(e).toLowerCase().indexOf(q) !== -1;
        }));
      },

      // Display name for a list entry: worlds carry state.name; wiki pages
      // carry state.wikiName (the page's name, same one WikiIndex's cards
      // show) -- state.title is just the body's first line, often long or
      // empty, so it's only a fallback for pages with no wikiName.
      _entryName: function _entryName(e) {
        var s = e.state || {};
        return s.name || s.wikiName || s.title || e.objId;
      },

      // Type label shown after the web key: "Wiki", "Template · Shop" (a
      // world created from a template -- state.template is only recorded by
      // createWorld from now on, so older template worlds read as "World"),
      // or "World".
      _entryTypeLabel: function _entryTypeLabel(e) {
        if (e.type === "wikipage") return "Wiki";
        var t = e.state && e.state.template;
        if (t) return "Template · " + t.charAt(0).toUpperCase() + t.slice(1);
        return "World";
      },

      // Where "open" goes: a personal wiki page's friendly /wiki/<name> route
      // (same canonical URL WikiView's share link uses); everything else,
      // including constellation-scoped wiki pages, the generic objId route.
      _entryUrl: function _entryUrl(e, handle) {
        var wikiName = e.state && e.state.wikiName;
        if (e.type === "wikipage" && wikiName && !e.constellation) {
          return "/@" + handle + "/wiki/" + encodeURIComponent(wikiName);
        }
        return "/@" + handle + "/" + e.objId;
      },

      // Makes a clipped, vertically scrolling list box (the worlds list, the
      // history list, the create pickers) hold its rows without losing their
      // right-hand edge. A classic browser scrollbar takes ~15px out of the
      // box's inner width, and only once the list overflows, so rows built to the
      // box's outer width had their last ~15px (the "open" / "view →" links)
      // cut off by the overflow-x clip. This asks for a thin scrollbar and
      // reserves its space from the start (scrollbar-gutter: stable), so the inner
      // width is the same whether or not the list scrolls; pair it with
      // listInnerWidth() when sizing the rows. Call it right after the box has
      // been added to its owner (it styles the real DOM node). Not for a list
      // that should scroll horizontally.
      styleScrollList: function styleScrollList(listBox) {
        var s = listBox.renderContext().shapeNode.style;
        s.overflowX = "hidden";
        s.scrollbarWidth = "thin";
        s.scrollbarColor = "rgb(190, 190, 190) transparent";
        s.scrollbarGutter = "stable";
      },

      // The width rows should be built to: the list box's real inner width
      // (clientWidth: excludes its border and the reserved scrollbar gutter), not
      // its model extent. Call it after styleScrollList(). Falls back to the
      // model width minus a generous gutter + border if the node has no layout
      // yet (clientWidth is 0 for a node that is not in the document), so a row
      // never ends up wider than the visible area.
      listInnerWidth: function listInnerWidth(listBox) {
        var cw = listBox.renderContext().shapeNode.clientWidth;
        return cw > 0 ? cw : listBox.getExtent().x - 16;
      },

      showMessage: function showMessage(msg) {
        var listBox = this.get("worldsList");
        if (!listBox) return;
        listBox.removeAllMorphs();
        var w = listBox.getExtent().x;
        var t = new lively.morphic.Text(lively.rect(10, 10, w - 20, 20), msg);
        t.applyStyle({
          allowInput: false,
          fontSize: 11,
          textColor: Color.rgb(130, 130, 130),
          fill: null,
          borderWidth: 0,
          borderColor: null,
        });
        listBox.addMorph(t);
      },

      renderWorlds: function renderWorlds(worlds) {
        if (this.isLocal()) return this.renderLocalWorlds(worlds);
        var self = this;
        var listBox = this.get("worldsList");
        if (!listBox) return;
        listBox.removeAllMorphs();

        if (!worlds || worlds.length === 0) {
          return self.showMessage("No worlds found.");
        }

        var handle = this._handle;
        // The inner width, not the box's outer one: the scrollbar's space is
        // already taken out (see styleScrollList).
        var w = this.listInnerWidth(listBox);
        var rowH = 52;
        var y = 4;
        var PINK       = Color.rgb(240, 26, 105);
        var PINK_HOVER = Color.rgb(190, 15, 82);
        var GRAY       = Color.rgb(150, 150, 150);
        var GRAY_HOVER = Color.rgb(90, 90, 90);
        var ROW_HOVER  = Color.rgb(224, 247, 244);

        worlds.forEach(function (envelope) {
          var name = self._entryName(envelope);
          var url  = self._entryUrl(envelope, handle);

          var row = new lively.morphic.Box(lively.rect(0, y, w, rowH));
          row.applyStyle({ fill: null, borderWidth: 0 });
          row.draggingEnabled = false;
          row.droppingEnabled = false;
          row.grabbingEnabled = false;
          row.onMouseOver = function () { row.setFill(ROW_HOVER); };
          row.onMouseOut  = function () { row.setFill(null); };

          var nameText = new lively.morphic.Text(lively.rect(10, 7, w - 130, 20), name);
          nameText.applyStyle({
            allowInput: false,
            fontSize: 13,
            fontWeight: "bold",
            textColor: Color.rgb(40, 40, 40),
            fill: null,
            borderWidth: 0,
            borderColor: null,
          });
          nameText.eventsAreIgnored = true;
          nameText.draggingEnabled = false;
          nameText.droppingEnabled = false;
          nameText.grabbingEnabled = false;
          row.addMorph(nameText);

          var keyText = new lively.morphic.Text(lively.rect(10, 29, w - 130, 14), envelope.objId + "  ·  " + self._entryTypeLabel(envelope));
          keyText.applyStyle({
            allowInput: false,
            fontSize: 10,
            textColor: Color.rgb(170, 170, 170),
            fill: null,
            borderWidth: 0,
            borderColor: null,
          });
          keyText.eventsAreIgnored = true;
          keyText.draggingEnabled = false;
          keyText.droppingEnabled = false;
          keyText.grabbingEnabled = false;
          row.addMorph(keyText);

          var historyLink = new lively.morphic.Text(lively.rect(w - 118, 16, 52, 18), "history");
          historyLink.applyStyle({
            allowInput: false,
            fontSize: 12,
            textColor: GRAY,
            fill: null,
            borderWidth: 0,
            borderColor: null,
          });
          historyLink.draggingEnabled = false;
          historyLink.droppingEnabled = false;
          historyLink.grabbingEnabled = false;
          historyLink.renderContext().shapeNode.style.cursor = "pointer";
          historyLink._objId      = envelope.objId;
          historyLink._worldName  = name;
          historyLink.onMouseOver = function () { historyLink.setTextColor(GRAY_HOVER); };
          historyLink.onMouseOut  = function () { historyLink.setTextColor(GRAY); };
          historyLink.onMouseDown = function () {
            var win = lively.morphic.World.current().get("WorldsBrowser");
            if (win) win.showHistory(this._objId, this._worldName);
          };
          row.addMorph(historyLink);

          var openLink = new lively.morphic.Text(lively.rect(w - 42, 16, 34, 18), "open");
          openLink.applyStyle({
            allowInput: false,
            fontSize: 12,
            textColor: PINK,
            fill: null,
            borderWidth: 0,
            borderColor: null,
          });
          openLink.draggingEnabled = false;
          openLink.droppingEnabled = false;
          openLink.grabbingEnabled = false;
          openLink.renderContext().shapeNode.style.cursor = "pointer";
          openLink._url = url;
          openLink.onMouseOver = function () { openLink.setTextColor(PINK_HOVER); };
          openLink.onMouseOut  = function () { openLink.setTextColor(PINK); };
          openLink.onMouseDown = function () { window.location.href = this._url; };
          row.addMorph(openLink);

          var sep = new lively.morphic.Box(lively.rect(10, rowH - 1, w - 20, 1));
          sep.applyStyle({ fill: Color.rgb(225, 225, 225), borderWidth: 0 });
          row.addMorph(sep);

          listBox.addMorph(row);
          y += rowH + 2;
        });
      },

      // One row per world saved on this device. Same look as the host's rows (name, a grey line, "open"), with a "⋯" in the place of
      // "history" (a save on this device replaces the world, it keeps no versions) that opens a small menu: rename, tags and note, copy,
      // delete. While searching, a third line shows where the words were found, or the world's note.
      renderLocalWorlds: function renderLocalWorlds(worlds) {
        var self = this;
        var listBox = this.get("worldsList");
        if (!listBox) return;
        listBox.removeAllMorphs();
        this.setLocalStatus("");

        worlds = this._byKind(worlds);
        if (!worlds || worlds.length === 0) {
          var q = (this._query || "").trim();
          if (this._kind === "wiki") return self.showMessage(q ? "No wiki page matches “" + q + "”." : "No wiki pages yet. Choose Create to start one.");
          return self.showMessage(q ? "No world matches “" + q + "”." : "No saved worlds yet. Choose Create to start one.");
        }

        var w = this.listInnerWidth(listBox);
        var y = 4;
        var PINK       = Color.rgb(240, 26, 105);
        var PINK_HOVER = Color.rgb(190, 15, 82);
        var GRAY       = Color.rgb(150, 150, 150);
        var GRAY_HOVER = Color.rgb(90, 90, 90);
        var ROW_HOVER  = Color.rgb(224, 247, 244);

        function ago(iso) {
          var s = (Date.now() - Date.parse(iso)) / 1000;
          if (!(s >= 0)) return "";
          if (s < 60) return "just now";
          if (s < 3600) return Math.floor(s / 60) + " min ago";
          if (s < 86400) return Math.floor(s / 3600) + " h ago";
          if (s < 86400 * 30) return Math.floor(s / 86400) + " d ago";
          return new Date(iso).toLocaleDateString();
        }
        function size(n) { return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(0) + " KB" : (n / 1048576).toFixed(1) + " MB"; }
        function label(parent, str, x, yy, tw, h, size_, color, bold, name) {
          var t = new lively.morphic.Text(lively.rect(x, yy, tw, h), str);
          t.applyStyle({ allowInput: false, fontSize: size_, fontWeight: bold ? "bold" : "normal", textColor: color, fill: null, borderWidth: 0, borderColor: null });
          t.eventsAreIgnored = true;
          t.draggingEnabled = false; t.droppingEnabled = false; t.grabbingEnabled = false;
          if (name) t.name = name;
          parent.addMorph(t);
          return t;
        }
        // `onUp`: act on the mouse button coming up, not going down. A menu opened on the way down is removed by the world's own
        // handling of the same click before it has been placed (a null owner inside the menu's delayed positioning).
        function link(parent, str, x, yy, tw, color, hover, onClick, font, onUp) {
          var t = new lively.morphic.Text(lively.rect(x, yy, tw, 18), str);
          var style = { allowInput: false, fontSize: font ? 16 : 12, textColor: color, fill: null, borderWidth: 0, borderColor: null };
          if (font) style.fontFamily = font;
          t.applyStyle(style);
          t.draggingEnabled = false; t.droppingEnabled = false; t.grabbingEnabled = false;
          t.renderContext().shapeNode.style.cursor = "pointer";
          t.onMouseOver = function () { t.setTextColor(hover); };
          t.onMouseOut  = function () { t.setTextColor(color); };
          if (onUp) t.onMouseUp = function (evt) { onClick(); if (evt && evt.stop) evt.stop(); return true; };
          else t.onMouseDown = onClick;
          parent.addMorph(t);
          return t;
        }

        worlds.forEach(function (it) {
          var extra = it.snippet || it.note || "";
          var rowH = extra ? 66 : 52;
          var row = new lively.morphic.Box(lively.rect(0, y, w, rowH));
          row.applyStyle({ fill: null, borderWidth: 0 });
          row.name = "worldRow";
          row.worldName = it.name;
          row.draggingEnabled = false; row.droppingEnabled = false; row.grabbingEnabled = false;
          row.onMouseOver = function () { row.setFill(ROW_HOVER); };
          row.onMouseOut  = function () { row.setFill(null); };

          label(row, it.name, 10, 7, w - 130, 20, 13, Color.rgb(40, 40, 40), true, "worldName");
          var bits;
          if (it.wiki) {
            // A wiki page, kept in its own store: whose it is, how many changes it has, when this device last took one in.
            bits = ["Wiki", it.by, it.versions + (it.versions === 1 ? " change" : " changes")];
            if (it.savedAt) bits.push("saved " + ago(it.savedAt));
            if (it.pending) bits.push(it.pending + " waiting");
            row.wikiId = it.id;
          } else {
            bits = [it.template ? "Template · " + it.template.charAt(0).toUpperCase() + it.template.slice(1) : "World"];
            if (it.last) bits.push("last saved");
            bits.push("saved " + ago(it.savedAt));
            bits.push(size(it.bytes));
            if (it.tags && it.tags.length) bits.push(it.tags.map(function (t) { return "#" + t; }).join(" "));
          }
          label(row, bits.join("  ·  "), 10, 29, w - 20, 14, 10, Color.rgb(170, 170, 170), false, "worldMeta");
          if (extra) label(row, extra, 10, 45, w - 20, 14, 10, Color.rgb(110, 104, 134), false, "worldSnippet");

          // A page has no rename, tags, copy or delete yet, so it has no "⋯" menu.
          if (!it.wiki) {
            var more = link(row, "more_horiz", w - 76, 15, 26, GRAY, GRAY_HOVER, function () { self.openRowMenu(it); }, "'Material Symbols Rounded'", true);
            more.name = "worldMore";
          }
          var open = link(row, "open", w - 42, 16, 34, PINK, PINK_HOVER, function () { if (it.wiki) self.localOpenWiki(it); else self.localOpen(it.name); });
          open.name = "worldOpen";

          var sep = new lively.morphic.Box(lively.rect(10, rowH - 1, w - 20, 1));
          sep.applyStyle({ fill: Color.rgb(225, 225, 225), borderWidth: 0 });
          row.addMorph(sep);

          listBox.addMorph(row);
          y += rowH + 2;
        });
      },

      openRowMenu: function openRowMenu(it) {
        var self = this;
        lively.morphic.Menu.openAtHand(it.name, [
          ["Rename…",        function () { self.localRename(it); }],
          ["Tags & note…",   function () { self.localMeta(it); }],
          ["Copy…",          function () { self.localCopy(it); }],
          ["Delete…",        function () { self.localDelete(it); }],
        ]);
      },

      localOpen: function localOpen(name) {
        var self = this;
        this.setLocalStatus("Opening “" + name + "”…");
        lively.identity.localIdentity.go("world", name, function (err) {
          if (err && self.world()) self.setLocalStatus(err.message || String(err), true);
        });
      },

      // "open" on a wiki page's row opens the page where a person's pages are read: inside their wiki, the index (cards, the list of pages on
      // the left, the categories on the right, the page in the slot), as a page of a wiki is opened on a host. In a world that already is the
      // index the page just opens in its slot (the person's text is saved first, by the index); anywhere else the world frame restarts as the
      // index with the page open. The index lists only the person's own pages, so a page of someone else's that this device holds (it has
      // no list to be in) is gone to as a world of its own (LocalIdentity.wikiGo), where the editor shows it as it is allowed to. The shell
      // refuses a page it does not hold, and a move that cannot save what was typed stops, with the reason in the line under the list.
      localOpenWiki: function localOpenWiki(it) {
        var self = this, li = lively.identity.localIdentity;
        function failed(err) { if (err && self.world()) self.setLocalStatus(err.message || String(err), true); }
        this.setLocalStatus("Opening “" + it.name + "”…");
        if (!it.mine) return li.wikiGo({ id: it.id }, failed);
        var index = lively.identity.WikiIndex && lively.identity.WikiIndex.current;
        // Running = started in this frame and its first list read (a start that was refused, nobody signed in, never has the page list).
        if (index && index.openPageById && index._scope && index._isLocal() && index._pages) {
          return index.openPageById(it.id, function (err) {
            if (err) return failed(err);
            // The page is where the person is now: this window has done its work, as it has when a move replaces the world.
            if (self.world()) { self.setLocalStatus(""); if (self.initiateShutdown) self.initiateShutdown(); else self.remove(); }
          });
        }
        li.wikiIndexGo({ id: it.id }, failed);
      },

      // The "Wiki page" card of the Create picker, inside keo: goes to the person's wiki (the index of their pages, a world of its own) and has
      // it ask for the new page's name, category and tags, as the host's card hands off to the wiki index with its new-page dialog
      // (launchWikiCreation, "?new=1"). What was typed in a page that is open is saved first (the shell waits for it), and a failure stops the move.
      localWikiNew: function localWikiNew() {
        var self = this;
        if (self.world() && self.get("worldsBrowserContent")) self.showWorlds();
        self.setLocalStatus("Opening your wiki…");
        lively.identity.localIdentity.wikiIndexGo({ newPage: true }, function (err) {
          if (err && self.world()) self.setLocalStatus(err.message || String(err), true);
        });
      },

      // The four actions ask in the runtime's own prompt boxes and answer in the line under the list. Cancelling a box changes nothing.
      localRename: function localRename(it) {
        var self = this;
        $world.prompt("New name for “" + it.name + "”:", function (name) {
          if (name === null || name === undefined || !String(name).trim() || String(name).trim() === it.name) return;
          lively.identity.localIdentity.worldRename(it.name, String(name).trim(), function (err) {
            if (!self.world()) return;
            if (err) return self.setLocalStatus(err.message || String(err), true);
            self.refreshLocal();
          });
        }, it.name);
      },

      // Two questions, one after the other: the tags (comma-separated), then the note. Cancelling the first leaves both as they were.
      localMeta: function localMeta(it) {
        var self = this;
        $world.prompt("Tags for “" + it.name + "” (separate them with commas):", function (tags) {
          if (tags === null || tags === undefined) return;
          $world.prompt("A note about “" + it.name + "”:", function (note) {
            if (note === null || note === undefined) return;
            lively.identity.localIdentity.worldMeta(it.name, String(tags), String(note), function (err) {
              if (!self.world()) return;
              if (err) return self.setLocalStatus(err.message || String(err), true);
              self.refreshLocal();
            });
          }, it.note || "");
        }, (it.tags || []).join(", "));
      },

      localCopy: function localCopy(it) {
        var self = this;
        $world.prompt("Name for the copy of “" + it.name + "”:", function (name) {
          if (name === null || name === undefined || !String(name).trim()) return;
          lively.identity.localIdentity.worldDuplicate(it.name, String(name).trim(), function (err) {
            if (!self.world()) return;
            if (err) return self.setLocalStatus(err.message || String(err), true);
            self.refreshLocal();
          });
        }, it.name + " copy");
      },

      localDelete: function localDelete(it) {
        var self = this;
        $world.confirm("Delete “" + it.name + "” from this device? This cannot be undone.", function (yes) {
          if (!yes) return;
          lively.identity.localIdentity.worldRemove(it.name, function (err) {
            if (!self.world()) return;
            if (err) return self.setLocalStatus(err.message || String(err), true);
            self.refreshLocal();
          });
        });
      },

      // Presets that do something useful with no host. The others keep their data on a host (a library folder, the account's game
      // list, the parts catalogue) and, opened here, show an empty or "loading" screen for good, so they are listed but not offered.
      // Found by launching each one into a local world (2026-11): Diary and Shop draw and work on their own; Gallery, Books and Music
      // stay on "Loading ..."; Game and Inventory ask a host for their data. Change this list when a preset learns to work locally.
      _localTemplates: function _localTemplates() { return { shop: true, diary: true, books: true, music: true }; },

      // ── history view ──────────────────────────────────────────────────────────

      showHistory: function showHistory(objId, worldName) {
        var self   = this;
        var handle = this._handle;
        self._renderHistoryUI(objId, worldName, null); // show loading state
        fetch("/@" + handle + "/" + objId + "/versions", { credentials: "include", headers: { "Accept": "application/json" } })
          .then(function (r) { return r.json(); })
          .then(function (body) {
            self._renderHistoryUI(objId, worldName, body.versions || []);
          })
          .catch(function (err) {
            self._renderHistoryUI(objId, worldName, null, "Could not load versions: " + err.message);
          });
      },

      _renderHistoryUI: function _renderHistoryUI(objId, worldName, versions, errorMsg) {
        var content = this.get("worldsBrowserContent");
        if (!content) return;
        content.removeAllMorphs();

        var pad  = 12;
        var cw   = content.getExtent().x;
        var w    = cw - pad * 2;
        var y    = pad;
        var PINK = Color.rgb(240, 26, 105);
        var GRAY = Color.rgb(140, 140, 140);

        var PINK_HOVER = Color.rgb(190, 15, 82);

        // back link
        var backLink = new lively.morphic.Text(lively.rect(pad, y, 110, 18), "← My worlds");
        backLink.applyStyle({ allowInput: false, fontSize: 12, textColor: PINK, fill: null, borderWidth: 0, borderColor: null });
        backLink.draggingEnabled = false;
        backLink.droppingEnabled = false;
        backLink.grabbingEnabled = false;
        backLink.renderContext().shapeNode.style.cursor = "pointer";
        backLink.onMouseOver = function () { backLink.setTextColor(PINK_HOVER); };
        backLink.onMouseOut  = function () { backLink.setTextColor(PINK); };
        backLink.onMouseDown = function () {
          var win = lively.morphic.World.current().get("WorldsBrowser");
          if (win) win.showWorlds();
        };
        content.addMorph(backLink);

        // world name header
        var header = new lively.morphic.Text(lively.rect(pad + 118, y, w - 118, 18), worldName || objId);
        header.applyStyle({ allowInput: false, fontSize: 13, fontWeight: "bold",
          textColor: Color.rgb(40, 40, 40), fill: null, borderWidth: 0, borderColor: null });
        content.addMorph(header);
        y += 28;

        // divider
        var div = new lively.morphic.Box(lively.rect(pad, y, w, 1));
        div.applyStyle({ fill: Color.rgb(220, 220, 220), borderWidth: 0 });
        content.addMorph(div);
        y += 10;

        if (errorMsg) {
          var errT = new lively.morphic.Text(lively.rect(pad, y, w, 20), errorMsg);
          errT.applyStyle({ allowInput: false, fontSize: 11, textColor: GRAY, fill: null, borderWidth: 0, borderColor: null });
          content.addMorph(errT);
          return;
        }

        if (!versions) {
          var loading = new lively.morphic.Text(lively.rect(pad, y, w, 20), "Loading...");
          loading.applyStyle({ allowInput: false, fontSize: 11, textColor: GRAY, fill: null, borderWidth: 0, borderColor: null });
          content.addMorph(loading);
          return;
        }

        if (versions.length === 0) {
          var none = new lively.morphic.Text(lively.rect(pad, y, w, 20), "No version history found.");
          none.applyStyle({ allowInput: false, fontSize: 11, textColor: GRAY, fill: null, borderWidth: 0, borderColor: null });
          content.addMorph(none);
          return;
        }

        // versions newest-first; index 0 = current
        var ordered = versions.slice().reverse();
        var handle  = this._handle;

        var listBox = new lively.morphic.Box(lively.rect(pad, y, w, content.getExtent().y - y - pad));
        listBox.applyStyle({ fill: Color.white, clipMode: "auto",
          borderWidth: 1, borderColor: Color.rgb(220, 220, 220), borderRadius: 3 });
        content.addMorph(listBox);
        this.styleScrollList(listBox);
        // Rows from here on are built to the list's inner width (the header above
        // already used the content width).
        w = this.listInnerWidth(listBox);

        var rowH = 46;
        var ry   = 4;

        ordered.forEach(function (v, idx) {
          var isCurrent = idx === 0;

          var date = "—";
          try {
            var d = new Date(v.createdAt);
            date = d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
              + "  " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
          } catch (e) { date = v.createdAt || "—"; }

          var cidShort = v.cid ? v.cid.slice(0, 10) + "…" : "—";

          var row = new lively.morphic.Box(lively.rect(0, ry, w, rowH));
          row.applyStyle({ fill: null, borderWidth: 0 });
          row.draggingEnabled = false;
          row.droppingEnabled = false;
          row.grabbingEnabled = false;
          row.onMouseOver = function () { row.setFill(Color.rgb(224, 247, 244)); };
          row.onMouseOut  = function () { row.setFill(null); };

          var dateT = new lively.morphic.Text(lively.rect(10, 6, w - 160, 18), date);
          dateT.applyStyle({ allowInput: false, fontSize: 12,
            fontWeight: isCurrent ? "bold" : "normal",
            textColor: Color.rgb(40, 40, 40), fill: null, borderWidth: 0, borderColor: null });
          dateT.eventsAreIgnored = true;
          dateT.draggingEnabled = false;
          dateT.droppingEnabled = false;
          dateT.grabbingEnabled = false;
          row.addMorph(dateT);

          var cidT = new lively.morphic.Text(lively.rect(10, 26, w - 160, 14), cidShort);
          cidT.applyStyle({ allowInput: false, fontSize: 10, textColor: GRAY, fill: null, borderWidth: 0, borderColor: null });
          cidT.eventsAreIgnored = true;
          cidT.draggingEnabled = false;
          cidT.droppingEnabled = false;
          cidT.grabbingEnabled = false;
          row.addMorph(cidT);

          if (isCurrent) {
            var curLabel = new lively.morphic.Text(lively.rect(w - 148, 13, 60, 18), "current");
            curLabel.applyStyle({ allowInput: false, fontSize: 11, textColor: GRAY, fill: null, borderWidth: 0, borderColor: null });
            curLabel.eventsAreIgnored = true;
            curLabel.draggingEnabled = false;
            curLabel.droppingEnabled = false;
            curLabel.grabbingEnabled = false;
            row.addMorph(curLabel);
          } else {
            // view — non-destructive, opens the snapshot and lets you navigate back
            var viewLink = new lively.morphic.Text(lively.rect(w - 70, 13, 60, 18), "view →");
            viewLink.applyStyle({ allowInput: false, fontSize: 12, textColor: PINK, fill: null, borderWidth: 0, borderColor: null });
            viewLink.draggingEnabled = false;
            viewLink.droppingEnabled = false;
            viewLink.grabbingEnabled = false;
            viewLink.renderContext().shapeNode.style.cursor = "pointer";
            viewLink._vUrl = "/@" + handle + "/" + objId + "/at/" + encodeURIComponent(v.cid);
            viewLink.onMouseOver = function () { viewLink.setTextColor(PINK_HOVER); };
            viewLink.onMouseOut  = function () { viewLink.setTextColor(PINK); };
            viewLink.onMouseDown = function () { window.location.href = this._vUrl; };
            row.addMorph(viewLink);
          }

          var sep = new lively.morphic.Box(lively.rect(10, rowH - 1, w - 20, 1));
          sep.applyStyle({ fill: Color.rgb(225, 225, 225), borderWidth: 0 });
          row.addMorph(sep);

          listBox.addMorph(row);
          ry += rowH + 2;
        });
      },

      showWorlds: function showWorlds() {
        this.buildUI();
        this.loadWorlds();
      },

      // ── create flow ─────────────────────────────────────────────────────────

      // Shared row builder for the create-picker's 3 top-level cards and the
      // template list's items — a spec-level method (this._buildCreateCardRow),
      // not a free function in the enclosing .toRun() closure, since BuildSpec
      // method bodies are eval'd independently and don't share that closure
      // (see this file's other methods / ConstellationsBrowser.js's header note
      // for the same discipline).
      _buildCreateCardRow: function _buildCreateCardRow(w, rowH, iconName, title, subtitle, enabled, tagText) {
        var TEAL = Color.rgb(0, 150, 136);
        var GRAY = Color.rgb(160, 160, 160);
        var DARK = Color.rgb(40, 40, 40);
        var HOVER = Color.rgb(224, 247, 244);

        var row = new lively.morphic.Box(lively.rect(0, 0, w, rowH));
        row.applyStyle({ fill: Color.white, borderWidth: 1, borderColor: Color.rgb(228, 228, 228), borderRadius: 6 });
        row.draggingEnabled = false;
        row.droppingEnabled = false;
        row.grabbingEnabled = false;
        if (enabled) {
          row.renderContext().shapeNode.style.cursor = "pointer";
          row.onMouseOver = function () { row.setFill(HOVER); };
          row.onMouseOut  = function () { row.setFill(Color.white); };
        } else if (tagText === "Needs a host") {
          row.renderContext().shapeNode.title = "Keeps its data on a host, so it would stay empty here";
        } else {
          row.renderContext().shapeNode.title = "Coming soon — not available yet";
        }

        var icon = new lively.morphic.Text(lively.rect(16, (rowH - 24) / 2, 24, 24), iconName);
        icon.applyStyle({
          allowInput: false, fontFamily: "'Material Symbols Rounded'", fontSize: 18,
          textColor: enabled ? TEAL : GRAY, fill: null, borderWidth: 0, borderColor: null,
        });
        icon.eventsAreIgnored = true;
        icon.draggingEnabled = false;
        icon.droppingEnabled = false;
        icon.grabbingEnabled = false;
        row.addMorph(icon);

        var textW = tagText ? w - 60 - 100 : w - 60;

        var titleT = new lively.morphic.Text(lively.rect(52, 12, textW, 18), title);
        titleT.applyStyle({
          allowInput: false, fontSize: 13, fontWeight: "bold",
          textColor: enabled ? DARK : GRAY, fill: null, borderWidth: 0, borderColor: null,
        });
        titleT.eventsAreIgnored = true;
        titleT.draggingEnabled = false;
        titleT.droppingEnabled = false;
        titleT.grabbingEnabled = false;
        row.addMorph(titleT);

        var subT = new lively.morphic.Text(lively.rect(52, 32, textW, 16), subtitle);
        subT.applyStyle({ allowInput: false, fontSize: 11, textColor: GRAY, fill: null, borderWidth: 0, borderColor: null });
        subT.eventsAreIgnored = true;
        subT.draggingEnabled = false;
        subT.droppingEnabled = false;
        subT.grabbingEnabled = false;
        row.addMorph(subT);

        if (tagText) {
          var tag = new lively.morphic.Text(lively.rect(w - 106, (rowH - 20) / 2, 92, 20), tagText);
          tag.applyStyle({
            allowInput: false, fontSize: 10, textColor: Color.rgb(150, 150, 150),
            fill: Color.rgb(238, 238, 238), borderWidth: 1, borderColor: Color.rgb(220, 220, 220),
            borderRadius: 4,
          });
          tag.eventsAreIgnored = true;
          tag.draggingEnabled = false;
          tag.droppingEnabled = false;
          tag.grabbingEnabled = false;
          row.addMorph(tag);
        }

        return row;
      },

      showCreatePicker: function showCreatePicker() {
        var self = this;
        var content = this.get("worldsBrowserContent");
        if (!content) return;
        content.removeAllMorphs();

        var pad = 12;
        var w = content.getExtent().x - pad * 2;
        var y = pad;
        var PINK       = Color.rgb(240, 26, 105);
        var PINK_HOVER = Color.rgb(190, 15, 82);

        var backLink = new lively.morphic.Text(lively.rect(pad, y, 110, 18), "← My worlds");
        backLink.applyStyle({ allowInput: false, fontSize: 12, textColor: PINK, fill: null, borderWidth: 0, borderColor: null });
        backLink.draggingEnabled = false;
        backLink.droppingEnabled = false;
        backLink.grabbingEnabled = false;
        backLink.renderContext().shapeNode.style.cursor = "pointer";
        backLink.onMouseOver = function () { backLink.setTextColor(PINK_HOVER); };
        backLink.onMouseOut  = function () { backLink.setTextColor(PINK); };
        backLink.onMouseDown = function () {
          var win = lively.morphic.World.current().get("WorldsBrowser");
          if (win) win.showWorlds();
        };
        content.addMorph(backLink);
        y += 28;

        var header = new lively.morphic.Text(lively.rect(pad, y, w, 18), "Create new");
        header.applyStyle({ allowInput: false, fontSize: 13, fontWeight: "bold", textColor: Color.rgb(40, 40, 40), fill: null, borderWidth: 0, borderColor: null });
        content.addMorph(header);
        y += 26;

        var div = new lively.morphic.Box(lively.rect(pad, y, w, 1));
        div.applyStyle({ fill: Color.rgb(220, 220, 220), borderWidth: 0 });
        content.addMorph(div);
        y += 10;

        // Scrollable container for the cards, same idiom as the worlds list
        // / version-history list elsewhere in this file -- a fixed content
        // pane can't just keep growing to fit however many cards there are,
        // so cards go in their own clipped, independently-scrolling box
        // rather than straight into `content` (confirmed live: without
        // this, the template list's 6 rows ran ~80px past the window's own
        // bottom edge with nothing to clip or scroll them).
        var listH = content.getExtent().y - y - pad;
        var listBox = new lively.morphic.Box(lively.rect(pad, y, w, listH));
        listBox.applyStyle({ fill: null, clipMode: "auto", borderWidth: 0 });
        content.addMorph(listBox);
        self.styleScrollList(listBox);
        w = self.listInnerWidth(listBox);

        var cards = [
          { icon: "note_add",            title: "Blank world", subtitle: "Start with a completely empty world.", action: "blank" },
          { icon: "article",             title: "Wiki page",   subtitle: "Create a wiki page for your profile.", action: "wiki" },
          { icon: "dashboard_customize", title: "Template",    subtitle: "Start from a preset like Shop.",       action: "template" },
        ];
        // Inside keo a wiki page is kept on this device, not on a profile: the card says so, and starts the page here (see launchWikiCreation).
        if (this.isLocal()) cards[1].subtitle = "Write a page that stays on this device.";

        var rowH = 62;
        var ry = 0;
        cards.forEach(function (card) {
          var row = self._buildCreateCardRow(w, rowH, card.icon, card.title, card.subtitle, true, null);
          row.onMouseDown = function () {
            var win = lively.morphic.World.current().get("WorldsBrowser");
            if (!win) return;
            if (card.action === "blank") win.showCreateForm(null);
            else if (card.action === "wiki") win.launchWikiCreation();
            else if (card.action === "template") win.showCreateTemplateList();
          };
          row.setPosition(lively.pt(0, ry));
          listBox.addMorph(row);
          ry += rowH + 6;
        });
      },

      launchWikiCreation: function launchWikiCreation() {
        if (this.isLocal()) return this.localWikiNew();
        var user = lively.identity.did.currentUser();
        if (!user) return;
        // Wikis live on their own route, not inside whichever world this
        // browser happens to be open in: hand off to the wiki index, which
        // shows the new-page dialog and hosts the editor there
        // (WikiIndex.js's "?new=1" handling).
        // Mirrors "Blank world"/"Template"'s own redirect below -- without
        // this, navigating away from the CURRENT world triggers a real
        // "leave site?" beforeunload confirm that blocks the redirect until
        // a human dismisses it.
        if (lively.Config) lively.Config.askBeforeQuit = false;
        window.location.href = "/@" + encodeURIComponent(user.handle) + "/wiki?new=1";
      },

      showCreateTemplateList: function showCreateTemplateList() {
        var self = this;
        var content = this.get("worldsBrowserContent");
        if (!content) return;
        content.removeAllMorphs();

        var pad = 12;
        var w = content.getExtent().x - pad * 2;
        var y = pad;
        var PINK       = Color.rgb(240, 26, 105);
        var PINK_HOVER = Color.rgb(190, 15, 82);

        var backLink = new lively.morphic.Text(lively.rect(pad, y, 70, 18), "← Back");
        backLink.applyStyle({ allowInput: false, fontSize: 12, textColor: PINK, fill: null, borderWidth: 0, borderColor: null });
        backLink.draggingEnabled = false;
        backLink.droppingEnabled = false;
        backLink.grabbingEnabled = false;
        backLink.renderContext().shapeNode.style.cursor = "pointer";
        backLink.onMouseOver = function () { backLink.setTextColor(PINK_HOVER); };
        backLink.onMouseOut  = function () { backLink.setTextColor(PINK); };
        backLink.onMouseDown = function () {
          var win = lively.morphic.World.current().get("WorldsBrowser");
          if (win) win.showCreatePicker();
        };
        content.addMorph(backLink);
        y += 28;

        var header = new lively.morphic.Text(lively.rect(pad, y, w, 18), "Choose a template");
        header.applyStyle({ allowInput: false, fontSize: 13, fontWeight: "bold", textColor: Color.rgb(40, 40, 40), fill: null, borderWidth: 0, borderColor: null });
        content.addMorph(header);
        y += 26;

        var div = new lively.morphic.Box(lively.rect(pad, y, w, 1));
        div.applyStyle({ fill: Color.rgb(220, 220, 220), borderWidth: 0 });
        content.addMorph(div);
        y += 10;

        // Scrollable container, same reasoning as showCreatePicker's own --
        // this list has grown past what the fixed content pane can show
        // without clipping/scrolling (confirmed live: 6 rows ran ~80px past
        // the window's bottom edge when added straight to `content`).
        var listH = content.getExtent().y - y - pad;
        var listBox = new lively.morphic.Box(lively.rect(pad, y, w, listH));
        listBox.applyStyle({ fill: null, clipMode: "auto", borderWidth: 0 });
        content.addMorph(listBox);
        self.styleScrollList(listBox);
        w = self.listInnerWidth(listBox);

        var templates = [
          { icon: "storefront",     title: "Shop",                   subtitle: "A storefront to sell items.",              enabled: true,  key: "shop" },
          { icon: "inventory_2",    title: "Import from Inventory",  subtitle: "Browse your parts and drag one in.",       enabled: true,  key: "inventory" },
          { icon: "photo_library",  title: "Gallery",                subtitle: "Organize and display photos.",             enabled: true,  key: "gallery" },
          { icon: "movie",          title: "Movie",                  subtitle: "Organize your favorite movies.",           enabled: false, key: "movie" },
          { icon: "menu_book",      title: "Books",                  subtitle: "Organize your book collection.",           enabled: true,  key: "books" },
          { icon: "sports_esports", title: "Game",                   subtitle: "Organize your video games.",               enabled: true,  key: "game" },
          { icon: "library_music",  title: "Music",                  subtitle: "Organize your music collection.",          enabled: true,  key: "music" },
          { icon: "edit_note",      title: "Diary",                  subtitle: "Keep a private diary.",                    enabled: true,  key: "diary" },
        ];

        // Locally, a preset that keeps its data on a host is listed but not offered (see _localTemplates); "Coming soon" stays as it is.
        if (this.isLocal()) {
          var works = this._localTemplates();
          templates.forEach(function (t) { t.needsHost = t.enabled && !works[t.key]; if (t.needsHost) t.enabled = false; });
        }

        var rowH = 58;
        var ry = 0;
        templates.forEach(function (t) {
          var row = self._buildCreateCardRow(w, rowH, t.icon, t.title, t.subtitle, t.enabled, t.enabled ? null : (t.needsHost ? "Needs a host" : "Coming soon"));
          if (t.enabled) {
            row.onMouseDown = function () {
              var win = lively.morphic.World.current().get("WorldsBrowser");
              if (win) win.showCreateForm(t.key);
            };
          }
          row.setPosition(lively.pt(0, ry));
          listBox.addMorph(row);
          ry += rowH + 6;
        });
      },

      showCreateForm: function showCreateForm(template) {
        var content = this.get("worldsBrowserContent");
        if (!content) return;
        content.removeAllMorphs();

        var pad = 12;
        var w = content.getExtent().x - pad * 2;
        var y = pad;
        var PINK       = Color.rgb(240, 26, 105);
        var PINK_HOVER = Color.rgb(190, 15, 82);
        var GRAY       = Color.rgb(140, 140, 140);

        var backLink = new lively.morphic.Text(lively.rect(pad, y, 70, 18), "← Back");
        backLink.applyStyle({ allowInput: false, fontSize: 12, textColor: PINK, fill: null, borderWidth: 0, borderColor: null });
        backLink.draggingEnabled = false;
        backLink.droppingEnabled = false;
        backLink.grabbingEnabled = false;
        backLink.renderContext().shapeNode.style.cursor = "pointer";
        backLink.onMouseOver = function () { backLink.setTextColor(PINK_HOVER); };
        backLink.onMouseOut  = function () { backLink.setTextColor(PINK); };
        backLink.onMouseDown = function () {
          var win = lively.morphic.World.current().get("WorldsBrowser");
          if (!win) return;
          if (template) win.showCreateTemplateList();
          else win.showCreatePicker();
        };
        content.addMorph(backLink);
        y += 28;

        var titleStr = template === "shop" ? "New Shop world"
          : template === "inventory" ? "New world with Inventory"
          : template === "diary" ? "New Diary world"
          : template === "game" ? "New Game world"
          : template ? "New " + template.charAt(0).toUpperCase() + template.slice(1) + " world"
          : "New blank world";
        var header = new lively.morphic.Text(lively.rect(pad, y, w, 18), titleStr);
        header.applyStyle({ allowInput: false, fontSize: 13, fontWeight: "bold", textColor: Color.rgb(40, 40, 40), fill: null, borderWidth: 0, borderColor: null });
        content.addMorph(header);
        y += 30;

        var label = new lively.morphic.Text(lively.rect(pad, y, w, 16), "Name");
        label.applyStyle({ allowInput: false, fontFamily: "Arial, sans-serif", fontSize: 11, textColor: GRAY, fill: null, borderWidth: 0, borderColor: null });
        content.addMorph(label);
        y += 20;

        var nameInput = new lively.morphic.Text(lively.rect(pad, y, w, 26), "");
        nameInput.name = "createNameInput";
        nameInput.applyStyle({
          allowInput: true, fontSize: 12, fill: Color.white, borderWidth: 1,
          borderColor: Color.rgb(190, 190, 190), borderRadius: 4, padding: lively.rect(6, 5, 0, 0),
        });
        nameInput.beInputLine();
        content.addMorph(nameInput);
        this._createNameInput = nameInput;
        y += 36;

        var createBtn = new lively.morphic.Text(lively.rect(pad, y, 90, 26), "Create");
        createBtn.name = "createSubmitBtn";
        createBtn.applyStyle({
          allowInput: false, fontSize: 13, fontWeight: "bold", textColor: PINK,
          fill: Color.rgb(255, 240, 247), borderWidth: 1, borderColor: Color.rgb(240, 190, 210),
          borderRadius: 5,
        });
        createBtn.draggingEnabled = false;
        createBtn.droppingEnabled = false;
        createBtn.grabbingEnabled = false;
        createBtn.renderContext().shapeNode.style.cursor = "pointer";
        createBtn.onMouseOver = function () { createBtn.setFill(Color.rgb(255, 224, 238)); };
        createBtn.onMouseOut  = function () { createBtn.setFill(Color.rgb(255, 240, 247)); };
        createBtn.onMouseDown = function () {
          var win = lively.morphic.World.current().get("WorldsBrowser");
          if (win) win.submitCreate(template);
        };
        content.addMorph(createBtn);

        var statusText = new lively.morphic.Text(lively.rect(pad + 100, y + 4, w - 100, 18), "");
        statusText.applyStyle({ allowInput: false, fontSize: 11, textColor: GRAY, fill: null, borderWidth: 0, borderColor: null });
        content.addMorph(statusText);
        this._createStatusText = statusText;
      },

      setCreateStatus: function setCreateStatus(msg, isError) {
        if (!this._createStatusText) return;
        this._createStatusText.setTextString(msg || "");
        this._createStatusText.setTextColor(isError ? Color.rgb(200, 50, 50) : Color.rgb(140, 140, 140));
      },

      submitCreate: function submitCreate(template) {
        var name = ((this._createNameInput && this._createNameInput.textString) || "").trim();
        if (!name) return this.setCreateStatus("Enter a name first.", true);
        if (this.isLocal()) return this.createLocal(name, template);
        this.setCreateStatus("Fetching template…");
        this.createWorld(name, template);
      },

      // A new world on this device: the shell makes it under the name (and refuses a name that is taken), restarts the world, and the
      // world fills in the preset and saves itself once it is up. This window goes away with the old world; an error stays here.
      createLocal: function createLocal(name, template) {
        var self = this;
        this.setCreateStatus("Creating…");
        lively.identity.localIdentity.goNew(name, template || null, function (err) {
          if (err && self.world()) self.setCreateStatus(err.message || String(err), true);
        });
      },

      // Fetches blank.html's already-serialized empty-world JSO and reuses it
      // directly as the new envelope's record.payload -- see this file's
      // header comment for why (no live World construction/rendering needed).
      createWorld: function createWorld(name, template) {
        var self = this;
        var did = lively.identity.did;
        var user = did.currentUser();
        if (!user) return self.setCreateStatus("Sign in required.", true);

        fetch("/blank.html")
          .then(function (r) { return r.text(); })
          .then(function (html) {
            var m = html.match(/<script[^>]*type="text\/x-lively-world"[^>]*>([\s\S]*?)<\/script>/);
            if (!m) throw new Error("blank world template not found");
            var jso = JSON.parse(m[1]);

            // Scrub stale dev-machine bookkeeping baked into blank.html's own
            // last save (a local filesystem user id + working directories) --
            // cosmetic only, not required for the world to load.
            var rootObj = jso.registry && jso.registry[jso.id];
            if (rootObj) {
              delete rootObj.currentUser;
              delete rootObj.knownWorkingDirectories;
            }

            self.setCreateStatus("Generating…");
            lively.identity.webKey.generateGenesisObjId(user.did, function (err, gen) {
              if (err) return self.setCreateStatus("Error: " + err.message, true);

              var method = did.findMethodByCredentialId(user.document, user.credentialId);

              self.setCreateStatus("Signing… (confirm your passkey if prompted)");
              lively.identity.signedSerializer.serializeToEnvelope({
                jso: jso,
                type: "world",
                objId: gen.objId,
                genesisNonce: gen.genesisNonce,
                publicKeyJwk: method ? method.publicKeyJwk : null,
                stateMeta: template ? { name: name, template: template } : { name: name },
              }, function (err, envelope) {
                if (err) return self.setCreateStatus("Error: " + err.message, true);

                self.setCreateStatus("Creating…");
                fetch("/@" + user.handle + "/" + gen.objId, {
                  method: "PUT",
                  credentials: "include",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(envelope),
                })
                  .then(function (r) { return r.json(); })
                  .then(function (body) {
                    if (!body.ok) return self.setCreateStatus("Create failed: " + (body.error || "?"), true);
                    self.setCreateStatus("Created — opening…");
                    // Without this, navigating away from the CURRENT world
                    // triggers a real "leave site?" beforeunload confirm
                    // (askBeforeQuit) that blocks the redirect until a human
                    // dismisses it -- confirmed live. Widgets.js's own
                    // "Save world as..."/"Save world" do the same before
                    // their redirect.
                    if (lively.Config) lively.Config.askBeforeQuit = false;
                    var url = "/@" + user.handle + "/" + gen.objId;
                    if (template) url += "?template=" + encodeURIComponent(template);
                    window.location.href = url;
                  })
                  .catch(function (e) { self.setCreateStatus("Create failed: " + e.message, true); });
              });
            });
          })
          .catch(function (err) { self.setCreateStatus("Could not create world: " + err.message, true); });
      },
    });
  }); // end module('lively.identity.WorldsBrowser')
