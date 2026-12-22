/**
 * lively.identity.BackupTab
 *
 * The Backup tab of the Settings window (SettingsDialog, a local identity in the keo app): whether this identity's backup is in good order, where the copies go, the copies
 * that are in the folder (newest first, each with a Download button), and the buttons that act: Back up now, Change folder, Allow (the browser wants the person's OK to use the
 * folder again), Choose folder, and Download a backup file. keo never deletes a copy: the tab lists and downloads them, and says so.
 *
 * Why a module of its own and not methods of SettingsDialog's BuildSpec: a BuildSpec method is rebuilt from its source text and loses its closure, and this tab shares helpers.
 * Everything here is an ordinary function reached by its global path; the dialog keeps only the state (`dlg._bkt`) and two one-line methods the buttons call
 * (`_bkPress`, `_bkReload`).
 *
 * What is asked of the shell, all through lively.identity.localIdentity: backupOverview (what the tab draws), backupNow, backupPick, backupAllow, backupDownload and backupFile.
 * Each of those but the first puts the shell's own question to the person; none asks the passkey. The world gets a folder NAME, times, counts and the names of this identity's
 * own copy files, never a path or a handle.
 *
 * Words: "backup" is the thing, "back up" is the act (the button is "Back up now").
 * Drawn like BackupStep and the rest of the Settings window: the window's own sizes (a label column of 118, notes of 10), the keo primary button green with white words, state
 * colours (amber for a warning, green for well, red for a refusal) that are never pink.
 */

module("lively.identity.BackupTab")
  .requires("lively.identity.LocalIdentity", "lively.identity.BackupStep")
  .toRun(function () {

    var MARGIN = 18, W = 498, LBL_W = 140, LINE = 18, ROW_H = 32, VISIBLE = 3;
    var C = {
      label: Color.rgb(140, 140, 148), value: Color.rgb(50, 50, 58), section: Color.rgb(80, 80, 80), note: Color.rgb(140, 140, 148), body: Color.rgb(100, 100, 108),
      line: Color.rgb(221, 221, 221), faint: Color.rgb(228, 228, 228), green: Color.rgb(47, 158, 91),
      warnBg: Color.rgb(255, 247, 230), warnLine: Color.rgb(240, 217, 168), warnText: Color.rgb(94, 63, 8),
      goodBg: Color.rgb(237, 247, 241), goodLine: Color.rgb(159, 210, 179), goodText: Color.rgb(31, 107, 62),
      badBg: Color.rgb(253, 238, 236), badLine: Color.rgb(227, 166, 160), badText: Color.rgb(140, 42, 31)
    };
    var ICONS = "'Material Symbols Rounded'";

    var NS = {

      state: function state(dlg) { return dlg._bkt || (dlg._bkt = { data: null, error: null, busy: false, note: null, loading: false }); },

      // ── words for what the shell tells ──
      two: function two(n) { return (n < 10 ? "0" : "") + n; },
      // A time for a person: "today, 21:48", "yesterday, 09:12", "14 Dec 2026, 09:12"; a name with no time in it (dayOnly) gives the day alone.
      when: function when(iso, dayOnly) {
        var d = new Date(iso);
        if (isNaN(d.getTime())) return "unknown";
        var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        var now = new Date(), clock = NS.two(d.getHours()) + ":" + NS.two(d.getMinutes());
        var day0 = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
        var diff = Math.round((day0(now) - day0(d)) / 86400000);
        var day = diff === 0 ? "today" : diff === 1 ? "yesterday" : d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
        return dayOnly ? day : day + ", " + clock;
      },
      size: function size(bytes) {
        if (typeof bytes !== "number") return "";
        return bytes < 1024 ? bytes + " B" : Math.max(1, Math.round(bytes / 1024)) + " KB";
      },
      // What the sentence from the shell says when it is only "you did not confirm" (information, not a fault).
      isInfo: function isInfo(text) { return /not confirmed|declined a moment ago|No folder was chosen|Nothing was chosen/.test(String(text)); },

      // ── the small pieces (positions are in the content pane's own coordinates) ──
      sectionLabel: function sectionLabel(content, y, str) {
        lively.identity.BackupStep.t(content, str, MARGIN, y, W, 16, { pt: 12, bold: true, color: C.section });
        return y + 22;
      },
      note: function note(content, y, str, name) {
        var B = lively.identity.BackupStep, h = B.lineCount(str, 10 * 4 / 3, W) * LINE + 4;
        B.t(content, str, MARGIN, y, W, h, { pt: 10, color: C.note, name: name });
        return y + h + 6;
      },
      body: function body(content, y, str, name) {
        var B = lively.identity.BackupStep, h = B.lineCount(str, 10 * 4 / 3, W) * LINE + 4;
        B.t(content, str, MARGIN, y, W, h, { pt: 10, color: C.body, name: name });
        return y + h + 6;
      },
      divider: function divider(content, y) {
        var line = new lively.morphic.Box(lively.rect(MARGIN, y + 8, W, 1));
        line.applyStyle({ fill: C.faint, borderWidth: 0 });
        line.ignoreEvents();
        content.addMorph(line);
        return y + 8 + 20;
      },
      // A soft box in a state tone: warn (amber), good (green), bad (red).
      tone: function tone(content, y, str, kind, name) {
        var B = lively.identity.BackupStep;
        var P = { warn: [C.warnBg, C.warnLine, C.warnText], good: [C.goodBg, C.goodLine, C.goodText], bad: [C.badBg, C.badLine, C.badText] }[kind];
        var w = W - 20, n = B.lineCount(str, 12, w), h = n * LINE + 12;
        var box = new lively.morphic.Box(lively.rect(MARGIN, y, W, h));
        box.applyStyle({ fill: P[0], borderWidth: 1, borderColor: P[1], borderRadius: 8 });
        box.ignoreEvents();
        if (name) box.name = name;
        content.addMorph(box);
        B.t(box, str, 10, 6, w, n * LINE + 4, { pt: 9, color: P[2], name: name ? name + "Text" : null });
        return y + h + 10;
      },
      // A label, its value, and, when `btn` is given, a button at the right: { text, act, arg, name }.
      infoRow: function infoRow(dlg, content, y, label, value, o) {
        o = o || {};
        var B = lively.identity.BackupStep, BTN_W = 112;
        B.t(content, label, MARGIN, y + 3, LBL_W, 20, { pt: 11, color: C.label, name: o.name ? o.name + "Label" : null });
        B.t(content, value, MARGIN + LBL_W, y + 3, W - LBL_W - (o.btn ? BTN_W + 10 : 0), 20, { pt: 12, color: o.faint ? C.label : C.value, italic: !!o.faint, name: o.name });
        if (o.btn) NS.button(dlg, content, MARGIN + W - BTN_W, y, BTN_W, o.btn.text, "plain", o.btn.act, o.btn.arg, o.btn.name);
        return y + 30;
      },
      // A button in the Settings window's own shape (24 high, radius 8). kind: main (green, white words), plain (grey), off (grey, words faded, takes no press). `slot` names the dialog method a press calls ({ act, arg }); it is the Backup tab's own unless another section (PqKeysSection) passes its own.
      button: function button(dlg, content, x, y, w, text, kind, act, arg, name, slot) {
        var b = new lively.morphic.Button(lively.rect(x, y, w, 24), text);
        if (name) b.name = name;
        content.addMorph(b);
        var main = kind === "main", off = kind === "off";
        var line = main ? "rgb(47,158,91)" : "rgb(223,223,233)", fill = main ? "rgb(47,158,91)" : off ? "rgb(240,240,240)" : "rgb(247,247,250)";
        var ink = main ? "#fff" : off ? "#b0b0b0" : "#46464f";
        var lineC = main ? Color.rgb(47, 158, 91) : Color.rgb(223, 223, 233), fillC = main ? Color.rgb(47, 158, 91) : off ? Color.rgb(240, 240, 240) : Color.rgb(247, 247, 250);
        b.applyStyle({ borderColor: lineC, borderWidth: 1, borderRadius: 8, fill: fillC, fontSize: 11 });
        b.setAppearanceStylingMode(false);
        b.setBorderStylingMode(false);
        if (b.label) b.label.setTextColor(main ? Color.white : off ? Color.rgb(176, 176, 176) : Color.rgb(70, 70, 79));
        // applyStyle alone does not reach the page for a button made in code (kernel notes): write the same values to the nodes a moment later
        (function () {
          var node = b.renderContext && b.renderContext().shapeNode;
          if (node) { node.style.borderColor = line; node.style.borderWidth = "1px"; node.style.borderRadius = "8px"; node.style.background = fill; }
          var ln = b.label && b.label.renderContext && b.label.renderContext().shapeNode;
          if (ln) { ln.style.color = ink; if (main) ln.style.fontWeight = "bold"; Array.prototype.forEach.call(ln.querySelectorAll("*"), function (c) { c.style.color = ink; if (main) c.style.fontWeight = "bold"; }); }
        }).delay(0);
        if (off) b.setActive(false);
        else {
          b._bkAct = act; b._bkArg = arg;
          lively.bindings.connect(b, "fire", dlg, slot || "_bkPress", { converter: function () { return { act: this.sourceObj._bkAct, arg: this.sourceObj._bkArg }; } });
        }
        return b;
      },

      // ── loading ──
      // Asks the shell what the tab should show, then draws it again if the tab is still the one in front.
      load: function load(dlg) {
        var st = NS.state(dlg);
        if (st.loading) return;
        st.loading = true;
        lively.identity.localIdentity.backupOverview(function (err, r) {
          st.loading = false;
          if (err) { st.error = lively.identity.BackupStep.words(err); st.data = null; }
          else { st.error = null; st.data = r || null; }
          if (dlg.world() && dlg._tab === "backup") dlg._render();
        });
      },

      // ── drawing ──
      // Draws the tab into `content` from y; returns the y below it.
      render: function render(dlg, content, y) {
        var st = NS.state(dlg), d = st.data, B = lively.identity.BackupStep;
        y = NS.sectionLabel(content, y, "Backup");
        if (!d) {
          if (st.error) {
            y = NS.tone(content, y, "Could not read the state of your backup. " + st.error, "bad", "bkTabTone");
            NS.button(dlg, content, MARGIN, y, 110, "Try again", "plain", "reload", null, "bkTabRetry");
            return y + 36;
          }
          return NS.note(content, y, "Loading…", "bkTabLoading");
        }
        var kind = d.kind, folder = d.folder ? B.shortName(d.folder, 40) : "";
        var hasFolder = kind === "ok" || kind === "owed" || kind === "needsOk";
        var busy = st.busy;

        // what is true now
        if (kind === "ok") y = NS.tone(content, y, "Your identity is backed up.", "good", "bkTabTone");
        else if (kind === "owed") y = NS.tone(content, y, "Your backup is out of date. " + (d.text || ""), "warn", "bkTabTone");
        else if (kind === "needsOk") y = NS.tone(content, y, "keo needs your OK to use " + folder + ". The browser asks again after it restarts. Nothing is lost.", "warn", "bkTabTone");
        else if (kind === "unreachable") y = NS.tone(content, y, "Your identity is not backed up. " + (d.text || ""), "bad", "bkTabTone");
        else {
          var dl = d.downloadedAt ? " Your last file was downloaded on " + NS.when(d.downloadedAt, false) + "; keo cannot see where it went or whether it is still there." : "";
          y = NS.tone(content, y, "No folder is set. Without a backup, this identity can be lost for good if this browser clears its stored data." + dl, "warn", "bkTabTone");
        }

        // the facts
        if (kind === "none") y = NS.infoRow(dlg, content, y, "Folder", "None chosen", { faint: true, name: "bkTabFolder" });
        else if (kind === "unreachable") y = NS.infoRow(dlg, content, y, "Folder", folder + " (cannot be reached)", { name: "bkTabFolder" });
        else y = NS.infoRow(dlg, content, y, "Folder", folder, { name: "bkTabFolder", btn: busy ? null : { text: "Change folder …", act: "pick", name: "bkTabChange" } });
        if (kind !== "none") y = NS.infoRow(dlg, content, y, "Last copy", d.lastCopy ? NS.when(d.lastCopy, false) : "None yet", { name: "bkTabLast", faint: !d.lastCopy });
        if (kind === "ok" || kind === "owed") y = NS.infoRow(dlg, content, y, "Copies in the folder", String(d.count) + (d.more ? "+" : ""), { name: "bkTabCount" });

        // the buttons
        y += 2;
        if (kind === "ok" || kind === "owed") NS.button(dlg, content, MARGIN, y, 120, "Back up now", busy ? "off" : "main", "now", null, "bkTabNow");
        else if (kind === "needsOk") NS.button(dlg, content, MARGIN, y, 90, "Allow", busy ? "off" : "main", "allow", null, "bkTabAllow");
        else {
          NS.button(dlg, content, MARGIN, y, 130, "Choose folder …", busy ? "off" : "main", "pick", null, "bkTabChoose");
          NS.button(dlg, content, MARGIN + 140, y, 170, "Download a backup file", busy ? "off" : "plain", "file", null, "bkTabFile");
        }
        y += 34;
        if (st.note) y = NS.tone(content, y, st.note.text, st.note.kind, "bkTabNote");
        else if (busy) y = NS.note(content, y, "Waiting for you …", "bkTabBusy");

        if (kind === "ok" || kind === "owed") {
          y = NS.note(content, y, "keo saves a new copy each time your identity changes (when a device is linked, for example). Back up now saves one even if nothing changed.", "bkTabHow");
        } else if (kind === "unreachable" || kind === "none") {
          y = NS.note(content, y, "Download a backup file makes a fresh copy and hands it to your browser's downloads. keo cannot see afterwards where it went.", "bkTabDlNote");
        } else if (kind === "needsOk") {
          y = NS.note(content, y, "The copies in the folder are listed again once you allow it.", "bkTabAllowNote");
        }

        // the copies in the folder
        if (kind === "ok" || kind === "owed") {
          y = NS.divider(content, y);
          y = NS.sectionLabel(content, y, "Copies");
          var copies = d.copies || [];
          if (!copies.length) {
            y = NS.note(content, y, "There are no copies of this identity in " + folder + " yet.", "bkTabNoCopies");
          } else {
            // The list is as tall as VISIBLE rows and scrolls when there are more: the window cannot grow past the screen, and the notes below the list must stay in it.
            // The Download buttons are the list's own children, so they scroll with their rows (a native scroll bar takes room at the right).
            var scrolls = copies.length > VISIBLE, boxH = Math.min(copies.length, VISIBLE) * ROW_H;
            var box = new lively.morphic.Box(lively.rect(MARGIN, y, W, boxH));
            box.name = "bkTabCopies";
            box.applyStyle({ fill: Color.white, borderWidth: 1, borderColor: C.line, borderRadius: 6, clipMode: scrolls ? "auto" : "hidden" });
            content.addMorph(box);
            copies.forEach(function (c, i) {
              var ry = i * ROW_H;
              if (i) { var sep = new lively.morphic.Box(lively.rect(0, ry, W - 2, 1)); sep.applyStyle({ fill: Color.rgb(238, 238, 238), borderWidth: 0 }); sep.ignoreEvents(); box.addMorph(sep); }
              B.t(box, "description", 10, ry + 8, 20, 20, { icon: true, pt: 14, color: C.label });
              B.t(box, NS.when(c.at, c.dayOnly), 36, ry + 8, 220, 20, { pt: 12, color: C.value, name: "bkTabCopy" + i });
              B.t(box, NS.size(c.bytes), 250 - (scrolls ? 8 : 0), ry + 9, 70, 20, { pt: 10, color: C.label, align: "right", name: "bkTabSize" + i });
              NS.button(dlg, box, W - 112 - 6 - (scrolls ? 16 : 0), ry + 4, 106, "Download", busy ? "off" : "plain", "download", c.name, "bkTabDl" + i);
            });
            y += boxH + 8;
            if (copies.length > VISIBLE) y = NS.note(content, y - 2, copies.length + (d.more ? "+" : "") + " copies: scroll the list to see the older ones." + (d.more ? " Only the newest " + copies.length + " are listed." : ""), "bkTabScrollNote") - 2;
          }
          y = NS.note(content, y, "Newest first. keo never deletes a copy: to clear out old ones, delete the files in your own file manager.", "bkTabNever");
        }

        if (kind === "ok" || kind === "none") {
          y = NS.body(content, y, "Lost your passkey? A backup cannot help then: a copy can only be opened with the passkey that made it.", "bkTabLost");
        }
        return y;
      },

      // ── what a press does ──
      press: function press(dlg, p) {
        var st = NS.state(dlg), act = p && p.act, li = lively.identity.localIdentity, B = lively.identity.BackupStep;
        if (act === "reload") { st.error = null; return NS.load(dlg); }
        if (st.busy) return;
        var done = function (err, okText) {
          st.busy = false;
          if (err) st.note = { kind: NS.isInfo(err.message || err) ? "warn" : "bad", text: B.words(err) };
          else st.note = okText ? { kind: "good", text: okText } : null;
          NS.load(dlg);
          if (dlg.world() && dlg._tab === "backup") dlg._render();
        };
        var start = function () { st.busy = true; st.note = null; dlg._render(); };
        if (act === "now") { start(); li.backupNow(function (err, r) { done(err, r && "Saved a copy in " + B.shortName(r.folder, 40) + ": " + r.name); }); }
        else if (act === "pick") { start(); li.backupPick(function (err, r) { done(err, r && "keo will keep your backup copies in " + B.shortName(r.folder, 40) + "."); }); }
        else if (act === "allow") { start(); li.backupAllow(function (err, r) { done(err, r && r.folder ? "keo can use " + B.shortName(r.folder, 40) + " again." : null); }); }
        else if (act === "file") { start(); li.backupFile(function (err, r) { done(err, r && "Downloaded " + r.name + ". Keep it somewhere private."); }); }
        else if (act === "download" && typeof p.arg === "string") { start(); li.backupDownload(p.arg, function (err, r) { done(err, r && "Downloaded " + r.name + ". Keep it somewhere private."); }); }
      }
    };

    lively.identity.BackupTab = NS;
  });
