/**
 * lively.identity.PqKeysSection
 *
 * The "Quantum-safe keys" section at the bottom of the Security tab of the Settings window (SettingsDialog, a local identity in the keo app): whether the identity has the keys,
 * which version, and the one button that acts (Add quantum-safe keys ..., or Replace the keys ... when there are some). The section is not drawn at all while the build has the
 * switch off (the shell says so in `show`), so nobody sees a button that cannot work.
 *
 * What is asked of the shell, all through lively.identity.localIdentity: pqState (what the section draws; asks nothing), pqPublish and pqRotate (each puts the shell's own question
 * to the person, then asks the passkey 3 or 4 times). The world gets words, key versions and yes or no, never a DID, a key, an event or a certificate.
 *
 * Why a module of its own: a BuildSpec method is rebuilt from its source text and loses its closure, and this section shares helpers with the Backup tab. It draws with BackupTab's
 * pieces (section label, notes, tone boxes, rows, the 24 px button) so the two look alike; the dialog keeps only the state (`dlg._pqs`) and a one-line method the button calls
 * (`_pqPress`).
 *
 * Words: "quantum-safe keys" is what the person reads; "signing keys" are the keys that sign what the identity does, the "mail key" is the one private groups are sealed to.
 * State colours are never pink: amber for a warning, green for well, red for a refusal.
 */

module("lively.identity.PqKeysSection")
  .requires("lively.identity.LocalIdentity", "lively.identity.BackupStep", "lively.identity.BackupTab")
  .toRun(function () {

    var MARGIN = 18;

    var NS = {

      times: function times(n) { return { 3: "three times", 4: "four times" }[n] || n + " times"; },

      state: function state(dlg) { return dlg._pqs || (dlg._pqs = { data: null, error: null, busy: false, note: null, loading: false }); },

      // ── loading ──
      // Asks the shell what the section should show, then draws again if the Security tab is still the one in front.
      load: function load(dlg) {
        var st = NS.state(dlg);
        if (st.loading) return;
        st.loading = true;
        lively.identity.localIdentity.pqState(function (err, r) {
          st.loading = false;
          if (err) { st.error = lively.identity.BackupStep.words(err); st.data = null; }
          else { st.error = null; st.data = r || null; }
          if (dlg.world() && dlg._tab === "security") dlg._render();
        });
      },

      // ── drawing ──
      // Draws the section into `content` from y; returns the y below it. Draws nothing until the shell has answered, and nothing when it says the switch is off.
      render: function render(dlg, content, y) {
        var st = NS.state(dlg), d = st.data, B = lively.identity.BackupStep, T = lively.identity.BackupTab;
        if (!d) {
          if (!st.error) return y;
          y = T.divider(content, y);
          y = T.sectionLabel(content, y, "Quantum-safe keys");
          y = T.tone(content, y, "Could not read the state of your keys. " + st.error, "bad", "pqTone");
          T.button(dlg, content, MARGIN, y, 110, "Try again", "plain", "reload", null, "pqRetry", "_pqPress");
          return y + 36;
        }
        if (!d.show) return y;
        var busy = st.busy, versionOf = function (n) { return n ? "Version " + n : "None yet"; };

        y = T.divider(content, y);
        y = T.sectionLabel(content, y, "Quantum-safe keys");

        // what is true now
        if (d.severalPasskeys) y = T.tone(content, y, "This identity needs more than one passkey to approve a change, and keo cannot add quantum-safe keys to one yet.", "warn", "pqTone");
        else if (d.hasKeys && !d.thisDeviceCanSign) y = T.tone(content, y, "Your identity has quantum-safe keys, but this device cannot sign with them.", "warn", "pqTone");
        else if (d.hasKeys) y = T.tone(content, y, "Your identity has quantum-safe keys.", "good", "pqTone");
        else y = T.tone(content, y, "Your identity has no quantum-safe keys. Today's signatures and keys could be broken by a future quantum computer.", "warn", "pqTone");

        // the facts
        y = T.infoRow(dlg, content, y, "Signing keys", versionOf(d.hasKeys ? d.version : 0), { name: "pqSigning", faint: !d.hasKeys });
        y = T.infoRow(dlg, content, y, "Mail key", versionOf(d.mailVersion), { name: "pqMail", faint: !d.mailVersion });

        // the button
        y += 2;
        var publishes = d.act === "publish" || d.act === "publishBoth";
        if (publishes) T.button(dlg, content, MARGIN, y, 190, "Add quantum-safe keys …", busy ? "off" : "main", "publish", null, "pqPublish", "_pqPress");
        else if (d.act === "rotate") T.button(dlg, content, MARGIN, y, 150, "Replace the keys …", busy ? "off" : "plain", "rotate", null, "pqRotate", "_pqPress");
        if (publishes || d.act === "rotate") y += 34;

        // what the last press said, or that the passkey is being asked, or what a press would do
        if (st.note) y = T.tone(content, y, st.note.text, st.note.kind, "pqNote");
        else if (busy) y = T.note(content, y, "Waiting for you … Approve each passkey prompt. Do not close this window.", "pqBusy");

        if (publishes) {
          y = T.note(content, y, "Adds one entry to your identity's history" + (d.act === "publishBoth" ? " and publishes a signing key and a mail key" : " and publishes a signing key") + ". You are asked for your passkey " + NS.times(d.prompts) +
            ". Older versions of keo do not know these keys and will refuse your identity afterwards. Nothing takes this back.", "pqHowPublish");
        } else if (d.act === "rotate") {
          y = T.note(content, y, "Replace them if you think version " + d.version + " has been copied. You are asked for your passkey " + NS.times(d.prompts) + ". Your other devices keep signing with version " +
            d.version + " until you sign in on each of them, and others will refuse what they sign until then. Nothing takes this back.", "pqHowRotate");
        } else if (d.allUsed) {
          y = T.note(content, y, "There is no newer version to replace them with.", "pqAllUsed");
        }
        return y;
      },

      // ── what a press does ──
      press: function press(dlg, p) {
        var st = NS.state(dlg), act = p && p.act, li = lively.identity.localIdentity, B = lively.identity.BackupStep, T = lively.identity.BackupTab;
        if (act === "reload") { st.error = null; return NS.load(dlg); }
        if (st.busy) return;
        var done = function (err, r, what) {
          st.busy = false;
          if (err) st.note = { kind: T.isInfo(err.message || err) ? "warn" : "bad", text: B.words(err) };
          else if (r && r.signInAgain) {
            st.note = { kind: "warn", text: "The keys " + what.past + ", but this session did not get its new certificate. Sign out and sign in again before you use your identity with others." };
          } else st.note = { kind: "good", text: what.ok + " You are signed in with " + (what.again) + " already." };
          // the state is read again and the section drawn when the shell answers: drawn at once, the note would sit over rows that still say "None yet"
          NS.load(dlg);
          if (!st.loading && dlg.world() && dlg._tab === "security") dlg._render();
        };
        var start = function () { st.busy = true; st.note = null; dlg._render(); };
        if (act === "publish") { start(); li.pqPublish(function (err, r) { done(err, r, { past: "were added", ok: "Added.", again: "them" }); }); }
        else if (act === "rotate") { start(); li.pqRotate(function (err, r) { done(err, r, { past: "were replaced", ok: "Replaced: version " + (r && r.version) + " is in use.", again: "it" }); }); }
      }
    };

    lively.identity.PqKeysSection = NS;
  });
