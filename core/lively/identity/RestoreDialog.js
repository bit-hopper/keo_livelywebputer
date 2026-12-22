/**
 * lively.identity.RestoreDialog
 *
 * Bringing an identity back from a backup, on a webputer that does not have it (opened by the sign-in window's "Restore from a backup ..." button).
 * A short walk of windows' worth of steps inside one window:
 *   where   : "Where is your backup?" a folder or a single file (the shell asks its question, then the browser shows its chooser);
 *   list    : the copies found, newest first, one list for each identity; files that look like keo backups but cannot be read are named with the reason;
 *   preview : "Restore <name>?" what the file is (made, copy from, changes), the eight check words, and the one thing asked of the passkey;
 *             when the shell already knows the restore would be refused (already here, another address ...) the sentence is shown instead and Restore is gone;
 *   done    : "Restored", and a Sign in button (a restore does NOT sign in).
 *
 * What the shell does and the world never holds: the files' texts stay in the shell's page under opaque ids (lively.identity.localIdentity.restorePick,
 * restorePreview, restoreRun, restoreForget); the world gets labels, times, counts, file names and sentences. The passkey is asked once, by the shell, inside restoreRun.
 *
 * Why a module of its own and not methods of the window's BuildSpec: a BuildSpec method is rebuilt from its source text and loses its closure, and these steps share
 * helpers. The window keeps only its state (`dlg._rs`) and the methods the buttons call. Drawn like BackupStep (its helpers are reused): the window's pink frame, the keo
 * primary button green with white words, state tones (amber, green, red) never pink.
 */

module("lively.identity.RestoreDialog")
  .requires(
    "lively.identity.LocalIdentity",
    "lively.identity.BackupStep",
    "lively.persistence.BuildSpec",
    "lively.morphic.Complete",
  )
  .toRun(function () {

    var C = {
      strong: Color.rgb(50, 50, 50), text: Color.rgb(70, 70, 70), muted: Color.rgb(119, 119, 119), faint: Color.rgb(138, 138, 138),
      line: Color.rgb(203, 203, 203), green: Color.rgb(47, 158, 91), goodBg: Color.rgb(237, 247, 241), goodLine: Color.rgb(159, 210, 179), goodText: Color.rgb(31, 107, 62),
      label: Color.rgb(140, 140, 148)
    };
    var PAD = 14, INNER = 366, LINE = 18, SMALL = 16;
    var GROUP_SHOWN = 5, ROWS_SHOWN = 12, REFUSED_SHOWN = 6;

    var NS = {

      state: function state(dlg) { return dlg._rs || (dlg._rs = { step: "where", busy: false, note: null, picked: null, selected: null, preview: null, done: null }); },

      two: function two(n) { return (n < 10 ? "0" : "") + n; },
      // An exact time for a person, in their own clock: "16 Dec 2026, 21:48". (A restore is about which copy, so "today" would not help.)
      stamp: function stamp(iso) {
        var d = new Date(iso);
        if (isNaN(d.getTime())) return "unknown";
        var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        return d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear() + ", " + NS.two(d.getHours()) + ":" + NS.two(d.getMinutes());
      },
      day: function day(iso) {
        var d = new Date(iso);
        if (isNaN(d.getTime())) return "unknown";
        var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        return d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
      },
      changes: function changes(n) { return typeof n === "number" ? n + (n === 1 ? " change" : " changes") : ""; },
      size: function size(bytes) { return typeof bytes !== "number" ? "" : bytes < 1024 ? bytes + " B" : Math.max(1, Math.round(bytes / 1024)) + " KB"; },
      // A sentence that only says "nothing was chosen" or "not confirmed" is information, not a fault: it is drawn amber and not red.
      isInfo: function isInfo(text) { return /not confirmed|declined a moment ago|Nothing was chosen/.test(String(text)); },

      // A button with a press that carries what it is for. kind: main (green, white words), plain (grey), off (faded, takes no press).
      btn: function btn(dlg, parent, str, name, x, y, w, kind, act, arg) {
        var b = new lively.morphic.Button(lively.rect(x, y, w, 26), str);
        b.name = name;
        parent.addMorph(b);
        var main = kind === "main", sel = kind === "sel", off = kind === "off";
        var line = main ? "rgb(47,158,91)" : sel ? "rgb(47,158,91)" : "rgb(214,214,214)";
        var fill = main ? "rgb(47,158,91)" : sel ? "rgb(237,247,241)" : off ? "rgb(240,240,240)" : "rgb(247,247,250)";
        var ink = main ? "#fff" : off ? "#b0b0b0" : "#46464f";
        var lineC = main || sel ? Color.rgb(47, 158, 91) : Color.rgb(214, 214, 214);
        var fillC = main ? Color.rgb(47, 158, 91) : sel ? Color.rgb(237, 247, 241) : off ? Color.rgb(240, 240, 240) : Color.rgb(247, 247, 250);
        b.applyStyle({ borderColor: lineC, borderWidth: 1, borderRadius: 5, fill: fillC, fontSize: 11 });
        b.setAppearanceStylingMode(false);
        b.setBorderStylingMode(false);
        if (b.label) b.label.setTextColor(main ? Color.white : off ? Color.rgb(176, 176, 176) : Color.rgb(70, 70, 79));
        // applyStyle alone does not reach the page for a button made in code (kernel notes): write the same values to the nodes a moment later
        (function () {
          var node = b.renderContext && b.renderContext().shapeNode;
          if (node) { node.style.borderColor = line; node.style.borderWidth = "1px"; node.style.borderRadius = "5px"; node.style.background = fill; }
          var ln = b.label && b.label.renderContext && b.label.renderContext().shapeNode;
          if (ln) { ln.style.color = ink; if (main) ln.style.fontWeight = "bold"; Array.prototype.forEach.call(ln.querySelectorAll("*"), function (c) { c.style.color = ink; if (main) c.style.fontWeight = "bold"; }); }
        }).delay(0);
        if (off) { b.setActive(false); return b; }
        b._rsAct = act; b._rsArg = arg;
        lively.bindings.connect(b, "fire", dlg, "_rsPress", { converter: function () { return { act: this.sourceObj._rsAct, arg: this.sourceObj._rsArg }; } });
        return b;
      },

      // The window's content pane, emptied, with its title set.
      begin: function begin(dlg, step, title) {
        var content = dlg.get("restoreContent");
        if (!content) return null;
        content.removeAllMorphs();
        NS.state(dlg).step = step;
        dlg.setTitle(title);
        return content;
      },
      // The state note: what is true now (busy, an error, information).
      noteOf: function noteOf(st) {
        if (st.busy) return { kind: "warn", text: st.busy === "run" ? "Waiting for your passkey …" : st.busy === "preview" ? "Reading the backup …" : "Waiting for you to choose …" };
        return st.note || null;
      },
      noteTone: function noteTone(content, y, note, name) {
        var B = lively.identity.BackupStep;
        return B.tone(content, y, note.text, note.kind, name) + 8;
      },
      // The small print every step has: a lost passkey cannot be helped by a file.
      lostNote: function lostNote(content, y) {
        return lively.identity.BackupStep.para(content, y, "If you have lost the passkey, a backup cannot help: the file can only be opened with the passkey that made it.", { pt: 8, lh: SMALL, color: C.muted, name: "rsLost" }) + 8;
      },

      // ── step 1 ──
      showWhere: function showWhere(dlg) {
        var B = lively.identity.BackupStep, st = NS.state(dlg), content = NS.begin(dlg, "where", "Restore from a backup");
        if (!content) return;
        var y = PAD, busy = !!st.busy;
        y = B.para(content, y, "Where is your backup?", { pt: 10, color: C.strong, name: "rsLead" }) + 6;
        NS.btn(dlg, content, "Choose the backup folder …", "rsFolder", PAD, y, INNER, busy ? "off" : "main", "pick", "folder"); y += 26 + 8;
        NS.btn(dlg, content, "Choose a single file …", "rsFile", PAD, y, INNER, busy ? "off" : "plain", "pick", "file"); y += 26 + 10;
        var note = NS.noteOf(st);
        if (note) y = NS.noteTone(content, y, note, "rsNote");
        y = B.para(content, y, "keo has to ask again where the folder is: its note of where it was lived in the browser's stored data, the same place your identity was.", { pt: 8, lh: SMALL, color: C.muted, name: "rsSmall1" }) + 2;
        y = B.para(content, y, "A restore asks for your passkey once (twice for an identity with quantum-safe keys).", { pt: 8, lh: SMALL, color: C.muted, name: "rsSmall2" }) + 2;
        y = NS.lostNote(content, y);
        y += 2;
        NS.btn(dlg, content, "Back", "rsBack", PAD, y, 80, busy ? "off" : "plain", "back");
        B.fit(dlg, content, y + 26 + PAD);
      },

      pick: function pick(dlg, source) {
        var st = NS.state(dlg);
        if (st.busy) return;
        st.busy = "pick"; st.note = null;
        NS.showWhere(dlg);
        lively.identity.localIdentity.restorePick(source, function (err, r) {
          st.busy = false;
          if (!dlg.world()) return;
          if (err) {
            st.note = { kind: NS.isInfo(err.message) ? "warn" : "bad", text: lively.identity.BackupStep.words(err) };
            return NS.showWhere(dlg);
          }
          st.note = null; st.picked = r || { groups: [], refused: [] };
          var first = null;
          (st.picked.groups || []).forEach(function (g) { if (!first && g.copies && g.copies.length) first = g.copies[0].id; });
          st.selected = first;
          // a single file goes straight to what it is; a folder shows what it holds
          if (st.picked.source === "file" && first) return NS.preview(dlg, first, "where");
          NS.showList(dlg);
        });
      },

      // ── step 2 ──
      showList: function showList(dlg) {
        var B = lively.identity.BackupStep, st = NS.state(dlg), content = NS.begin(dlg, "list", "Restore from a backup");
        if (!content) return;
        var p = st.picked || { groups: [], refused: [] }, groups = p.groups || [], refused = p.refused || [];
        var y = PAD, shown = 0, hidden = 0, any = false;
        y = B.para(content, y, "Found in " + B.shortName(p.folder || p.file || "the folder", 40) + ":", { pt: 10, color: C.strong, name: "rsFound" }) + 4;
        groups.forEach(function (g, gi) {
          if (!g.copies || !g.copies.length) return;
          any = true;
          y = B.para(content, y, B.shortName(g.label, 40), { pt: 10, bold: true, color: C.text, name: "rsGroup" + gi }) + 2;
          g.copies.forEach(function (c, ci) {
            if (ci >= GROUP_SHOWN || shown >= ROWS_SHOWN) { hidden++; return; }
            shown++;
            var text = (c.id === st.selected ? "●  " : "○  ") + NS.stamp(c.madeAt) + "   ·   " + NS.changes(c.events) + "   ·   " + NS.size(c.bytes);
            NS.btn(dlg, content, text, "rsCopy" + gi + "_" + ci, PAD, y, INNER, c.id === st.selected ? "sel" : "plain", "select", c.id); y += 26 + 4;
          });
          y += 4;
        });
        if (!any) y = B.tone(content, y, "No keo backup could be read in " + B.shortName(p.folder || "that folder", 40) + ".", "warn", "rsNone") + 8;
        if (hidden) y = B.para(content, y, hidden + " older " + (hidden === 1 ? "copy is" : "copies are") + " not listed here. To use one of them, choose it with “Choose a single file”.", { pt: 8, lh: SMALL, color: C.muted, name: "rsHidden" }) + 4;
        if (any) y = B.para(content, y, "Choose the newest copy unless you have a reason not to: it knows about every device linked so far.", { pt: 8, lh: SMALL, color: C.muted, name: "rsHint" }) + 4;
        if (refused.length) {
          y = B.para(content, y, "Not usable:", { pt: 9, bold: true, color: C.text, name: "rsRefusedHead" }) + 0;
          refused.slice(0, REFUSED_SHOWN).forEach(function (r, i) {
            y = B.para(content, y, B.shortName(r.name, 60) + ": " + r.error, { pt: 8, lh: SMALL, color: Color.rgb(140, 42, 31), name: "rsRefused" + i }) + 0;
          });
          if (refused.length > REFUSED_SHOWN) y = B.para(content, y, "… and " + (refused.length - REFUSED_SHOWN) + " more.", { pt: 8, lh: SMALL, color: C.muted, name: "rsRefusedMore" });
          y += 6;
        }
        var note = NS.noteOf(st);
        if (note) y = NS.noteTone(content, y, note, "rsNote");
        y += 4;
        NS.btn(dlg, content, "Back", "rsBack", PAD, y, 80, st.busy ? "off" : "plain", "back");
        NS.btn(dlg, content, "Next", "rsNext", PAD + INNER - 96, y, 96, any && st.selected && !st.busy ? "main" : "off", "next");
        B.fit(dlg, content, y + 26 + PAD);
      },

      select: function select(dlg, id) {
        var st = NS.state(dlg);
        if (st.busy) return;
        st.selected = id; st.note = null;
        NS.showList(dlg);
      },

      // ── step 3 ──
      preview: function preview(dlg, id, from) {
        var st = NS.state(dlg);
        if (st.busy) return;
        st.busy = "preview"; st.note = null; st.from = from || "list";
        if (st.step === "list") NS.showList(dlg); else NS.showWhere(dlg);
        lively.identity.localIdentity.restorePreview(id, function (err, p) {
          st.busy = false;
          if (!dlg.world()) return;
          if (err) {
            st.note = { kind: "bad", text: lively.identity.BackupStep.words(err) };
            return st.from === "where" ? NS.showWhere(dlg) : NS.showList(dlg);
          }
          st.id = id; st.preview = p; st.note = null;
          NS.showPreview(dlg);
        });
      },

      row: function row(content, y, label, value, name) {
        var B = lively.identity.BackupStep;
        B.t(content, label, PAD, y + 2, 110, 18, { pt: 9.5, color: C.label });
        B.t(content, value, PAD + 118, y + 1, INNER - 118, 20, { pt: 10.5, color: C.strong, name: name });
        return y + 24;
      },

      showPreview: function showPreview(dlg) {
        var B = lively.identity.BackupStep, st = NS.state(dlg), p = st.preview || {};
        var content = NS.begin(dlg, "preview", "Restore " + B.shortName(p.label || "this identity", 30) + "?");
        if (!content) return;
        var y = PAD;
        y = NS.row(content, y, "Name", B.shortName(p.label || "", 40), "rsName");
        if (p.createdAt) y = NS.row(content, y, "Made", NS.day(p.createdAt), "rsMade");
        y = NS.row(content, y, "Copy from", NS.stamp(p.madeAt), "rsCopyFrom");
        y = NS.row(content, y, "Changes", (typeof p.events === "number" ? p.events + " recorded" : ""), "rsChanges");
        y += 4;
        var blocked = !!p.problem;
        if (blocked) {
          y = B.tone(content, y, p.problem, "bad", "rsProblem") + 10;
        } else {
          if (p.words && p.words.length === 8) {
            y = B.para(content, y, "Check these eight words against another copy of this identity, if you have one:", { pt: 9, color: C.text, name: "rsWordsLead" }) + 2;
            y = B.para(content, y, p.words.join("  ·  "), { pt: 10, bold: true, color: C.strong, name: "rsWords" }) + 6;
          }
          y = B.para(content, y, "Your passkey will be asked once (twice for an identity with quantum-safe keys). keo makes a new key for this webputer and records it in the identity's history. Your old keys stay listed there.", { pt: 8, lh: SMALL, color: C.muted, name: "rsPasskey" }) + 4;
        }
        var note = NS.noteOf(st);
        if (note) y = NS.noteTone(content, y, note, "rsNote");
        y += 4;
        var busy = !!st.busy;
        NS.btn(dlg, content, "Back", "rsBack", PAD, y, 80, busy ? "off" : "plain", "back");
        if (blocked) {
          if (/Link this webputer/.test(p.problem)) NS.btn(dlg, content, "Link this webputer …", "rsLink", PAD + INNER - 170, y, 170, "plain", "link");
        } else {
          NS.btn(dlg, content, st.failed ? "Try again" : "Restore", "rsRestore", PAD + INNER - 96, y, 96, busy ? "off" : "main", "restore");
        }
        B.fit(dlg, content, y + 26 + PAD);
      },

      restore: function restore(dlg) {
        var st = NS.state(dlg);
        if (st.busy || !st.id) return;
        st.busy = "run"; st.note = null; st.failed = false;
        NS.showPreview(dlg);
        lively.identity.localIdentity.restoreRun(st.id, function (err, r) {
          st.busy = false;
          if (!dlg.world()) return;
          if (err) {
            st.failed = !NS.isInfo(err.message);          // a "No" to the shell's question is not a failure: the button stays "Restore"
            st.note = { kind: NS.isInfo(err.message) ? "warn" : "bad", text: lively.identity.BackupStep.words(err) };
            return NS.showPreview(dlg);
          }
          st.done = r || {}; st.note = null;
          NS.showDone(dlg);
        });
      },

      // ── step 4 ──
      // A restore does not sign in, and it does not write a copy: when the folder it was read from is now the backup folder, the usual notice that a copy is owed
      // appears after the person signs in (the new key is part of the identity's history and no copy holds it yet).
      showDone: function showDone(dlg) {
        var B = lively.identity.BackupStep, st = NS.state(dlg), r = st.done || {}, content = NS.begin(dlg, "done", "Restored");
        if (!content) return;
        var y = PAD;
        y = B.para(content, y, B.shortName(r.label || "Your identity", 40) + " is back on this webputer. Sign in with your passkey to use it.", { pt: 10, color: C.strong, name: "rsDoneLead" }) + 6;
        if (r.adopted) y = B.tone(content, y, "keo will keep your backups in " + B.shortName(r.adopted, 40) + " from now on. After you sign in it will remind you to save a new copy there, because this webputer's new key is now part of the identity.", "good", "rsDoneFolder") + 8;
        else y = B.para(content, y, "To keep your backups in a folder, choose one in Settings, under Backup, after you sign in.", { pt: 8, lh: SMALL, color: C.muted, name: "rsDoneNoFolder" }) + 8;
        y += 4;
        NS.btn(dlg, content, "Sign in", "rsSignIn", PAD + INNER - 96, y, 96, "main", "signin");
        B.fit(dlg, content, y + 26 + PAD);
      },

      // ── the buttons ──
      press: function press(dlg, p) {
        var st = NS.state(dlg), act = p && p.act;
        if (act === "pick") return NS.pick(dlg, p.arg);
        if (act === "select") return NS.select(dlg, p.arg);
        if (act === "next") return st.selected ? NS.preview(dlg, st.selected, "list") : null;
        if (act === "restore") return NS.restore(dlg);
        if (act === "back") {
          if (st.busy) return;
          st.note = null; st.failed = false;
          if (st.step === "preview") { if (st.from === "where" || !st.picked || st.picked.source === "file") { lively.identity.localIdentity.restoreForget(); st.picked = null; return NS.showWhere(dlg); } return NS.showList(dlg); }
          if (st.step === "list") { lively.identity.localIdentity.restoreForget(); st.picked = null; st.selected = null; return NS.showWhere(dlg); }
          return dlg._rsLeave();         // the first step: back to the sign-in window
        }
        if (act === "link") {
          lively.identity.localIdentity.enrollOpen("new", function (err) {
            if (err) { st.note = { kind: "bad", text: lively.identity.BackupStep.words(err) }; NS.showPreview(dlg); }
          });
          return;
        }
        if (act === "signin") return dlg._rsLeave();
      }
    };

    lively.identity.RestoreDialog = NS;

    lively.BuildSpec("lively.identity.RestoreDialog", {
      _BorderRadius: 7,
      _Extent: lively.pt(400, 286),
      _Fill: Color.rgb(255, 16, 144),
      _ZIndex: 1000,      // above every other morph, as in LoginDialog
      className: "lively.morphic.Window",
      contentOffset: lively.pt(3, 22),
      draggingEnabled: true,
      droppingEnabled: false,
      layout: { adjustForNewBounds: true },
      name: "IdentityRestoreDialog",
      titleBar: "Restore from a backup",
      submorphs: [
        {
          _Extent: lively.pt(394, 258),
          _Fill: Color.rgb(250, 250, 250),
          _Position: lively.pt(3, 22),
          className: "lively.morphic.Box",
          layout: { adjustForNewBounds: true, resizeHeight: true, resizeWidth: true },
          name: "restoreContent",
          submorphs: [],
        },
      ],

      onFromBuildSpecCreated: function onFromBuildSpecCreated() {
        // see LoginDialog: without $super() the window has no title bar
        $super();
        this._ensureAccentChromeCss();
        this.addStyleClassName("identity-accent-chrome");
        lively.identity.RestoreDialog.showWhere(this);
      },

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

      // Closing the window lets the shell forget the files it read. remove() also runs when the window is only brought forward (taken out and put back at once), which must
      // end nothing: the teardown waits one tick and is skipped if the window is back in the world (the same way PhoneDialog does it).
      remove: function remove() {
        var self = this;
        $super();
        setTimeout(function () {
          if (self.world() || self._rsGone) return;
          self._rsGone = true;
          lively.identity.localIdentity.restoreForget();
        }, 0);
      },

      _rsPress: function _rsPress(p) { lively.identity.RestoreDialog.press(this, p); },

      // Back at the first step, or Sign in after a restore: this window goes and the sign-in window comes.
      _rsLeave: function _rsLeave() {
        this.remove();
        lively.require("lively.identity.LoginDialog").toRun(function () {
          lively.BuildSpec("lively.identity.LoginDialog").createMorph().openInWorldCenter();
        });
      },
    });
  });
