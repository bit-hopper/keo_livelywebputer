/**
 * lively.identity.BackupStep
 *
 * The steps of making an identity that are about its BACKUP, drawn inside the create-identity window (RegisterDialog, local mode, the keo app):
 *   1. "Back up your identity": choose a folder on this computer where keo keeps a backup (required, but "Skip ..." is there);
 *   2. "Skip the backup?": a warning, and the other way (a downloaded file);
 *   then the window's own form (webName, Create), and after it
 *   3. "Created ...": what was made, and whether the first copy of the backup was saved.
 *
 * Why a module of its own and not methods of the window's BuildSpec: a BuildSpec method is rebuilt from its source text and loses its closure, and these steps
 * share helpers. Everything here is an ordinary function reached by its global path. The window keeps only the state (`dlg._bk`) and the one-line methods that
 * the buttons call.
 *
 * What is asked of the shell, all through lively.identity.localIdentity: backupState (the chosen folder's NAME, or the name of one that needs the person's OK
 * again), backupPick (the shell puts its own question to the person and then asks the browser for its folder chooser; the answer is a name), and the create
 * call's `backup` option ('folder', 'download' or nothing). The world never holds a folder handle or a path.
 *
 * Drawn like PhoneDialog (the same helpers, copied: a function there is not reachable from here): flat text boxes with their heights worked out from measured
 * line counts, the window's pink frame, the keo primary button green with white words. State colours (amber for a warning, green for done, red for a refusal)
 * are never pink.
 */

module("lively.identity.BackupStep")
  .requires("lively.identity.LocalIdentity")
  .toRun(function () {

    var C = {
      text: Color.rgb(70, 70, 70), strong: Color.rgb(50, 50, 50), muted: Color.rgb(119, 119, 119), faint: Color.rgb(138, 138, 138),
      line: Color.rgb(203, 203, 203), btnLine: Color.rgb(214, 214, 214), green: Color.rgb(47, 158, 91), white: Color.white,
      warnBg: Color.rgb(255, 247, 230), warnLine: Color.rgb(240, 217, 168), warnText: Color.rgb(94, 63, 8),
      goodBg: Color.rgb(237, 247, 241), goodLine: Color.rgb(159, 210, 179), goodText: Color.rgb(31, 107, 62),
      badBg: Color.rgb(253, 238, 236), badLine: Color.rgb(227, 166, 160), badText: Color.rgb(140, 42, 31),
      red: Color.rgb(155, 44, 32)
    };
    var FONT = "Arial, sans-serif", MONO = "Menlo, Consolas, monospace", ICONS = "'Material Symbols Rounded'";
    var CONTENT_W = 394, PAD = 14, INNER = 366, LINE = 18, SMALL_LINE = 16;

    var NS = {

      // ── measuring ──
      // The width a string takes in the window's own font, measured on a canvas (nothing has to be laid out first).
      textW: function textW(str, px, bold, mono) {
        var cv = NS._cv || (NS._cv = document.createElement("canvas")), g = cv.getContext("2d");
        g.font = (bold ? "bold " : "") + px + "px " + (mono ? MONO : FONT);
        return g.measureText(String(str)).width;
      },
      // How many lines a paragraph takes at a width (greedy, on spaces, as the browser breaks it); a name that has no space in it (a file name) breaks anywhere.
      lineCount: function lineCount(str, px, maxW, bold, mono) {
        var n = 1, line = "";
        String(str).split(" ").forEach(function (wd) {
          var tried = line ? line + " " + wd : wd;
          if (line && NS.textW(tried, px, bold, mono) > maxW) { n++; line = wd; } else line = tried;
          while (NS.textW(line, px, bold, mono) > maxW && line.length > 1) {          // one long word: it is cut where the line ends
            var cut = line.length; while (cut > 1 && NS.textW(line.slice(0, cut), px, bold, mono) > maxW) cut--;
            line = line.slice(cut); n++;
          }
        });
        return n;
      },
      // The folder's name for the window: one line, cut with an ellipsis (a name is the browser's, up to 255 characters).
      shortName: function shortName(s, max) { s = String(s == null ? "" : s); return s.length > max ? s.slice(0, max - 1) + "…" : s; },
      // The sentence from an error, for a line in the window.
      words: function words(err) { return String((err && err.message) || err || "Something went wrong.").replace(/\s+/g, " ").slice(0, 300); },

      // ── the small pieces ──
      // A text. o: pt, bold, italic, color, mono, icon, fill, radius, line (a border colour), align, top, left (room before the text), name, ignore.
      t: function t(parent, str, x, y, w, h, o) {
        o = o || {};
        var m = new lively.morphic.Text(lively.rect(x, y, w, h), str);
        m.applyStyle({
          allowInput: false,
          fontFamily: o.icon ? ICONS : o.mono ? MONO : FONT,
          fontSize: o.pt || 9,
          fontWeight: o.bold ? "bold" : "normal",
          fontStyle: o.italic ? "italic" : "normal",
          textColor: o.color || C.text,
          padding: lively.rect(o.left || 0, o.top || 0, 0, 0),
          fill: o.fill || null,
          borderWidth: o.line ? 1 : 0,
          borderColor: o.line || null,
          borderRadius: o.radius || 0,
          align: o.align || "left",
          fixedWidth: true,
          fixedHeight: true,
          clipMode: "hidden"
        });
        if (o.name) m.name = o.name;
        if (o.ignore !== false) m.ignoreEvents();
        parent.addMorph(m);
        return m;
      },
      // A paragraph: its height from its measured line count. Returns the y where the next thing starts.
      para: function para(parent, y, str, o) {
        o = o || {};
        var px = (o.pt || 9) * 4 / 3, w = o.w || INNER, lh = o.lh || LINE, n = NS.lineCount(str, px, w - (o.left || 0), o.bold, o.mono), h = n * lh + 4;
        NS.t(parent, str, o.x == null ? PAD : o.x, y, w, h, o);
        return y + h;
      },
      // A soft box with words inside it, in one of the state tones: warn (amber), good (green), bad (red).
      tone: function tone(parent, y, str, kind, name, mono) {
        var P = { warn: [C.warnBg, C.warnLine, C.warnText], good: [C.goodBg, C.goodLine, C.goodText], bad: [C.badBg, C.badLine, C.badText] }[kind];
        var w = INNER - 20, n = NS.lineCount(str, 12, w, false, mono), h = n * LINE + 12;
        var box = new lively.morphic.Box(lively.rect(PAD, y, INNER, h));
        box.applyStyle({ fill: P[0], borderWidth: 1, borderColor: P[1], borderRadius: 8 });
        box.ignoreEvents();
        if (name) box.name = name;
        parent.addMorph(box);
        NS.t(box, str, 10, 6, w, n * LINE + 4, { pt: 9, color: P[2], mono: mono, name: name ? name + "Text" : null });
        return y + h;
      },
      // A button. kind: main (green, white words), plain (grey), off (grey, words faded, takes no press), danger (grey, red words). `target` gets `method` on a press.
      btn: function btn(parent, str, name, x, y, w, kind, target, method) {
        var b = new lively.morphic.Button(lively.rect(x, y, w, 26), str);
        b.name = name;
        parent.addMorph(b);
        var main = kind === "main", line = main ? "rgb(47,158,91)" : "rgb(214,214,214)", fill = main ? "rgb(47,158,91)" : (kind === "off" ? "rgb(240,240,240)" : null);
        var ink = main ? "#fff" : kind === "off" ? "#b0b0b0" : kind === "danger" ? "#9b2c20" : null;
        b.applyStyle({ borderColor: line, borderWidth: 1, borderRadius: 5, fill: fill });
        if (b.label && ink) { b.label.setTextColor(main ? Color.white : kind === "off" ? Color.rgb(176, 176, 176) : Color.rgb(155, 44, 32)); if (main) b.label.applyStyle({ fontWeight: "bold" }); }
        // applyStyle alone does not reach the page for a button made in code (kernel notes): write the same values to the nodes a moment later
        (function () {
          var node = b.renderContext && b.renderContext().shapeNode;
          if (node) { node.style.borderColor = line; node.style.borderWidth = "1px"; node.style.borderRadius = "5px"; node.style.background = fill || ""; }
          var ln = ink && b.label && b.label.renderContext && b.label.renderContext().shapeNode;
          if (ln) { ln.style.color = ink; if (main) ln.style.fontWeight = "bold"; Array.prototype.forEach.call(ln.querySelectorAll("*"), function (c) { c.style.color = ink; if (main) c.style.fontWeight = "bold"; }); }
        }).delay(0);
        if (kind === "off") b.setActive(false);
        else lively.bindings.connect(b, "fire", target, method);
        return b;
      },
      // The window grows or shrinks to the content it was just given, and stays where all of it can be seen.
      fit: function fit(dlg, content, contentH) {
        dlg.setExtent(lively.pt(CONTENT_W + 6, contentH + 28));
        content.setExtent(lively.pt(CONTENT_W, contentH));
        var top = Math.max(40, Math.round((window.innerHeight - (contentH + 28)) / 2)), pos = dlg.getPosition();
        if (dlg._bkPlaced && (Math.abs(pos.y - dlg._bkPlaced.y) > 3 || Math.abs(pos.x - dlg._bkPlaced.x) > 3)) return;   // a window the person moved stays where they put it
        dlg.setPosition(lively.pt(pos.x, top + (window.pageYOffset || 0)));
        dlg._bkPlaced = dlg.getPosition();
      },

      // ── the state the window keeps (dlg._bk) ──
      // { folder: name | null, lost: name | null, busy: bool, note: { kind, text } | null, loaded: bool }. `mode` (dlg._backupMode) is what the create call is given.
      state: function state(dlg) { return dlg._bk || (dlg._bk = { folder: null, lost: null, busy: false, note: null, loaded: false }); },

      // Step 1. Asks the shell what folder is already chosen (once) and draws.
      start: function start(dlg) {
        var st = NS.state(dlg);
        dlg._backupMode = null;
        NS.showFolder(dlg);
        if (st.loaded || st.loading) return;
        st.loading = true;
        lively.identity.localIdentity.backupState(function (err, r) {
          st.loading = false; st.loaded = true;
          if (!err && r) { st.folder = r.folder || null; st.lost = r.lost || null; }
          if (dlg._bkStep === "folder" && dlg.world()) NS.showFolder(dlg);
        });
      },

      showFolder: function showFolder(dlg) {
        var content = dlg.get("registerContent"), st = NS.state(dlg);
        if (!content) return;
        content.removeAllMorphs();
        dlg._bkStep = "folder";
        dlg.setTitle("Back up your identity");
        var y = PAD;
        y = NS.para(content, y, "First, choose a folder on this computer where keo keeps a backup of your identity.", { pt: 10, color: C.strong, name: "bkLead" }) + 2;
        y = NS.para(content, y, "If this browser ever loses its stored data, you can bring your identity back from that folder.", { name: "bkBody" }) + 4;
        // the folder row: what is chosen (a name only) and the button that chooses
        var chosen = !!st.folder;
        NS.t(content, "", PAD, y, 262, 28, { line: C.line, fill: C.white, radius: 4, name: "bkField" });
        NS.t(content, chosen ? "check_circle" : "folder_open", PAD + 7, y + 4, 22, 22, { icon: true, pt: 14, color: chosen ? C.green : C.faint, name: "bkFieldIcon" });
        NS.t(content, chosen ? NS.shortName(st.folder, 30) : (st.lost ? NS.shortName(st.lost, 24) + " (needs your OK)" : "No folder chosen"),
          PAD + 34, y + 5, 222, 20, { pt: 9.5, color: chosen ? C.strong : C.faint, italic: !chosen, name: "bkFieldText" });
        NS.btn(content, chosen || st.lost ? "Change …" : "Choose folder …", "bkChoose", PAD + 270, y + 1, 96, chosen || st.lost ? "plain" : "main", dlg, "_bkPick");
        y += 28 + 8;
        // what is true now: busy, an error, a folder that needs the OK again, or a folder that is ready
        var note = st.busy ? { kind: "warn", text: "Waiting for you to choose a folder …" }
          : st.note ? st.note
          : st.lost && !chosen ? { kind: "warn", text: NS.shortName(st.lost, 40) + " needs your OK again. Choose it again to continue." }
          : chosen ? { kind: "good", text: "keo will save the first copy there as soon as your identity is made." } : null;
        if (note) y = NS.tone(content, y, note.text, note.kind, "bkNote") + 8;
        y = NS.para(content, y, "keo keeps each copy it saves and never deletes one. The folder is yours: move it or copy it anywhere.", { pt: 8, lh: SMALL_LINE, color: C.muted, name: "bkSmall1" }) + 2;
        y = NS.para(content, y, "Choose a private place. The file is no use without your passkey, but anyone who can read the folder can see your identity's name and the devices linked to it. A folder that syncs to the cloud or is shared counts as readable by others.", { pt: 8, lh: SMALL_LINE, color: C.muted, name: "bkSmall2" }) + 2;
        y = NS.para(content, y, "Lost your passkey? A backup cannot help then: the file can only be opened with the passkey that made it.", { pt: 8, lh: SMALL_LINE, color: C.muted, name: "bkSmall3" }) + 10;
        NS.btn(content, "Skip …", "bkSkip", PAD, y, 80, "plain", dlg, "_bkSkip");
        NS.btn(content, "Continue", "bkContinue", PAD + INNER - 96, y, 96, chosen && !st.busy ? "main" : "off", dlg, "_bkContinue");
        NS.fit(dlg, content, y + 26 + PAD);
      },

      // A press on Choose / Change: the shell puts its question and the browser shows its chooser; what comes back is a name.
      pick: function pick(dlg) {
        var st = NS.state(dlg);
        if (st.busy) return;
        st.busy = true; st.note = null;
        NS.showFolder(dlg);
        lively.identity.localIdentity.backupPick(function (err, r) {
          st.busy = false;
          if (err) st.note = { kind: "bad", text: NS.words(err) };
          else { st.folder = (r && r.folder) || null; st.lost = null; st.note = null; }
          if (dlg._bkStep === "folder" && dlg.world()) NS.showFolder(dlg);
        });
      },

      // Step 2.
      showSkip: function showSkip(dlg) {
        var content = dlg.get("registerContent");
        if (!content) return;
        content.removeAllMorphs();
        dlg._bkStep = "skip";
        dlg.setTitle("Skip the backup?");
        var y = PAD;
        y = NS.tone(content, y, "Without a backup, this identity can be lost for good. If this browser clears its stored data (a reset, a clean-up, a disk problem), keo cannot bring the identity back, and neither can anyone else.", "warn", "bkWarn") + 12;
        NS.btn(content, "Choose a folder", "bkWarnChoose", PAD, y, INNER, "main", dlg, "_bkBackToFolder"); y += 26 + 8;
        NS.btn(content, "Download a backup file instead", "bkDownload", PAD, y, INNER, "plain", dlg, "_bkDownload"); y += 26 + 8;
        y = NS.para(content, y, "A downloaded file goes to your browser's download folder. keo cannot see afterwards whether it is still there.", { pt: 8, lh: SMALL_LINE, color: C.muted, name: "bkDlNote" }) + 12;
        NS.btn(content, "Back", "bkSkipBack", PAD, y, 80, "plain", dlg, "_bkBackToFolder");
        NS.btn(content, "Skip without a backup", "bkSkipAnyway", PAD + INNER - 170, y, 170, "danger", dlg, "_bkSkipAnyway");
        NS.fit(dlg, content, y + 26 + PAD);
      },

      // Step 3 is the window's own form; the window draws it and this makes it the right size again.
      showCreate: function showCreate(dlg) {
        var content = dlg.get("registerContent");
        if (!content) return;
        content.removeAllMorphs();
        dlg._bkStep = "create";
        dlg.buildLocalForm(content);
        NS.fit(dlg, content, 258);
      },

      // After the identity was made. `id` is what the shell answered: the label, the DID, `backup` ({ mode, saved, folder, name, error }) and `session`.
      // `enter` is true when the shell started a session for the new identity (then Continue opens its page); otherwise Continue only closes the window.
      showDone: function showDone(dlg, id, enter, problem) {
        var content = dlg.get("registerContent");
        if (!content) return;
        content.removeAllMorphs();
        dlg._bkStep = "done";
        dlg._bkId = id;
        dlg.setTitle("Identity created");
        var b = (id && id.backup) || { mode: "skip", saved: false };
        var did = id && id.did ? lively.identity.localIdentity.shortDid(id.did) : "";
        var y = PAD;
        y = NS.para(content, y, "Created " + NS.shortName((id && id.label) || "your identity", 60) + " (" + did + ") on this device.", { pt: 10, color: C.strong, name: "bkDoneLead" }) + 4;
        if (id && id.notRecoverable) y = NS.para(content, y, "Not recoverable yet: add a second passkey later.", { color: C.muted, name: "bkDoneNote" }) + 4;
        y += 6;
        if (b.mode === "folder" && b.saved) y = NS.tone(content, y, "Backup saved in " + NS.shortName(b.folder, 40) + ": " + b.name, "good", "bkResult", false);
        else if (b.mode === "download" && b.saved) y = NS.tone(content, y, "Backup downloaded: " + b.name + ". Keep it somewhere safe.", "good", "bkResult", false);
        else if (b.mode === "skip") y = NS.tone(content, y, "No backup was made. If this browser clears its stored data, this identity is lost for good.", "warn", "bkResult");
        else y = NS.tone(content, y, "No backup was saved. " + (b.error || "") , "bad", "bkResult");
        if (problem) y = NS.tone(content, y + 8, problem, "bad", "bkProblem");
        // An identity with quantum-safe keys ends creation with a third passkey prompt that signs the session. When it was turned down or failed, the identity is
        // made and the session works here, but another device refuses it until the person signs in again. The shell says so with `certSigned: false` (it is absent for
        // an identity with no keys, and true when the prompt was answered). The words do not guess why: the shell's reason is the browser's own text.
        if (id && id.certSigned === false) y = NS.tone(content, y + 8, "The last passkey step, which signs this session, did not finish. Your identity is made and you are signed in here, but other webputers and signed cards will not accept this session. Sign out and sign in again before you use your identity with others.", "warn", "bkSession");
        y += 14;
        NS.btn(content, "Continue", "bkDoneContinue", PAD + INNER - 96, y, 96, "main", dlg, "_bkFinish");
        dlg._bkEnter = !!enter;
        NS.fit(dlg, content, y + 26 + PAD);
      }
    };

    lively.identity.BackupStep = NS;
  });
