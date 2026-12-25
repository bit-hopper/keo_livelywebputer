/**
 * lively.identity.LocalConstellations
 *
 * The "Constellations" window of a local identity (inside keo): the constellations on this device's list (a constellation is a group on a keo-server
 * host, written host/c/name), where this device stands on the keys of each private one, the one thing that needs the person's passkey (opening the
 * keys that were made for them), and starting or joining a constellation. Opened from the menu bar's own "Constellations ..." entry.
 *
 * What this window does NOT do: talk to a host, hold a key, or decide anything. It asks the shell (lively.identity.localIdentity cxList / cxCreate /
 * cxLookup / cxSearch / cxJoin / cxRemove / cxApprove ... over the bridge) and draws what the shell answers: addresses, states and sentences, never a key. The
 * shell puts the person a question of its own before making, joining, adding a friend and opening keys, and only then asks for the passkey, so a click
 * here is a request, never the act. Every sentence the shell sends back is shown as it comes.
 *
 * Screens (a tab bar over a pane, as ConstellationsBrowser.js has):
 *   My constellations  the list, grouped by what the person has to do (needs approval, key is due, needs attention, open, not private, not ready yet,
 *                      can't be read here), an Open button on the ones that can be read (keys open, or not private), one card a row; a search over the list; the one button that needs the passkey, "Approve", on the first group's header.
 *                      A cluster (a room of a constellation) is on the same list; its card says "Cluster in <constellation>" and its words say cluster. Its Open asks first (the
 *                      shell's question: what it is and has, and that opening turns nothing on) and then opens the cluster's own window, not the lounge.
 *   + Create           three choices (Public; Private; Private, anyone may ask to join), then a name form: the host (one the person holds a name on), the
 *                      name, and for the private ones whether new people read what came before.
 *   Join               an address or link, "Look up" (what the host says: people, who may join, private or not), then Join only when it is open. An
 *                      invitation-only one says to ask an owner or an admin. Below it, "look through a host's list": a search of the constellations whose
 *                      owners chose to be listed on one of the hosts the person holds a name on (by a part of the name, a page at a time); Choose puts a
 *                      result's address in the field and looks it up, so joining is the same steps either way.
 *   Host               (the bar's right edge, always there: nobody needs a name on a host to run it) running a host: the person types a host (the ones this device
 *                      knows of are offered), "Look" asks the host whether they run it. A host with no owner offers the one-time code and "Become the owner"; one the
 *                      person runs shows how it takes in new names (open, needs approval, closed), a line of counts, and five sections chosen by pills: Requests for a
 *                      webID ("Say yes", "Turn down"), WebIDs (the names it has given out), Admins (the owner adds and takes off; another admin only reads), Constellations
 *                      (the ones it is home for: "Take off the list" and "Allow it"; a private one shows its name and that it is private, nothing more) and Copies (what it
 *                      keeps of other hosts' constellations, the stopped ones first, to look at only: there is deliberately no Forget here, the host's own console does that
 *                      and keeps the proof). It asks the shell (hostAdmin ...), which puts the question first and then the passkey; the window keeps what it was told only
 *                      while it is open.
 *   Back sits at the far left of the bar on every screen but the list.
 * With no name on any host (the shell's own rule, shell.js needHostName) Create and Join are dimmed and a card says to register with a host first.
 * "Add a friend" on a row adds a friend of the person's to a constellation they own or administer, and "Give the key" (on a row whose log needs a key
 * change) gives out the key. On a row the person OWNS, "Listing" says whether its host lists it (so people can find it by searching that host) and puts it in
 * the list or takes it off; nothing is listed unless its owner presses that. There is no notice inside the window: that is the menu bar's dot and the toast (MenuBarEntry.js), which lead here.
 *
 * Look: the kernel's purple for this window (the same tokens as ConstellationsBrowser.js, with a little depth: gradients, inset highlights, layered
 * shadows). A state has its own colour (never the accent): green for keys open, amber for what waits, grey for what is not for the person, red for
 * trouble. The window is drawn as DOM inside a Box (like ConstellationsBrowser.js), framed by a real classic Window; everything a host or the shell sent is
 * put in with textContent, never as markup.
 *
 * Open: lively.identity.LocalConstellations.open()
 */

module("lively.identity.LocalConstellations")
  .requires(
    "lively.identity.DID",
    "lively.identity.LocalIdentity",
    "lively.morphic.Complete",
  )
  .toRun(function () {

    // Injected once per world and scoped under .lcx-root so nothing leaks onto other DOM (the idiom ConstellationsBrowser.js uses).
    function _ensureStyle() {
      var STYLE_ID = "local-constellations-style";
      if (document.getElementById(STYLE_ID)) return;
      var s = document.createElement("style");
      s.id = STYLE_ID;
      s.textContent = [
        ".lcx-root {",
        "  --accent: #673ab7; --accent-soft: #f3effc; --accent-soft-border: #d9cbf0;",
        "  --border: #d8d8dd; --border-strong: #b0b0ba;",
        "  --text: #18181b; --text2: #3f3f46; --text3: #71717a; --danger: #e11d48; --ok: #2e7d32;",
        "  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, Helvetica, Arial, sans-serif; font-weight: 500; font-size: 13px;",
        "  background: radial-gradient(120% 60% at 50% 0%, #ffffff 0%, #f6f4fa 60%, #f1eff6 100%); color: var(--text);",
        "}",
        ".lcx-root button { font-family: inherit; cursor: pointer; }",
        ".lcx-root button:disabled { cursor: default; }",
        ".lcx-ms { font-family: 'Material Symbols Rounded'; font-style: normal; font-weight: normal; line-height: 1; letter-spacing: normal; text-transform: none; white-space: nowrap; }",

        // the bar: Back on the far left, the pills centred
        ".lcx-bar { position: absolute; top: 0; left: 0; right: 0; height: 46px; z-index: 3; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 4px;",
        "  background: linear-gradient(180deg, #ffffff 0%, #f7f6fa 100%); border-bottom: 1px solid var(--border); box-shadow: 0 1px 0 #fff inset, 0 3px 8px rgba(40,20,70,.08); }",
        ".lcx-back { position: absolute; left: 8px; top: 50%; transform: translateY(-50%); display: inline-flex; align-items: center; gap: 2px; border: none; background: transparent;",
        "  font-size: 12px; font-weight: 600; color: var(--accent); padding: 6px 10px 6px 6px; border-radius: 999px; }",
        ".lcx-back:hover { background: var(--accent-soft); }",
        ".lcx-back .lcx-ms { font-size: 16px; }",
        ".lcx-tab, .lcx-pill { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; padding: 7px 12px; border-radius: 999px; white-space: nowrap; }",
        ".lcx-tab { border: 1px solid transparent; background: transparent; font-weight: 500; color: var(--text2); }",
        ".lcx-tab:hover { background: #fff; }",
        ".lcx-tab.active { background: linear-gradient(180deg, #f7f3fe, #ece5fa); color: var(--accent); font-weight: 600; border-color: var(--accent-soft-border); box-shadow: 0 1px 2px rgba(103,58,183,.18), 0 1px 0 #fff inset; }",
        ".lcx-pill { font-weight: 600; border: 1px solid var(--accent-soft-border); color: var(--accent); background: linear-gradient(180deg, #ffffff, #f1ebfb); box-shadow: 0 1px 2px rgba(103,58,183,.18), 0 1px 0 #fff inset; }",
        ".lcx-pill:hover { background: linear-gradient(180deg, #ffffff, #e9e0f9); }",
        ".lcx-pill.active { background: linear-gradient(180deg, #7a4bc9, #673ab7); color: #fff; border-color: #5a2fa3; box-shadow: 0 1px 3px rgba(60,30,120,.4), 0 1px 0 rgba(255,255,255,.3) inset; }",
        ".lcx-pill.off { opacity: .45; box-shadow: none; }",
        ".lcx-tab .lcx-ms, .lcx-pill .lcx-ms { font-size: 15px; }",

        // search: a rounded pill with margins
        ".lcx-searchrow { position: absolute; top: 46px; left: 0; right: 0; height: 52px; display: flex; align-items: center; justify-content: center; padding: 0 22px; box-sizing: border-box; }",
        ".lcx-search { display: flex; align-items: center; gap: 8px; width: 100%; max-width: 340px; box-sizing: border-box; border-radius: 999px; padding: 0 16px; background: #fff; border: 1px solid var(--border);",
        "  box-shadow: 0 1px 3px rgba(24,24,27,.10) inset, 0 1px 0 #fff; }",
        ".lcx-search:focus-within { border-color: var(--accent); box-shadow: 0 1px 3px rgba(24,24,27,.08) inset, 0 0 0 3px rgba(103,58,183,.16); }",
        ".lcx-search .lcx-ms { font-size: 17px; color: var(--text3); }",
        ".lcx-search input { flex: 1; border: none; background: transparent; outline: none; font-size: 12.5px; padding: 9px 0; color: var(--text); font-family: inherit; min-width: 0; }",
        ".lcx-search input::placeholder { color: var(--text3); }",

        ".lcx-content { position: absolute; left: 0; right: 0; bottom: 0; padding: 14px 18px 18px; box-sizing: border-box; overflow-y: auto; font-size: 13px; }",
        ".lcx-content::-webkit-scrollbar { width: 9px; }",
        ".lcx-content::-webkit-scrollbar-thumb { background: var(--border-strong); border-radius: 5px; border: 2px solid #f6f4fa; }",
        ".lcx-hdr { font-size: 15px; font-weight: 700; color: var(--text); margin: 2px 0 14px; }",

        // list: sections and cards
        ".lcx-sec { display: flex; align-items: center; gap: 8px; margin: 14px 0 8px; min-height: 28px; }",
        ".lcx-sec:first-child { margin-top: 0; }",
        ".lcx-sec .lcx-ms { font-size: 18px; }",
        ".lcx-sec-title { font-size: 12.5px; font-weight: 700; color: var(--text); }",
        ".lcx-sec-count { font-size: 11px; color: var(--text3); flex: 1; min-width: 0; }",
        ".lcx-sec.fold { cursor: pointer; border: none; background: transparent; padding: 0; width: 100%; text-align: left; }",
        ".lcx-what { font-size: 11px; color: var(--text3); margin: -4px 0 8px 26px; }",
        ".lcx-card { background: linear-gradient(180deg, #ffffff, #fcfbfe); border: 1px solid var(--border); border-radius: 14px; padding: 12px 14px; margin-bottom: 10px;",
        "  box-shadow: 0 1px 0 #fff inset, 0 1px 2px rgba(24,24,27,.06), 0 6px 16px rgba(40,20,70,.07); }",
        ".lcx-card.grey { background: #faf9fb; }",
        ".lcx-card-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }",
        ".lcx-card-name { font-weight: 600; font-size: 13px; color: var(--text); }",
        ".lcx-card-addr { font-size: 11px; color: var(--text3); overflow-wrap: anywhere; }",
        // What a cluster says it is: the lounge's cluster green (kept dark enough for small words), a kind and not a state, so never the accent and not a state colour.
        ".lcx-card-kind { font-size: 11px; font-weight: 600; color: rgb(27,110,62); background: rgba(46,160,90,.13); border-radius: 999px; padding: 1px 8px; white-space: nowrap; }",
        ".lcx-card-state { display: flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; margin-top: 4px; }",
        ".lcx-card-state .lcx-ms { font-size: 14px; }",
        ".lcx-card-text { font-size: 11.5px; color: var(--text2); margin-top: 3px; line-height: 1.4; overflow-wrap: anywhere; }",
        ".lcx-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 9px; }",
        ".lcx-friends { margin-top: 8px; padding: 8px; border-radius: 10px; background: var(--accent-soft); border: 1px solid var(--accent-soft-border); display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }",
        ".lcx-friends-hdr { font-size: 11px; color: var(--text2); width: 100%; }",
        ".lcx-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; color: var(--text3); padding: 40px 16px; text-align: center; font-size: 12.5px; line-height: 1.45; }",
        ".lcx-empty .lcx-ms { font-size: 32px; color: var(--border-strong); }",
        ".lcx-empty b { color: var(--text); font-size: 13px; }",
        ".lcx-banner { display: flex; gap: 12px; align-items: flex-start; border-radius: 14px; padding: 14px; margin-bottom: 14px; background: linear-gradient(180deg, #fbf8ff, #f1ebfb);",
        "  border: 1px solid var(--accent-soft-border); box-shadow: 0 1px 0 #fff inset, 0 6px 16px rgba(103,58,183,.10); }",
        ".lcx-banner .lcx-ms { font-size: 22px; color: var(--accent); }",
        ".lcx-banner-t { font-size: 13px; font-weight: 700; color: var(--text); }",
        ".lcx-banner-s { font-size: 11.5px; color: var(--text2); margin: 3px 0 10px; line-height: 1.4; }",

        // buttons
        ".lcx-btn { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 600; padding: 7px 15px; border-radius: 999px; white-space: nowrap; border: 1px solid var(--accent-soft-border);",
        "  color: var(--accent); background: linear-gradient(180deg, #ffffff, #f1ebfb); box-shadow: 0 1px 2px rgba(103,58,183,.18), 0 1px 0 #fff inset; }",
        ".lcx-btn:hover:not(:disabled) { background: linear-gradient(180deg, #ffffff, #e9e0f9); }",
        ".lcx-btn.solid { background: linear-gradient(180deg, #7a4bc9, #673ab7); border-color: #5a2fa3; color: #fff; box-shadow: 0 2px 5px rgba(60,30,120,.35), 0 1px 0 rgba(255,255,255,.3) inset; }",
        ".lcx-btn.solid:hover:not(:disabled) { background: linear-gradient(180deg, #8658d1, #5e33a8); }",
        ".lcx-btn.small { font-size: 11px; padding: 4px 11px; }",
        ".lcx-btn.plain { color: var(--text2); border-color: var(--border); background: linear-gradient(180deg, #ffffff, #f4f3f6); box-shadow: 0 1px 2px rgba(24,24,27,.08), 0 1px 0 #fff inset; }",
        ".lcx-btn:disabled { opacity: .5; box-shadow: none; }",
        ".lcx-btn:focus-visible, .lcx-tab:focus-visible, .lcx-pill:focus-visible, .lcx-back:focus-visible, .lcx-opt:focus-visible, .lcx-drop-trigger:focus-visible, .lcx-chk:focus-visible, .lcx-row:focus-visible {",
        "  outline: 2px solid var(--accent); outline-offset: 2px; }",

        // create: choices and the name form
        ".lcx-list { display: flex; flex-direction: column; gap: 10px; }",
        ".lcx-row { display: flex; align-items: center; gap: 13px; text-align: left; width: 100%; background: linear-gradient(180deg, #ffffff, #fcfbfe); border: 1px solid var(--border); border-radius: 14px; padding: 13px 14px;",
        "  box-shadow: 0 1px 0 #fff inset, 0 1px 2px rgba(24,24,27,.06), 0 6px 16px rgba(40,20,70,.07); color: var(--text); }",
        ".lcx-row:hover { border-color: var(--border-strong); box-shadow: 0 1px 0 #fff inset, 0 2px 6px rgba(24,24,27,.08), 0 8px 20px rgba(40,20,70,.10); }",
        ".lcx-chip { width: 38px; height: 38px; flex: none; border-radius: 11px; display: flex; align-items: center; justify-content: center; background: linear-gradient(180deg, #f7f3fe, #e9e0f9);",
        "  border: 1px solid var(--accent-soft-border); box-shadow: 0 1px 0 #fff inset, 0 1px 2px rgba(103,58,183,.15); }",
        ".lcx-chip .lcx-ms { font-size: 22px; color: var(--accent); }",
        ".lcx-row-t { font-size: 13px; font-weight: 600; color: var(--text); }",
        ".lcx-row-s { font-size: 11.5px; color: var(--text3); margin-top: 2px; font-weight: 500; }",
        ".lcx-label { font-size: 11px; font-weight: 600; color: var(--text2); margin-bottom: 6px; }",
        ".lcx-input { width: 100%; box-sizing: border-box; font-size: 13px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px; background: #fff; color: var(--text); margin-bottom: 14px;",
        "  box-shadow: 0 1px 3px rgba(24,24,27,.08) inset; outline: none; font-family: inherit; display: block; }",
        ".lcx-input:focus { border-color: var(--accent); box-shadow: 0 1px 3px rgba(24,24,27,.08) inset, 0 0 0 3px rgba(103,58,183,.16); }",
        ".lcx-input::placeholder { color: var(--text3); }",
        ".lcx-drop { position: relative; margin-bottom: 14px; }",
        ".lcx-drop-trigger { width: 100%; box-sizing: border-box; display: flex; justify-content: space-between; align-items: center; font-size: 13px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px;",
        "  background: #fff; color: var(--text); box-shadow: 0 1px 3px rgba(24,24,27,.08) inset; text-align: left; }",
        ".lcx-drop-trigger .lcx-ms { font-size: 18px; color: var(--text3); }",
        ".lcx-drop-list { position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 5; background: #fff; border: 1px solid var(--border-strong); border-radius: 10px; padding: 4px; max-height: 180px; overflow-y: auto;",
        "  box-shadow: 0 8px 24px rgba(40,20,70,.20); }",
        ".lcx-opt { display: block; width: 100%; text-align: left; border: none; background: transparent; font-size: 13px; color: var(--text); padding: 8px 10px; border-radius: 7px; }",
        ".lcx-opt:hover, .lcx-opt.on { background: var(--accent-soft); color: var(--accent); }",
        ".lcx-chk { display: flex; align-items: flex-start; gap: 9px; border: none; background: transparent; padding: 0; text-align: left; font-size: 12px; color: var(--text2); margin: -4px 0 16px; border-radius: 6px; }",
        ".lcx-chk i { width: 16px; height: 16px; border: 1.5px solid var(--border-strong); border-radius: 5px; flex: none; margin-top: 1px; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.08) inset;",
        "  display: flex; align-items: center; justify-content: center; font-style: normal; font-size: 13px; color: #fff; font-family: 'Material Symbols Rounded'; }",
        ".lcx-chk[aria-checked=true] i { background: linear-gradient(180deg, #7a4bc9, #673ab7); border-color: #5a2fa3; }",
        ".lcx-chk small { display: block; font-size: 11px; color: var(--text3); margin-top: 2px; font-weight: 500; }",
        ".lcx-submit { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }",
        ".lcx-status { font-size: 11px; color: var(--text3); }",
        ".lcx-note { font-size: 11.5px; line-height: 1.4; margin: 10px 0 0; color: var(--text2); overflow-wrap: anywhere; }",
        ".lcx-note.error { color: var(--danger); font-weight: 600; }",
        ".lcx-note.ok { color: var(--ok); }",
        ".lcx-note.top { margin: 0 0 12px; }",
        ".lcx-found { background: linear-gradient(180deg, #ffffff, #fcfbfe); border: 1px solid var(--border); border-radius: 14px; padding: 14px 15px; margin-bottom: 14px;",
        "  box-shadow: 0 1px 0 #fff inset, 0 1px 2px rgba(24,24,27,.06), 0 8px 20px rgba(40,20,70,.09); }",
        ".lcx-found-n { font-size: 14px; font-weight: 700; color: var(--text); margin-bottom: 2px; }",
        ".lcx-found-a { font-size: 11px; color: var(--text3); margin-bottom: 10px; overflow-wrap: anywhere; }",
        ".lcx-facts { display: flex; flex-direction: column; gap: 7px; font-size: 12px; color: var(--text2); }",
        ".lcx-facts div { display: flex; gap: 8px; align-items: center; }",
        ".lcx-facts .lcx-ms { font-size: 16px; color: var(--accent); flex: none; }",
        ".lcx-found-note { font-size: 11.5px; color: var(--text3); margin-top: 10px; line-height: 1.4; }",

        // host: the bar's right-hand item, the host field, the role badge, the policy pills
        ".lcx-hostpill { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); }",
        ".lcx-pill:disabled { opacity: .5; cursor: default; }",
        ".lcx-hostrow { display: flex; gap: 8px; align-items: flex-start; }",
        ".lcx-hostrow .lcx-input { flex: 1; min-width: 0; margin-bottom: 10px; }",
        ".lcx-hostrow .lcx-btn { margin-top: 1px; }",
        ".lcx-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 0 0 12px; }",
        ".lcx-chips:empty { display: none; }",
        ".lcx-chips-l { font-size: 11px; color: var(--text3); }",
        ".lcx-found-h { display: flex; align-items: center; gap: 8px; margin-bottom: 2px; }",
        ".lcx-found-h .lcx-found-n { margin-bottom: 0; overflow-wrap: anywhere; }",
        ".lcx-badge { display: inline-flex; align-items: center; font-size: 11px; font-weight: 600; padding: 2px 9px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); border: 1px solid var(--accent-soft-border); }",
        ".lcx-segrow { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 8px; }",
        ".lcx-sections { margin: 14px 0 2px; gap: 4px; }",
        ".lcx-sections .lcx-pill { padding: 6px 8px; font-size: 11.5px; min-width: 0; }",
        ".lcx-addrow { display: flex; gap: 8px; align-items: flex-start; margin: 0 0 12px; }",
        ".lcx-addrow .lcx-input { flex: 1; min-width: 0; margin-bottom: 0; }",
        ".lcx-more { margin: 4px 0 8px; }",

        // join: looking through a host's list
        ".lcx-sep { margin: 20px 0 14px; border-top: 1px solid var(--border); }",
        ".lcx-sub { font-size: 13px; font-weight: 700; color: var(--text); margin-bottom: 3px; }",
        ".lcx-hint { font-size: 11.5px; color: var(--text3); line-height: 1.4; margin-bottom: 12px; }",
        ".lcx-findrow { display: flex; gap: 8px; align-items: flex-start; }",
        ".lcx-findrow .lcx-input { flex: 1; min-width: 0; margin-bottom: 10px; }",
        ".lcx-findrow .lcx-btn { margin-top: 1px; }",
        ".lcx-hit { display: flex; align-items: center; gap: 10px; background: linear-gradient(180deg, #ffffff, #fcfbfe); border: 1px solid var(--border); border-radius: 12px; padding: 10px 12px; margin-bottom: 8px;",
        "  box-shadow: 0 1px 0 #fff inset, 0 1px 2px rgba(24,24,27,.06), 0 4px 12px rgba(40,20,70,.06); }",
        ".lcx-hit-body { flex: 1; min-width: 0; }",
        ".lcx-hit-n { font-size: 13px; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }",
        ".lcx-hit-s { font-size: 11px; color: var(--text3); margin-top: 2px; overflow-wrap: anywhere; }",
      ].join("\n");
      document.head.appendChild(s);
    }

    // Title text on the window's purple (the same two bugs ConstellationsBrowser.js fixes for its accent window).
    function _ensureChromeCss() {
      var STYLE_ID = "local-constellations-chrome-style";
      if (document.getElementById(STYLE_ID)) return;
      var s = document.createElement("style");
      s.id = STYLE_ID;
      s.textContent = [
        ".Window.lcx-chrome { background: linear-gradient(180deg, #7646c4 0%, #673ab7 100%) !important; }",
        ".Window.lcx-chrome .Text.window-title { color: #fff; }",
        ".Window.lcx-chrome.highlighted .Text.window-title { color: #fff; font-weight: bold; }",
        ".Window.lcx-chrome.highlighted { border: none !important; box-shadow: 0px 3px 10px rgba(40,20,70,0.35) !important; }",
      ].join("\n");
      document.head.appendChild(s);
    }

    // A small element: tag, class, text (put in as text, never as markup), then attributes.
    function el(tag, cls, text, attrs) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null && text !== "") n.textContent = String(text);
      if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      return n;
    }
    // A Material Symbols glyph (the font reads the name as a ligature).
    function ico(name, color) {
      var n = el("span", "lcx-ms", name);
      n.setAttribute("aria-hidden", "true");
      if (color) n.style.color = color;
      return n;
    }
    function rgb(a) { return "rgb(" + a[0] + "," + a[1] + "," + a[2] + ")"; }
    // How many of what the rows are, in words: "2 constellations", "1 cluster", "2 constellations and 1 cluster". The shell says which each row is (`kind`); a row it
    // could not read says nothing and counts as a constellation, as the list always has.
    function kindCount(rows) {
      var clusters = rows.filter(function (r) { return r.kind === "cluster"; }).length, others = rows.length - clusters, out = [];
      if (others || !clusters) out.push(others + (others === 1 ? " constellation" : " constellations"));
      if (clusters) out.push(clusters + (clusters === 1 ? " cluster" : " clusters"));
      return out.join(" and ");
    }

    // The icon and colour of a state. A state has its own colour and never the accent: amber is what waits, green what is open, grey what is not for
    // the person or not there, red what needs attention.
    var STATE_META = {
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

    // The three ways to start one: what the host is told (who may join, private or not) and the words the picker shows.
    var KINDS = {
      "public":  { join: "open",   sealed: false, icon: "public",    title: "Public",                          sub: "Anyone with its address can join. Nothing in it is private.", header: "New public constellation" },
      "private": { join: "invite", sealed: true,  icon: "lock",      title: "Private",                         sub: "Only people you add can join, and only members can read.", header: "New private constellation" },
      "ask":     { join: "open",   sealed: true,  icon: "door_open", title: "Private, anyone may ask to join", sub: "Anyone can join, but only people you give the key to can read.", header: "New private constellation, open to join" },
    };

    var ConstellationsClass = lively.morphic.Box.subclass("lively.identity.LocalConstellations",

    "serialization", {
      doNotSerialize: ["_bar", "_searchRow", "_content", "_tabEls", "_searchInput", "_drop", "_focusNext", "_knownEl"],
    },

    "initialization", {

      initialize: function ($super, bounds) {
        $super(bounds);
        this._isLocalConstellations = true;
        this._view        = "list";     // list | pick | form | join | host
        this._items       = null;       // what the shell answered: null until read, then the rows
        this._notice      = null;       // { waiting, text } or null: only the count is used (the menu bar's dot and the toast say the rest)
        this._collapsed   = {};         // section key -> true while that section is folded away
        this._busy        = false;      // a question to the person, or the passkey, is being waited for
        this._note        = null;       // { kind: 'error' | 'info' | 'ok' | 'busy', text }
        this._registered  = null;       // null until read, then whether the person holds a name on some host (the shell's own gate)
        this._hosts       = [];         // the hosts the person holds a name on
        this._query       = "";         // the search over the list
        this._make        = { kind: "public", host: "", name: "", history: false };
        this._join        = { text: "", found: null, looking: false, find: { host: "", q: "", results: [], next: null, loading: false, searched: null, error: null, seq: 0 } };
        this._friends     = null;       // { address, list } while one row's friend picker is open
        this._listing     = null;       // { address, listed } while one row's listing box is open
        this._dropOpen    = false;
        // the Host screen: what was typed, and what the host said about the one looked at (status, names, admins, cx and copies are each read when their section is first
        // opened; section is the pill that is lit; addText is what was typed in the owner's "add" field)
        this._host        = { text: "", known: [], keyChanged: null, host: null, me: null, requests: null, code: "", status: null, names: null, admins: null, cx: null, copies: null, section: "requests", addText: "" };
        this._build();
        this._contentLoadStarted = true;
        this._draw();
      },

      // Morph.initialize calls this before the state above exists (skipped); on a world restore the state is there and none of the DOM is, so it is built again.
      prepareForNewRenderContext: function ($super, renderCtx) {
        $super(renderCtx);
        if (!this._view) return;
        this._build();
        if (this._contentLoadStarted) return;
        this._contentLoadStarted = true;
        this._draw();
      },

      _build: function () {
        var self = this;
        _ensureStyle();
        this.setFill(Color.rgb(246, 244, 250));
        this.setDroppingEnabled(false);
        var shape = this.renderContext().shapeNode;
        shape.innerHTML = "";     // safe if this ever runs twice on one instance
        shape.classList.add("lcx-root");

        var bar = el("div", "lcx-bar", null, { role: "navigation", "aria-label": "Constellations" });
        shape.appendChild(bar);
        this._bar = bar;

        var searchRow = el("div", "lcx-searchrow");
        var search = el("label", "lcx-search");
        search.appendChild(ico("search"));
        var inp = el("input", null, null, { type: "text", placeholder: "Search my constellations…", "aria-label": "Search my constellations", "data-lcx": "search" });
        inp.addEventListener("input", function () { self._query = inp.value; self._drawContent(); });
        search.appendChild(inp);
        searchRow.appendChild(search);
        shape.appendChild(searchRow);
        this._searchRow = searchRow;
        this._searchInput = inp;

        var content = el("div", "lcx-content");
        // A click outside an open host list closes it.
        content.addEventListener("click", function (e) {
          if (self._dropOpen && !(self._drop && self._drop.contains(e.target))) { self._dropOpen = false; self._drawContent(); }
        });
        shape.appendChild(content);
        this._content = content;
      },
    },

    "what the shell holds", {

      // Reads the shell's status (it reads each host's log; no passkey) and which hosts the person holds a name on (no network). The dot on the menu bar
      // follows what the shell says here. `thenDo` (optional) runs after the answer is drawn.
      load: function load(thenDo) {
        var self = this;
        if (!lively.identity.localIdentity.isAvailable()) {
          self._items = null;
          self._note = { kind: "error", text: "Constellations need the keo app: there is no shell to ask." };
          self._draw();
          if (thenDo) thenDo();
          return;
        }
        var left = 2;
        var done = function () { if (--left === 0) { self._drawBar(); self._drawContent(); if (thenDo) thenDo(); } };
        lively.identity.localIdentity.cxList(function (err, view) {
          if (err) {
            self._items = null;
            self._notice = null;
            self._note = { kind: "error", text: "Could not read your constellations: " + (err.message || err) };
          } else {
            self._take(view);
          }
          done();
        });
        self._readHosts(done);
      },

      // Which hosts hold a name for this person (what this device kept, no network): the same check the shell makes before it makes or joins one. A failed read
      // leaves what was known: the shell's own gate still stands behind whatever this window does.
      _readHosts: function (thenDo) {
        var self = this;
        lively.identity.localIdentity.hostRecords(function (err, list) {
          if (!err && Array.isArray(list)) {
            var hosts = [];
            list.forEach(function (r) { if (r && r.status === "active" && typeof r.host === "string" && hosts.indexOf(r.host) < 0) hosts.push(r.host); });
            self._hosts = hosts;
            self._registered = hosts.length > 0;
            if (self._make.host && hosts.indexOf(self._make.host) < 0) self._make.host = "";
            if (!self._make.host && hosts.length) self._make.host = hosts[0];
          }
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

      // The rows grouped by what the person has to do, in this order, each drawn only when it has rows. `states` are the shell's own state words.
      //   approve      keys wait for the person's passkey: the one thing to act on, and the only section with a button
      //   give         the person is an owner or an admin and the log needs a key change
      //   attention    something is wrong and the person can look at it (a key that would not open, an address the host does not know)
      //   open         the keys made for the person are open on this device
      //   notready     nothing to do here; it can clear on its own (host not reachable, waiting for the host, no key made yet, not read yet)
      //   public       not private: nothing in it is sealed, so it is read from its host as it is, and Open shows its postcards
      //   cant         will not become readable here whatever the person does (not made for the person); can be folded away
      _sections: function (items) {
        var defs = [
          { key: "approve",   title: "Needs your approval", icon: "key",              rgb: [170, 110, 10], states: ["approve"] },
          { key: "give",      title: "The key is due",      icon: "key",              rgb: [170, 110, 10], states: ["give"] },
          { key: "attention", title: "Needs attention",     icon: "error",            rgb: [200, 40, 60],  states: ["trouble", "missing"] },
          { key: "open",      title: "Open",                icon: "lock_open",        rgb: [46, 125, 50],  states: ["open"] },
          { key: "notready",  title: "Not ready yet",       icon: "hourglass_empty",  rgb: [110, 110, 120], states: ["unreachable", "wait", "nokeys", "unchecked"] },
          { key: "public",    title: "Not private",         icon: "public",           rgb: [70, 100, 150],  states: ["plain"] },
          { key: "cant",      title: "Can't be read here",  icon: null,               rgb: [110, 110, 120], states: ["notin"], collapsible: true },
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
    },

    "drawing", {

      // Everything: the bar, the search and the pane of the current screen.
      _draw: function () {
        this._drawBar();
        this._drawContent();
      },

      // Moves to another screen: a sentence from the last act does not follow, the host list is closed, and the first field of the new screen is focused.
      _go: function (view) {
        this._view = view;
        this._note = null;
        this._friends = null;
        this._listing = null;
        this._dropOpen = false;
        this._focusNext = view === "form" ? "name" : view === "join" ? "address" : view === "host" ? "host" : null;
        this._draw();
        if (view === "host") this._readKnown();
      },

      _drawBar: function () {
        var self = this, bar = this._bar;
        if (!bar) return;
        bar.innerHTML = "";
        var v = this._view, off = this._registered === false;
        if (v !== "list") {
          var back = el("button", "lcx-back", null, { type: "button", "data-lcx": "back" });
          back.appendChild(ico("arrow_back"));
          back.appendChild(document.createTextNode("Back"));
          back.addEventListener("click", function () { self._back(); });
          bar.appendChild(back);
        }
        var tab = el("button", "lcx-tab" + (v === "list" ? " active" : ""), null, { type: "button", "data-lcx": "tab-list" });
        tab.appendChild(ico("hub"));
        tab.appendChild(document.createTextNode("My constellations"));
        if (v === "list") tab.setAttribute("aria-current", "page");
        // The list is read again each time it is asked for: that is also how a name just claimed (the Register button's window) is noticed.
        tab.addEventListener("click", function () { self._go("list"); self.load(); });
        bar.appendChild(tab);
        [["create", "add", "Create", v === "pick" || v === "form", function () { self._go("pick"); }],
         ["join", "login", "Join", v === "join", function () { self._go("join"); }]].forEach(function (p) {
          var b = el("button", "lcx-pill" + (p[3] ? " active" : "") + (off ? " off" : ""), null, { type: "button", "data-lcx": "tab-" + p[0] });
          b.appendChild(ico(p[1]));
          b.appendChild(document.createTextNode(p[2]));
          if (off) b.setAttribute("aria-disabled", "true");
          if (p[3]) b.setAttribute("aria-current", "page");
          b.addEventListener("click", function () {
            if (!off) return p[4]();
            // dimmed: the person may have registered since this was drawn, so the records are read again before saying no
            self._readHosts(function () {
              self._drawBar();
              if (self._registered !== false) p[4](); else { self._drawContent(); }
            });
          });
          bar.appendChild(b);
        });
        // Host sits on its own at the right edge (out of the centred group, which keeps its room); it is never dimmed: a name on a host is not needed to run one.
        var hb = el("button", "lcx-pill lcx-hostpill" + (v === "host" ? " active" : ""), null, { type: "button", "data-lcx": "tab-host" });
        hb.appendChild(ico("dns"));
        hb.appendChild(document.createTextNode("Host"));
        if (v === "host") hb.setAttribute("aria-current", "page");
        hb.addEventListener("click", function () { self._go("host"); });
        bar.appendChild(hb);
        this._layoutPane();
      },

      // Back: one step up (the name form goes to the three choices, everything else to the list).
      _back: function () {
        this._go(this._view === "form" ? "pick" : "list");
      },

      _drawContent: function () {
        var c = this._content;
        if (!c) return;
        var top = c.scrollTop;
        c.innerHTML = "";
        this._drop = null;
        this._layoutPane();
        if (this._view === "list") this._drawList(c);
        else if (this._view === "pick") this._drawPick(c);
        else if (this._view === "form") this._drawForm(c);
        else if (this._view === "join") this._drawJoin(c);
        else if (this._view === "host") this._drawHost(c);
        c.scrollTop = top;
        var f = this._focusNext;
        this._focusNext = null;
        if (f === "name") { var n = c.querySelector("[data-lcx=name]"); if (n) n.focus(); }
        if (f === "address") { var a = c.querySelector("[data-lcx=address]"); if (a) a.focus(); }
        if (f === "find") { var q = c.querySelector("[data-lcx=find-q]"); if (q) q.focus(); }
        if (f === "host") { var hi = c.querySelector("[data-lcx=host-input]"); if (hi) hi.focus(); }
      },

      // The search row follows what the list holds (a search over nothing is not offered); the pane starts below it.
      _layoutPane: function () {
        var has = this._view === "list" && !!(this._items && this._items.length);
        this._searchRow.style.display = has ? "flex" : "none";
        this._content.style.top = (has ? 98 : 46) + "px";
      },

      // What the last act said: after the buttons of a form, or at the top of the list.
      _noteEl: function (top) {
        var n = this._note;
        if (!n) return null;
        return el("div", "lcx-note " + n.kind + (top ? " top" : ""), n.text, { "data-lcx": "note", role: n.kind === "error" ? "alert" : "status" });
      },

      // A button. `act` runs on a click; a busy window disables every button that starts something.
      _btn: function (label, cls, lcx, act, extra) {
        var b = el("button", "lcx-btn " + (cls || ""), label, { type: "button", "data-lcx": lcx });
        if (extra) Object.keys(extra).forEach(function (k) { b.setAttribute(k, extra[k]); });
        b.addEventListener("click", act);
        if (this._busy) b.disabled = true;
        return b;
      },

      // ── My constellations ────────────────────────────────────────────────────

      _drawList: function (c) {
        var self = this, items = this._items;
        if (this._registered === false) c.appendChild(this._registerBanner());
        var note = this._noteEl(true);
        if (note) c.appendChild(note);

        if (items === null) {
          if (!(this._note && this._note.kind === "error")) c.appendChild(this._empty("hourglass_empty", "Reading your constellations ...", ""));
          return;
        }
        if (!items.length) {
          if (this._registered === false) return;
          c.appendChild(this._empty("groups", "No constellations on your list yet", "Make one with Create, or join one with Join. The address of a constellation looks like example.com/c/garden, and whoever made it can give you it."));
          return;
        }
        var q = String(this._query || "").trim().toLowerCase();
        var shown = q ? items.filter(function (r) { return String(r.address || "").toLowerCase().indexOf(q) >= 0; }) : items;
        if (!shown.length) {
          c.appendChild(this._empty("search_off", "Nothing on your list matches that", ""));
          return;
        }
        this._sections(shown).forEach(function (sec) {
          var folded = !!(sec.collapsible && self._collapsed[sec.key]);
          var n = sec.rows.length;
          var count = sec.key === "approve" ? kindCount(sec.rows) : String(n);
          var suffix = "";
          if (sec.collapsible) {
            var seen = [];
            sec.rows.forEach(function (r) { if (seen.indexOf(r.label) < 0) seen.push(r.label); });
            suffix = "  (" + seen.join(", ") + ")";
          }
          var head;
          if (sec.collapsible) {
            head = el("button", "lcx-sec fold", null, { type: "button", "data-lcx": "toggle-" + sec.key, "aria-expanded": folded ? "false" : "true" });
            head.appendChild(ico(folded ? "chevron_right" : "expand_more", "rgb(90,90,98)"));
            head.addEventListener("click", function () { self._collapsed[sec.key] = !self._collapsed[sec.key]; self._drawContent(); });
          } else {
            head = el("div", "lcx-sec");
            head.appendChild(ico(sec.icon, rgb(sec.rgb)));
          }
          head.appendChild(el("span", "lcx-sec-title", sec.title, { "data-lcx": "section-title" }));
          head.appendChild(el("span", "lcx-sec-count", "· " + count + suffix, { "data-lcx": "section-count" }));
          if (sec.key === "approve") head.appendChild(self._btn("Approve", "solid", "approve", function () { self._doApprove(); }));
          c.appendChild(head);
          if (sec.key === "approve") {
            // Says what Approve will do: how many keys, in how many constellations, for one prompt (the rows' own counts added up).
            var keys = 0;
            sec.rows.forEach(function (r) { keys += r.waiting || 0; });
            var what = keys > 0 ? "Approve opens " + keys + (keys === 1 ? " key" : " keys") + " made for you, in " + kindCount(sec.rows) + ". " : "";
            c.appendChild(el("div", "lcx-what", what + "Your passkey is asked once.", { "data-lcx": "approve-what" }));
          }
          if (folded) return;
          sec.rows.forEach(function (rec) { c.appendChild(self._card(rec, sec.key === "cant")); });
        });
      },

      // A row of a constellation the person owns or administers carries "Add a friend" (and "Give the key" when the log needs it).
      _canAdd: function (rec) {
        return (rec.role === "owner" || rec.role === "admin") && rec.state !== "unreachable" && rec.state !== "missing" && rec.state !== "unchecked";
      },

      _card: function (rec, grey) {
        var self = this;
        var meta = STATE_META[rec.state] || STATE_META.unchecked;
        var card = el("div", "lcx-card" + (grey ? " grey" : ""), null, { "data-lcx": "row", "data-address": rec.address });
        // The shell says what a row is once it has read its log: a cluster (a room of a constellation) or a constellation. Both are on the person's list alike, so a
        // cluster says which constellation it is in and is not left looking like one. A row that could not be read says nothing (it is not known).
        if (rec.kind === "cluster" || rec.kind === "constellation") card.setAttribute("data-kind", rec.kind);
        var head = el("div", "lcx-card-head");
        head.appendChild(el("span", "lcx-card-name", rec.name || rec.address, { "data-lcx": "name" }));
        if (rec.kind === "cluster") head.appendChild(el("span", "lcx-card-kind", "Cluster" + (typeof rec.parent === "string" && rec.parent ? " in " + rec.parent : ""), { "data-lcx": "kind" }));
        head.appendChild(el("span", "lcx-card-addr", rec.address));
        card.appendChild(head);
        var st = el("div", "lcx-card-state", null, { "data-lcx": "state" });
        st.style.color = rgb(meta.rgb);
        st.appendChild(ico(meta.icon));
        st.appendChild(document.createTextNode(rec.label || ""));
        card.appendChild(st);
        card.appendChild(el("div", "lcx-card-text", rec.text, { "data-lcx": "sentence" }));

        var actions = el("div", "lcx-actions");
        if (rec.state === "open" || rec.state === "plain") {
          // A cluster is not a constellation: its Open asks first and shows the cluster's own window (its chat and a call), where a constellation's Open moves the world to its lounge.
          if (rec.kind === "cluster") actions.appendChild(this._btn("Open", "small", "open-cluster", function () { self._doOpenCluster(rec.address); }, { "aria-label": "Open the cluster " + rec.address }));
          else actions.appendChild(this._btn("Open", "small", "lounge", function () { self._doOpenLounge(rec.address); }, { "aria-label": "Open " + rec.address }));
        }
        if (rec.state === "give") actions.appendChild(this._btn("Give the key", "small solid", "give", function () { self._doGive(rec.address); }, { "aria-label": "Give the key of " + rec.address }));
        if (rec.role === "owner" && this._canAdd(rec)) actions.appendChild(this._btn("Listing", "small", "listing", function () { self._doListingMenu(rec.address); }, { "aria-label": "Whether " + rec.address + " is listed on its host" }));
        if (this._canAdd(rec)) actions.appendChild(this._btn("Add a friend", "small", "invite", function () { self._doInviteMenu(rec.address); }, { "aria-label": "Add a friend to " + rec.address }));
        actions.appendChild(this._btn("Remove", "small plain", "remove", function () { self._doRemove(rec.address); }, { "aria-label": "Remove " + rec.address + " from the list" }));
        card.appendChild(actions);

        var lst = this._listing;
        if (lst && lst.address === rec.address) {
          var lbox = el("div", "lcx-friends", null, { "data-lcx": "listing-box" });
          lbox.appendChild(el("div", "lcx-friends-hdr", lst.listed
            ? "Listed on " + rec.host + ": anyone who searches that host's list can find its name, how many people are in it, who may join and whether it is private."
            : "Not listed on " + rec.host + ". Only people who know its address can find it.", { "data-lcx": "listing-state" }));
          lbox.appendChild(self._btn(lst.listed ? "Take it off the list" : "List it", "small" + (lst.listed ? " plain" : " solid"), "listing-set", function () { self._doListingSet(rec.address, !lst.listed); }));
          card.appendChild(lbox);
        }
        var f = this._friends;
        if (f && f.address === rec.address) {
          var box = el("div", "lcx-friends", null, { "data-lcx": "friends" });
          box.appendChild(el("div", "lcx-friends-hdr", "Add which friend?"));
          f.list.forEach(function (fr) {
            var b = self._btn(fr.name || "A friend", "small", "friend", function () { self._doInvite(rec.address, fr.did, fr.name); });
            b.setAttribute("data-did-label", fr.name || "");
            box.appendChild(b);
          });
          card.appendChild(box);
        }
        return card;
      },

      _empty: function (icon, title, text) {
        var d = el("div", "lcx-empty", null, { "data-lcx": "empty" });
        d.appendChild(ico(icon));
        d.appendChild(el("b", null, title));
        if (text) d.appendChild(el("div", null, text));
        return d;
      },

      // Shown on the list while the person holds no name on any host: Create and Join are dimmed until they do.
      _registerBanner: function () {
        var self = this;
        var b = el("div", "lcx-banner", null, { "data-lcx": "register" });
        b.appendChild(ico("dns"));
        var body = el("div");
        body.appendChild(el("div", "lcx-banner-t", "Register with a host first"));
        body.appendChild(el("div", "lcx-banner-s", "A constellation lives on a host, which keeps its updates and your mailbox. You need a name on a host to create or join one."));
        body.appendChild(this._btn("Register with a host", "solid", "register-open", function () {
          lively.require("lively.identity.WebIDDialog").toRun(function () { lively.identity.WebIDDialog.open({}); });
        }));
        b.appendChild(body);
        return b;
      },

      // ── Create ───────────────────────────────────────────────────────────────

      _drawPick: function (c) {
        var self = this;
        c.appendChild(el("div", "lcx-hdr", "Create new constellation"));
        var list = el("div", "lcx-list");
        ["public", "private", "ask"].forEach(function (k) {
          var o = KINDS[k];
          var row = el("button", "lcx-row", null, { type: "button", "data-lcx": "kind-" + k });
          var chip = el("span", "lcx-chip");
          chip.appendChild(ico(o.icon));
          row.appendChild(chip);
          var t = el("div");
          t.appendChild(el("div", "lcx-row-t", o.title));
          t.appendChild(el("div", "lcx-row-s", o.sub));
          row.appendChild(t);
          row.addEventListener("click", function () {
            self._make.kind = k;
            self._make.history = false;     // a new form starts with the past not shared; the host chosen last time stays
            self._go("form");
          });
          list.appendChild(row);
        });
        c.appendChild(list);
      },

      _drawForm: function (c) {
        var self = this, mk = this._make, kind = KINDS[mk.kind];
        c.appendChild(el("div", "lcx-hdr", kind.header, { "data-lcx": "form-header" }));

        c.appendChild(el("div", "lcx-label", "Host", { id: "lcx-host-label" }));
        c.appendChild(this._hostDrop(this._make, "lcx-host-label", "host"));

        c.appendChild(el("label", "lcx-label", "Name", { "for": "lcx-name" }));
        var name = el("input", "lcx-input", null, { type: "text", id: "lcx-name", "data-lcx": "name-input", placeholder: "for example garden-club", autocomplete: "off", spellcheck: "false", maxlength: "64" });
        name.value = mk.name || "";
        name.addEventListener("input", function () { mk.name = name.value; self._note = null; self._clearNote(); });
        name.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); self._doCreate(); } });
        c.appendChild(name);

        if (kind.sealed) {
          var chk = el("button", "lcx-chk", null, { type: "button", role: "checkbox", "aria-checked": mk.history ? "true" : "false", "data-lcx": "history" });
          chk.appendChild(el("i", null, mk.history ? "check" : ""));
          var lab = el("span", null, "New people can read what came before");
          lab.appendChild(el("small", null, "Each person added later is given the earlier keys too."));
          chk.appendChild(lab);
          chk.addEventListener("click", function () { mk.history = !mk.history; self._drawContent(); });
          c.appendChild(chk);
        }

        var row = el("div", "lcx-submit");
        row.appendChild(this._btn("Create", "solid", "create", function () { self._doCreate(); }));
        row.appendChild(el("span", "lcx-status", "You will be asked once before anything is sent."));
        c.appendChild(row);
        var note = this._noteEl(false);
        if (note) c.appendChild(note);
      },

      // The host row: a button that shows the host and opens the list of the hosts the person holds a name on. Not a native select (its popup is drawn
      // by the browser outside the world, and cannot be clicked in the tests that drive the window); a plain list in the pane.
      // `mk` holds the chosen host (`mk.host`), `labelId` is the label that names the list, `key` makes the data attributes ("host" for the form's, "find-host" for the Join pane's),
      // and `chosen` (optional) runs after a host is picked.
      _hostDrop: function (mk, labelId, key, chosen) {
        var self = this, hosts = this._hosts;
        mk = mk || this._make; labelId = labelId || "lcx-host-label"; key = key || "host";
        var wrap = el("div", "lcx-drop", null, { "data-lcx": key + "-drop" });
        var trig = el("button", "lcx-drop-trigger", null, { type: "button", "data-lcx": key, "aria-haspopup": "listbox", "aria-expanded": this._dropOpen ? "true" : "false", "aria-labelledby": labelId });
        trig.appendChild(el("span", null, mk.host || "No host"));
        trig.appendChild(ico("expand_more"));
        trig.addEventListener("click", function (e) { e.stopPropagation(); self._dropOpen = !self._dropOpen; self._drawContent(); });
        wrap.appendChild(trig);
        if (this._dropOpen) {
          var list = el("div", "lcx-drop-list", null, { role: "listbox", "data-lcx": key + "-list" });
          hosts.forEach(function (h) {
            var o = el("button", "lcx-opt" + (h === mk.host ? " on" : ""), h, { type: "button", role: "option", "aria-selected": h === mk.host ? "true" : "false", "data-lcx": key + "-option" });
            o.addEventListener("click", function (e) { e.stopPropagation(); mk.host = h; self._dropOpen = false; if (chosen) chosen(); self._drawContent(); });
            list.appendChild(o);
          });
          wrap.appendChild(list);
        }
        this._drop = wrap;
        return wrap;
      },

      // Removes the sentence under the buttons while typing (a refusal of the last try is not about what is typed now).
      _clearNote: function () {
        var n = this._content && this._content.querySelector("[data-lcx=note]");
        if (n && n.parentNode) n.parentNode.removeChild(n);
      },

      // ── Join ─────────────────────────────────────────────────────────────────

      _drawJoin: function (c) {
        var self = this, j = this._join;
        c.appendChild(el("div", "lcx-hdr", "Join a constellation"));
        c.appendChild(el("label", "lcx-label", "Address or link", { "for": "lcx-address" }));
        var inp = el("input", "lcx-input", null, { type: "text", id: "lcx-address", "data-lcx": "address", placeholder: "example.com/c/garden", autocomplete: "off", spellcheck: "false" });
        inp.value = j.text || "";
        inp.addEventListener("input", function () {
          j.text = inp.value;
          // what was looked up belongs to the address that was typed then: a changed address has not been looked up
          if (j.found || self._note) { j.found = null; self._note = null; self._drawContentKeepFocus(inp); }
        });
        inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); self._doLookup(); } });
        c.appendChild(inp);

        var f = j.found;
        if (f) {
          var card = el("div", "lcx-found", null, { "data-lcx": "found" });
          card.appendChild(el("div", "lcx-found-n", f.name));
          card.appendChild(el("div", "lcx-found-a", f.address));
          var facts = el("div", "lcx-facts");
          var fact = function (icon, text, lcx) { var d = el("div", null, null, { "data-lcx": lcx }); d.appendChild(ico(icon)); d.appendChild(el("span", null, text)); facts.appendChild(d); };
          fact("group", f.members + (f.members === 1 ? " member" : " members"), "fact-members");
          fact(f.join === "open" ? "public" : "person_add", f.join === "open" ? "Anyone may join" : "Only people the owner adds can join", "fact-join");
          if (f.sealed) fact("lock", "Private" + (f.join === "open" ? ": you can read it after an owner or an admin gives you its key" : ""), "fact-private");
          else fact("visibility", "Not private", "fact-private");
          card.appendChild(facts);
          var foundActs = el("div", "lcx-actions");
          // A constellation that is not private can be looked at before it is joined (its postcards are in the clear): the lounge opens on it, and Join is there too.
          if (!f.sealed) foundActs.appendChild(this._btn("Open", "small", "open-found", function () { self._doOpenLounge(f.address); }, { "aria-label": "Open " + f.address }));
          if (f.join !== "open") {
            // Somebody an owner has ALREADY added has no way in through Join (it is not open), so a plain way to put the address on the list is here: the shell asks
            // its question first, adds nothing to the host, and the list then says where the person stands (a constellation one is not in reads "Not made for you").
            card.appendChild(el("div", "lcx-found-note", "Ask an owner or an admin to add you. They can add you from their own window. If one already has, put it on your list so you can see its keys.", { "data-lcx": "invite-only" }));
            foundActs.appendChild(this._btn("Add to my list", "small", "addlist", function () { self._doAddToList(f.address); }));
          }
          if (foundActs.childNodes.length) card.appendChild(foundActs);
          c.appendChild(card);
          if (f.join === "open") {
            var jr = el("div", "lcx-submit");
            jr.appendChild(this._btn("Join", "solid", "join", function () { self._doJoin(f.address); }));
            jr.appendChild(el("span", "lcx-status", "You will be asked once before you join."));
            c.appendChild(jr);
          }
        } else {
          var row = el("div", "lcx-submit");
          row.appendChild(this._btn("Look up", "", "lookup", function () { self._doLookup(); }));
          if (!(this._note && this._note.kind === "error")) row.appendChild(el("span", "lcx-status", j.looking ? "Looking it up ..." : "Looks the address up. Nothing is joined yet.", { "data-lcx": "lookup-status" }));
          c.appendChild(row);
        }
        var note = this._noteEl(false);
        if (note) c.appendChild(note);
        this._drawFind(c);
      },

      // Looking through a host's list: the hosts the person holds a name on, a part of a name, and what that host lists (only what owners chose to list).
      // The results are the host's word (the shell reads them strictly); Choose puts one's address in the field above and looks it up.
      _drawFind: function (c) {
        var self = this, fd = this._join.find, hosts = this._hosts;
        c.appendChild(el("div", "lcx-sep"));
        c.appendChild(el("div", "lcx-sub", "Or look through a host's list"));
        c.appendChild(el("div", "lcx-hint", "Shows the constellations on a host whose owners chose to be listed there. A constellation is not listed unless its owner says so."));
        if (!hosts.length) { c.appendChild(el("div", "lcx-hint", "You need a name on a host to look through its list.", { "data-lcx": "find-nohost" })); return; }
        if (!fd.host || hosts.indexOf(fd.host) < 0) fd.host = hosts[0];
        // a changed host or text is a new search: what was found belongs to the one that was made
        var fresh = function () { fd.seq++; fd.loading = false; fd.results = []; fd.next = null; fd.searched = null; fd.error = null; };
        c.appendChild(el("div", "lcx-label", "Host", { id: "lcx-find-host-label" }));
        c.appendChild(this._hostDrop(fd, "lcx-find-host-label", "find-host", fresh));
        c.appendChild(el("label", "lcx-label", "Part of a name (leave empty to see everything listed)", { "for": "lcx-find-q" }));
        var row = el("div", "lcx-findrow");
        var q = el("input", "lcx-input", null, { type: "text", id: "lcx-find-q", "data-lcx": "find-q", placeholder: "for example garden", autocomplete: "off", spellcheck: "false", maxlength: "64" });
        q.value = fd.q || "";
        q.addEventListener("input", function () {
          fd.q = q.value;
          if (fd.searched || fd.error || fd.loading) { fresh(); self._drawContentKeepFocus(q, "find-q"); }
        });
        q.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); self._doFind(false); } });
        row.appendChild(q);
        row.appendChild(this._btn("Search", "", "find", function () { self._doFind(false); }));
        c.appendChild(row);
        if (fd.loading) c.appendChild(el("div", "lcx-status", "Searching ...", { "data-lcx": "find-status" }));
        if (fd.error) c.appendChild(el("div", "lcx-note error", fd.error, { "data-lcx": "find-error", role: "alert" }));
        if (fd.searched && !fd.results.length && !fd.error) {
          c.appendChild(el("div", "lcx-hint", "Nothing is listed on " + fd.searched.host + (fd.searched.q ? " with that in its name." : ".") + " An owner has to choose to list a constellation.", { "data-lcx": "find-none" }));
        }
        fd.results.forEach(function (r) {
          var hit = el("div", "lcx-hit", null, { "data-lcx": "hit", "data-address": r.address });
          var body = el("div", "lcx-hit-body");
          body.appendChild(el("div", "lcx-hit-n", r.name, { "data-lcx": "hit-name" }));
          body.appendChild(el("div", "lcx-hit-s", [r.members + (r.members === 1 ? " member" : " members"), r.join === "open" ? "Anyone may join" : "Only people the owner adds", r.sealed ? "Private" : "Not private"].join(" · "), { "data-lcx": "hit-facts" }));
          hit.appendChild(body);
          hit.appendChild(self._btn("Choose", "small", "hit-choose", function () { self._doPick(r.address); }, { "aria-label": "Choose " + r.address }));
          c.appendChild(hit);
        });
        if (fd.next) c.appendChild(this._btn("Show more", "small plain", "find-more", function () { self._doFind(true); }));
      },

      // Draws the pane again and puts the caret back where it was in the field being typed in.
      _drawContentKeepFocus: function (inp, which) {
        var s = inp.selectionStart, e = inp.selectionEnd;
        which = which || "address";
        this._focusNext = which === "find-q" ? "find" : which === "host-input" ? "host" : "address";
        this._drawContent();
        var n = this._content.querySelector("[data-lcx=" + which + "]");
        if (n && s != null) { try { n.setSelectionRange(s, e); } catch (x) { /* not a text field: nothing to restore */ } }
      },

      // ── Host ─────────────────────────────────────────────────────────────────

      _hostWords: function (host, policy) {
        return policy === "open" ? "Anybody may be given a name on " + host + "."
          : policy === "approval" ? "New people wait until the people who run " + host + " say yes."
          : "Nobody new is given a name on " + host + ".";
      },

      _dateWords: function (iso) {
        var t = Date.parse(iso), d = new Date(t);
        if (isNaN(t)) return "";
        return ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][d.getMonth()] + " " + d.getDate();
      },

      // What was typed as a host, in the form the shell expects: a pasted link's scheme and trailing slash are dropped (the shell checks the rest).
      _hostTyped: function () {
        return String(this._host.text || "").trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/\/+$/, "");
      },

      // A host that is typed again is a new question: what the last one said belongs to the host it was asked of.
      _clearHostResult: function () {
        var h = this._host;
        h.host = null; h.me = null; h.requests = null; h.code = ""; h.keyChanged = null;
        h.status = null; h.names = null; h.admins = null; h.cx = null; h.copies = null; h.section = "requests"; h.addText = "";
      },

      // The hosts this device knows of (no network), offered under the field; they are only a help, any host may be typed.
      _readKnown: function () {
        var self = this;
        if (!lively.identity.localIdentity.isAvailable()) return;
        lively.identity.localIdentity.hostKnown(function (err, list) {
          if (!err && Array.isArray(list)) self._host.known = list.filter(function (x) { return typeof x === "string"; }).slice(0, 12);
          self._fillKnown();
        });
      },

      _fillKnown: function () {
        var self = this, n = this._knownEl, h = this._host;
        if (!n || !n.parentNode) return;
        n.innerHTML = "";
        if (!h.known.length) return;
        n.appendChild(el("span", "lcx-chips-l", "Known:"));
        h.known.forEach(function (host) {
          var b = el("button", "lcx-btn small plain", host, { type: "button", "data-lcx": "host-known-option", "aria-label": "Use " + host });
          b.addEventListener("click", function () { h.text = host; self._clearHostResult(); self._note = null; self._focusNext = "host"; self._drawContent(); });
          n.appendChild(b);
        });
      },

      _drawHost: function (c) {
        var self = this, h = this._host;
        // Once the person is shown to run the host, the two explaining hints are not drawn: they are what a first visit needs, and here they push the sections
        // below the fold of a small window.
        var running = !!(h.me && h.host && h.me.role);
        c.appendChild(el("div", "lcx-hdr", "Run a host", { "data-lcx": "host-header" }));
        if (!running) c.appendChild(el("div", "lcx-hint", "A host is a server running keo-server. If you start one, or help run one, you look after it here. You do not need a name on a host to run it."));
        c.appendChild(el("label", "lcx-label", "Host", { "for": "lcx-host-input" }));
        var row = el("div", "lcx-hostrow");
        var inp = el("input", "lcx-input", null, { type: "text", id: "lcx-host-input", "data-lcx": "host-input", placeholder: "example.com", autocomplete: "off", spellcheck: "false", maxlength: "253" });
        inp.value = h.text || "";
        inp.addEventListener("input", function () {
          h.text = inp.value;
          if (h.me || self._note) { self._clearHostResult(); self._note = null; self._drawContentKeepFocus(inp, "host-input"); }
        });
        inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); self._doHostLook(); } });
        row.appendChild(inp);
        row.appendChild(this._btn("Look", "", "host-look", function () { self._doHostLook(); }));
        c.appendChild(row);
        this._knownEl = el("div", "lcx-chips", null, { "data-lcx": "host-known" });
        c.appendChild(this._knownEl);
        this._fillKnown();
        if (!running) c.appendChild(el("div", "lcx-hint", "Looking asks the host whether you run it. You are asked once before anything is sent, then for your passkey, to show that host who you are. Nothing is changed by looking."));
        // For a host the person runs, what the last act said is drawn above the section it belongs to (a long list would put it out of sight at the top).
        var inSection = running;
        var note = this._noteEl(false);
        if (note && !inSection) c.appendChild(note);
        if (h.keyChanged && !running && this._hostTyped() === h.keyChanged) {
          c.appendChild(el("div", "lcx-hint", "This device remembers another key for this host. Forget it only if you know the host was reset or lost its key: otherwise somebody else may be answering in its place.", { "data-lcx": "host-forget-hint" }));
          c.appendChild(this._btn("Forget this host's key", "small", "host-forget", function () { self._doHostForget(h.keyChanged); }));
        }
        if (h.me && h.host) this._drawHostCard(c);
      },

      _drawHostCard: function (c) {
        var self = this, h = this._host, me = h.me, host = h.host;
        var card = el("div", "lcx-found", null, { "data-lcx": "host-card", "data-host": host });
        var head = el("div", "lcx-found-h");
        head.appendChild(el("div", "lcx-found-n", host, { "data-lcx": "host-name" }));
        if (me.role) head.appendChild(el("span", "lcx-badge", me.role === "owner" ? "Owner" : "Admin", { "data-lcx": "host-role" }));
        card.appendChild(head);

        if (!me.role && me.claimable) {
          card.appendChild(el("div", "lcx-found-note", "This host has no owner yet. Whoever types the one-time code it printed on its console becomes the owner, and decides who is let in and who else helps run it.", { "data-lcx": "host-claimable" }));
          card.appendChild(el("label", "lcx-label", "One-time code", { "for": "lcx-host-code", style: "display:block; margin-top:12px" }));
          var code = el("input", "lcx-input", null, { type: "text", id: "lcx-host-code", "data-lcx": "host-code", placeholder: "ABCDE-12345-FGHJK-MNPQR", autocomplete: "off", spellcheck: "false", maxlength: "64" });
          code.value = h.code || "";
          code.addEventListener("input", function () { h.code = code.value; });
          code.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); self._doHostClaim(); } });
          card.appendChild(code);
          var sub = el("div", "lcx-submit");
          sub.appendChild(this._btn("Become the owner", "solid", "host-claim", function () { self._doHostClaim(); }));
          sub.appendChild(el("span", "lcx-status", "You will be asked once before anything is sent."));
          card.appendChild(sub);
          c.appendChild(card);
          return;
        }
        if (!me.role) {
          card.appendChild(el("div", "lcx-found-note", "You do not run this host. Only the people who run it can look after it here. If you should, ask its owner to add you.", { "data-lcx": "host-notadmin" }));
          c.appendChild(card);
          return;
        }

        card.appendChild(el("div", "lcx-label", "How it takes in new names", { style: "margin-top:12px" }));
        var seg = el("div", "lcx-segrow", null, { role: "group", "aria-label": "How " + host + " takes in new names" });
        [["open", "Open"], ["approval", "Needs approval"], ["closed", "Closed"]].forEach(function (p) {
          var on = me.registration === p[0];
          var b = el("button", "lcx-pill" + (on ? " active" : ""), p[1], { type: "button", "data-lcx": "policy-" + p[0], "aria-pressed": on ? "true" : "false" });
          if (self._busy) b.disabled = true;
          b.addEventListener("click", function () { self._doHostPolicy(p[0]); });
          seg.appendChild(b);
        });
        card.appendChild(seg);
        card.appendChild(el("div", "lcx-found-note", this._hostWords(host, me.registration), { "data-lcx": "policy-words", style: "margin-top:0" }));
        var counts = this._statusWords();
        if (counts) card.appendChild(el("div", "lcx-found-note", counts, { "data-lcx": "host-status", style: "margin-top:8px" }));
        c.appendChild(card);
        this._drawHostSections(c);
      },

      // The counts the host gave (read once the requests are in), as one line; nothing until they are there.
      _statusWords: function () {
        var s = this._host.status;
        if (!s) return "";
        var n = function (k, one, many) { return k + " " + (k === 1 ? one : many); };
        var parts = [n(s.names.active, "name in use", "names in use"), s.admins === 1 ? "1 person runs it" : s.admins + " people run it", n(s.waiting, "request waiting", "requests waiting"),
          n(s.constellations, "constellation", "constellations") + " (" + s.listed + " listed)", n(s.copies, "copy kept", "copies kept") + (s.stopped ? " (" + s.stopped + " stopped)" : "")];
        return parts.join(" · ");
      },

      // The pills that choose what is shown under the card, then the note of the last act, then the section itself.
      _drawHostSections: function (c) {
        var self = this, h = this._host, s = h.status, sec = h.section || "requests";
        var defs = [["requests", "Requests", s ? s.waiting : null], ["webids", "WebIDs", s ? s.names.active : null], ["admins", "Admins", s ? s.admins : null],
          ["cx", "Constellations", s ? s.constellations : null], ["copies", "Copies", s ? s.copies : null]];
        var seg = el("div", "lcx-segrow lcx-sections", null, { role: "group", "aria-label": "What to look at on " + h.host });
        defs.forEach(function (d) {
          var on = sec === d[0];
          var b = el("button", "lcx-pill" + (on ? " active" : ""), d[1] + (d[2] !== null ? " · " + d[2] : ""), { type: "button", "data-lcx": "section-" + d[0], "aria-pressed": on ? "true" : "false" });
          if (self._busy) b.disabled = true;
          b.addEventListener("click", function () { self._doHostSection(d[0]); });
          seg.appendChild(b);
        });
        c.appendChild(seg);
        var note = this._noteEl(false);
        if (note) c.appendChild(note);
        if (sec === "webids") this._drawHostNames(c);
        else if (sec === "admins") this._drawHostAdmins(c);
        else if (sec === "cx") this._drawHostCx(c);
        else if (sec === "copies") this._drawHostCopies(c);
        else this._drawHostRequests(c);
      },

      // A section's own title line: an icon, the title, a count, and Refresh (which reads the first page again).
      _hostSecHead: function (c, key, icon, rgbc, title, count) {
        var self = this;
        var head = el("div", "lcx-sec");
        head.appendChild(ico(icon, rgb(rgbc)));
        head.appendChild(el("span", "lcx-sec-title", title, { "data-lcx": key + "-title" }));
        head.appendChild(el("span", "lcx-sec-count", count, { "data-lcx": key + "-count" }));
        head.appendChild(this._btn("Refresh", "small plain", key + "-refresh", function () { self._doHostLoadSection(key === "names" ? "webids" : key, false); }));
        c.appendChild(head);
      },

      _hostMore: function (c, key, text, again) {
        c.appendChild(el("div", "lcx-more")).appendChild(this._btn(text, "small plain", key + "-more", again));
      },

      // ── WebIDs: the names the host has given out (a name once given is never given to somebody else) ──
      _drawHostNames: function (c) {
        var self = this, h = this._host, nm = h.names, host = h.host;
        this._hostSecHead(c, "names", "alternate_email", [70, 100, 150], "WebIDs on " + host, nm ? "· " + nm.entries.length + (nm.next ? " so far" : "") : "");
        if (!nm) { c.appendChild(el("div", "lcx-hint", "Reading the names ...", { "data-lcx": "names-reading" })); return; }
        if (!nm.entries.length) { c.appendChild(el("div", "lcx-hint", "No name has been given out on " + host + " yet.", { "data-lcx": "names-none" })); return; }
        c.appendChild(el("div", "lcx-hint", "A name that was given back, or moved to another host, is never given to somebody else.", { "data-lcx": "names-hint" }));
        var short = function (did) { return lively.identity.localIdentity.shortDid(did); };
        nm.entries.forEach(function (r) {
          var card = el("div", "lcx-card" + (r.status === "active" ? "" : " grey"), null, { "data-lcx": "name", "data-name": r.name, "data-status": r.status });
          var top = el("div", "lcx-card-head");
          top.appendChild(el("span", "lcx-card-name", r.name + "@" + host, { "data-lcx": "name-name" }));
          top.appendChild(el("span", "lcx-card-addr", short(r.target) + (self._dateWords(r.time) ? " · " + self._dateWords(r.time) : ""), { "data-lcx": "name-who" }));
          card.appendChild(top);
          var meta = r.status === "active" ? { icon: "check_circle", rgb: [46, 125, 50], text: "In use" }
            : r.status === "released" ? { icon: "undo", rgb: [110, 110, 120], text: "Given back" }
            : { icon: "moved_location", rgb: [110, 110, 120], text: "Moved to another host" };
          var st = el("div", "lcx-card-state", null, { "data-lcx": "name-state" });
          st.style.color = rgb(meta.rgb);
          st.appendChild(ico(meta.icon));
          st.appendChild(document.createTextNode(meta.text));
          card.appendChild(st);
          c.appendChild(card);
        });
        if (nm.next) this._hostMore(c, "names", "Show more", function () { self._doHostLoadSection("webids", true); });
      },

      // ── Admins: the people who run the host. The owner adds and takes off; another admin only reads. ──
      _drawHostAdmins: function (c) {
        var self = this, h = this._host, ad = h.admins, host = h.host, owner = !!(h.me && h.me.role === "owner");
        this._hostSecHead(c, "admins", "admin_panel_settings", [103, 58, 183], "People who run " + host, ad ? "· " + ad.admins.length : "");
        if (owner) {
          c.appendChild(el("label", "lcx-label", "Add somebody", { "for": "lcx-admin-add" }));
          var row = el("div", "lcx-addrow");
          var inp = el("input", "lcx-input", null, { type: "text", id: "lcx-admin-add", "data-lcx": "admin-input", placeholder: "a name on " + host + ", or an identity (did:...)", autocomplete: "off", spellcheck: "false", maxlength: "200" });
          inp.value = h.addText || "";
          inp.addEventListener("input", function () { h.addText = inp.value; });
          inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); self._doHostAdd(); } });
          row.appendChild(inp);
          row.appendChild(this._btn("Add", "solid", "admin-add", function () { self._doHostAdd(); }));
          c.appendChild(row);
        } else {
          c.appendChild(el("div", "lcx-hint", "Only the owner can change who runs this host.", { "data-lcx": "admins-readonly" }));
        }
        if (!ad) { c.appendChild(el("div", "lcx-hint", "Reading the list ...", { "data-lcx": "admins-reading" })); return; }
        var short = function (did) { return lively.identity.localIdentity.shortDid(did); };
        ad.admins.forEach(function (r) {
          var card = el("div", "lcx-card", null, { "data-lcx": "admin", "data-role": r.role, "data-who": short(r.target) });
          var top = el("div", "lcx-card-head");
          top.appendChild(el("span", "lcx-card-name", short(r.target), { "data-lcx": "admin-who" }));
          top.appendChild(el("span", "lcx-badge", r.role === "owner" ? "Owner" : "Admin", { "data-lcx": "admin-role" }));
          if (self._dateWords(r.added)) top.appendChild(el("span", "lcx-card-addr", "since " + self._dateWords(r.added), { "data-lcx": "admin-since" }));
          card.appendChild(top);
          if (owner && r.role !== "owner") {
            var acts = el("div", "lcx-actions");
            acts.appendChild(self._btn("Take off", "small plain", "admin-remove", function () { self._doHostRemove(r); }, { "aria-label": "Stop " + short(r.target) + " helping run " + host }));
            card.appendChild(acts);
          }
          c.appendChild(card);
        });
      },

      // ── Constellations: the ones this host is home for. A private one shows its name and that it is private, and nothing more. ──
      _drawHostCx: function (c) {
        var self = this, h = this._host, cx = h.cx, host = h.host;
        this._hostSecHead(c, "cx", "hub", [103, 58, 183], "Constellations on " + host, cx ? "· " + cx.total + " in all" : "");
        if (!cx) { c.appendChild(el("div", "lcx-hint", "Reading the constellations ...", { "data-lcx": "cx-reading" })); return; }
        if (!cx.entries.length) { c.appendChild(el("div", "lcx-hint", "No constellation was made on " + host + " yet.", { "data-lcx": "cx-none" })); return; }
        c.appendChild(el("div", "lcx-hint", "You can take a constellation off this host's list, so nobody finds it by searching. Its people and its posts are not touched, and its owner cannot list it again until you allow it.", { "data-lcx": "cx-hint" }));
        cx.entries.forEach(function (r) {
          var card = el("div", "lcx-card" + (r.listed ? "" : " grey"), null, { "data-lcx": "cx", "data-name": r.name, "data-listed": r.listed ? "yes" : "no", "data-delisted": r.delisted ? "yes" : "no" });
          var top = el("div", "lcx-card-head");
          top.appendChild(el("span", "lcx-card-name", r.name, { "data-lcx": "cx-name" }));
          if (r.sealed) top.appendChild(el("span", "lcx-badge", "Private", { "data-lcx": "cx-private" }));
          else top.appendChild(el("span", "lcx-card-addr", r.members + (r.members === 1 ? " person" : " people") + " · " + (r.join === "open" ? "anyone can join" : "invitation only"), { "data-lcx": "cx-facts" }));
          card.appendChild(top);
          var meta = r.delisted ? { icon: "block", rgb: [170, 110, 10], text: "Taken off the list: its owner cannot list it again until you allow it" }
            : r.listed ? { icon: "visibility", rgb: [46, 125, 50], text: "On the list" }
            : { icon: "visibility_off", rgb: [110, 110, 120], text: "Not on the list" };
          var st = el("div", "lcx-card-state", null, { "data-lcx": "cx-state" });
          st.style.color = rgb(meta.rgb);
          st.appendChild(ico(meta.icon));
          st.appendChild(document.createTextNode(meta.text));
          card.appendChild(st);
          if (r.listed || r.delisted) {
            var acts = el("div", "lcx-actions");
            if (r.delisted) acts.appendChild(self._btn("Allow it", "small solid", "cx-relist", function () { self._doHostRelist(r.name); }, { "aria-label": "Let the owner of " + r.name + " list it again" }));
            else acts.appendChild(self._btn("Take off the list", "small plain", "cx-unlist", function () { self._doHostUnlist(r.name); }, { "aria-label": "Take " + r.name + " off the list" }));
            card.appendChild(acts);
          }
          c.appendChild(card);
        });
        if (cx.next) this._hostMore(c, "cx", "Show more", function () { self._doHostLoadSection("cx", true); });
      },

      // ── Copies: what this host keeps of constellations whose home is another host. To look at only. ──
      _drawHostCopies: function (c) {
        var self = this, h = this._host, cp = h.copies, host = h.host;
        this._hostSecHead(c, "copies", "content_copy", [70, 100, 150], "Copies kept on " + host, cp ? "· " + cp.total + " in all" : "");
        if (!cp) { c.appendChild(el("div", "lcx-hint", "Reading the copies ...", { "data-lcx": "copies-reading" })); return; }
        if (!cp.entries.length && !cp.stopped.length) { c.appendChild(el("div", "lcx-hint", host + " keeps no copy of another host's constellation.", { "data-lcx": "copies-none" })); return; }
        c.appendChild(el("div", "lcx-hint", "These are constellations whose home is another host. This host keeps a copy of each. They can only be looked at here.", { "data-lcx": "copies-hint" }));
        var one = function (r) {
          var card = el("div", "lcx-card", null, { "data-lcx": "copy", "data-copy": r.host + "/" + r.name, "data-stopped": r.stopped ? "yes" : "no" });
          var top = el("div", "lcx-card-head");
          top.appendChild(el("span", "lcx-card-name", r.name, { "data-lcx": "copy-name" }));
          top.appendChild(el("span", "lcx-card-addr", "home: " + r.host + " · " + r.members + (r.members === 1 ? " person" : " people") + " · entry " + r.seq, { "data-lcx": "copy-facts" }));
          card.appendChild(top);
          if (r.stopped) {
            var st = el("div", "lcx-card-state", null, { "data-lcx": "copy-state" });
            st.style.color = rgb([200, 40, 60]);
            st.appendChild(ico("error"));
            st.appendChild(document.createTextNode("Stopped: its home host showed two different histories"));
            card.appendChild(st);
            card.appendChild(el("div", "lcx-card-text", "This host no longer follows it. It is cleared at the host's own console, which keeps the proof of the two histories.", { "data-lcx": "copy-text" }));
          }
          c.appendChild(card);
        };
        cp.stopped.forEach(one);
        if (cp.stoppedCount > cp.stopped.length) c.appendChild(el("div", "lcx-hint", "And " + (cp.stoppedCount - cp.stopped.length) + " more stopped copies that are not listed here.", { "data-lcx": "copies-more-stopped" }));
        cp.entries.forEach(one);
        if (cp.next) this._hostMore(c, "copies", "Show more", function () { self._doHostLoadSection("copies", true); });
      },

      _drawHostRequests: function (c) {
        var self = this, h = this._host, rq = h.requests, host = h.host;
        var rows = rq ? rq.requests.slice().sort(function (a, b) { return (a.status === "pending" ? 0 : 1) - (b.status === "pending" ? 0 : 1); }) : [];
        var waiting = rows.filter(function (r) { return r.status === "pending"; }).length;
        var head = el("div", "lcx-sec");
        head.appendChild(ico("how_to_reg", "rgb(170,110,10)"));
        head.appendChild(el("span", "lcx-sec-title", "Requests for a webID", { "data-lcx": "requests-title" }));
        head.appendChild(el("span", "lcx-sec-count", rq ? "· " + waiting + " waiting" + (rq.total > waiting ? " · " + rq.total + " in all" : "") : "", { "data-lcx": "requests-count" }));
        head.appendChild(this._btn("Refresh", "small plain", "requests-refresh", function () { self._doHostRequests(); }));
        c.appendChild(head);
        if (!rq) { c.appendChild(el("div", "lcx-hint", "Reading the requests ...", { "data-lcx": "requests-reading" })); return; }
        if (!rows.length) { c.appendChild(el("div", "lcx-hint", "Nobody has asked for a webID on " + host + " yet.", { "data-lcx": "requests-none" })); return; }
        var short = function (did) { return lively.identity.localIdentity.shortDid(did); };
        rows.forEach(function (r) {
          var card = el("div", "lcx-card" + (r.status === "pending" ? "" : " grey"), null, { "data-lcx": "request", "data-name": r.name, "data-status": r.status });
          var top = el("div", "lcx-card-head");
          top.appendChild(el("span", "lcx-card-name", r.name, { "data-lcx": "request-name" }));
          top.appendChild(el("span", "lcx-card-addr", short(r.target) + (self._dateWords(r.time) ? " · " + self._dateWords(r.time) : ""), { "data-lcx": "request-who" }));
          card.appendChild(top);
          var meta = r.status === "pending" ? { icon: "hourglass_empty", rgb: [170, 110, 10], text: "Waiting for your answer" }
            : r.status === "approved" ? { icon: "check_circle", rgb: [46, 125, 50], text: "Said yes: they can claim it by asking again" }
            : { icon: "block", rgb: [110, 110, 120], text: "Turned down" };
          var st = el("div", "lcx-card-state", null, { "data-lcx": "request-state" });
          st.style.color = rgb(meta.rgb);
          st.appendChild(ico(meta.icon));
          st.appendChild(document.createTextNode(meta.text));
          card.appendChild(st);
          if (r.status === "pending") {
            var acts = el("div", "lcx-actions");
            acts.appendChild(self._btn("Say yes", "small solid", "request-yes", function () { self._doHostDecide(r, true); }, { "aria-label": "Say yes to the name " + r.name }));
            acts.appendChild(self._btn("Turn down", "small plain", "request-no", function () { self._doHostDecide(r, false); }, { "aria-label": "Turn down the name " + r.name }));
            card.appendChild(acts);
          }
          c.appendChild(card);
        });
      },
    },

    "acts", {

      // How a refusal reads: the person saying No to the shell's question is not an error, it is just that nothing happened.
      _noteFor: function (err) {
        var msg = String((err && err.message) || err || "That did not work.");
        if (/not confirmed/i.test(msg)) return { kind: "info", text: msg + " Nothing was sent." };
        return { kind: "error", text: msg };
      },

      // A write came back and the person goes back to the list: what it says, then read the shell again (what it holds is the truth). A `problem` (the
      // constellation was made but its key was not, or it could not be put on the list) is shown as the sentence it is, not as success.
      _wrote: function (okText, problem) {
        this._busy = false;
        this._view = "list";
        this._friends = null;
        this._listing = null;
        this._note = problem ? { kind: "error", text: okText + " " + problem } : { kind: "ok", text: okText };
        this._draw();
        this.load();
      },

      // A refusal or a "No": the person stays where they are, with what they typed, and reads the sentence.
      _stay: function (err) {
        this._busy = false;
        this._note = this._noteFor(err);
        this._draw();
      },

      _asking: function () {
        this._busy = true;
        this._note = { kind: "busy", text: "Waiting for you: keo asks a question first." };
        this._draw();
      },

      // Taking one off the list asks nothing: nothing is sent anywhere, and the keys already on this device stay.
      _doRemove: function (address) {
        var self = this;
        if (self._busy || !address) return;
        self._busy = true;
        lively.identity.localIdentity.cxRemove(address, function (err) {
          if (err) { self._stay(err); return; }
          self._busy = false;
          self._note = { kind: "ok", text: address + " is off your list. The keys this device already holds stay on it." };
          self.load();
        });
      },

      _doCreate: function () {
        var self = this, mk = this._make, kind = KINDS[mk.kind];
        if (self._busy) return;
        var name = String(mk.name || "").trim();
        if (!name) { self._note = { kind: "error", text: "Type a name for the constellation." }; self._drawContent(); return; }
        if (!mk.host) { self._note = { kind: "error", text: "Choose a host: you need a name on a host to make a constellation." }; self._drawContent(); return; }
        self._asking();
        lively.identity.localIdentity.cxCreate({ name: name, host: mk.host, join: kind.join, sealed: kind.sealed, history: kind.sealed && !!mk.history }, function (err, res) {
          if (err) { self._stay(err); return; }
          mk.name = "";
          self._wrote(res.address + " is made, and you are its owner." + (res.sealed && res.keyed ? " Its first key is made." : ""), res.problem);
        });
      },

      // Look up: what the host says about the address typed. Nothing is joined and nothing is kept.
      _doLookup: function () {
        var self = this, j = this._join;
        if (self._busy || j.looking) return;
        j.found = null;
        j.looking = true;
        self._note = null;
        self._drawContent();
        lively.identity.localIdentity.cxLookup(j.text, function (err, res) {
          j.looking = false;
          if (err) { self._note = self._noteFor(err); self._drawContent(); return; }
          j.found = res;
          self._note = null;
          self._drawContent();
        });
      },

      // Searching a host's list: one page (the first, or the next one after what is shown). Nothing is asked of the person and nothing is kept; an answer that
      // arrives after the host or the text was changed belongs to a search that is gone and is dropped.
      _doFind: function (more) {
        var self = this, fd = this._join.find;
        if (self._busy || fd.loading) return;
        if (more && !(fd.next && fd.searched)) return;
        if (!fd.host) { fd.error = "Choose a host."; self._drawContent(); return; }
        var host = more ? fd.searched.host : fd.host, text = more ? fd.searched.q : String(fd.q || "").trim(), after = more ? fd.next : undefined;
        if (!more) { fd.results = []; fd.next = null; fd.searched = null; }
        var mine = ++fd.seq;
        fd.loading = true;
        fd.error = null;
        self._drawContent();
        lively.identity.localIdentity.cxSearch(host, text, after, function (err, res) {
          if (fd.seq !== mine) return;
          fd.loading = false;
          if (err) { fd.error = String((err && err.message) || err || "That did not work."); self._drawContent(); return; }
          fd.results = more ? fd.results.concat(res.entries || []) : (res.entries || []);
          fd.next = res.next || null;
          fd.searched = { host: res.host, q: res.q };
          self._drawContent();
        });
      },

      // Choose: the address goes into the field and is looked up, as if it had been typed, so Join and "Add to my list" are the same steps from here.
      _doPick: function (address) {
        var self = this, j = this._join;
        if (self._busy || j.looking || !address) return;
        j.text = address;
        j.found = null;
        self._note = null;
        self._doLookup();
        if (self._content) self._content.scrollTop = 0;
      },

      // Puts an address on the list without joining anything (for a constellation an owner already added the person to). The shell asks its question first.
      _doAddToList: function (address) {
        var self = this;
        if (self._busy || !address) return;
        self._asking();
        lively.identity.localIdentity.cxAdd(address, function (err, res) {
          if (err) { self._stay(err); return; }
          self._join.text = "";
          self._join.found = null;
          self._wrote(res && res.added === false ? (res.address || address) + " is on your list already."
            : (res && res.address ? res.address : address) + " is on your list. Its state is read below.");
        });
      },

      _doJoin: function (address) {
        var self = this;
        if (self._busy || !address) return;
        self._asking();
        lively.identity.localIdentity.cxJoin(address, function (err, res) {
          if (err) { self._stay(err); return; }
          self._join.text = "";
          self._join.found = null;
          if (res.already) { self._wrote("You are already in " + res.address + "; it is on your list.", res.problem); return; }
          self._wrote("You joined " + res.address + "." + (res.sealed ? " It is private: you can read it after an owner or an admin gives you its key." : ""), res.problem);
        });
      },

      // Gives out the key the log says is due: the shell asks its question, then the passkey (at most once for the host).
      _doGive: function (address) {
        var self = this;
        if (self._busy || !address) return;
        self._asking();
        lively.identity.localIdentity.cxKeychange(address, function (err, res) {
          if (err) { self._busy = false; self._note = self._noteFor(err); self._draw(); self.load(); return; }
          if (res && res.due === false) { self._wrote("No key was due in " + address + "."); return; }
          self._wrote("The key of " + address + " is given to " + res.people + (res.people === 1 ? " person." : " people."));
        });
      },

      // "Open" on a row whose keys are open here, on a row that is not private, and on a found constellation that is not private: the lounge, a world of its own, as a
      // page of the wiki is. The shell checks the address is on the list (or, if it is not, that the host says it is not private) and, if it moves the world, this
      // window goes with the world it was in; a refusal comes back as a sentence in the note.
      _doOpenLounge: function (address) {
        var self = this;
        if (self._busy || !address) return;
        lively.identity.localIdentity.loungeGo(address, function (err) {
          if (err) { self._note = self._noteFor(err); self._drawContent(); }
        });
      },

      // "Open" on a cluster's row: the cluster's own window (RoomView in its local mode: its chat, and a call), not the lounge, which is the page of a constellation. The shell asks
      // first (LocalIdentity cxRoomOpen): it names what the cluster is and has and says that opening turns nothing on. A "no" opens nothing and is said as information; whatever the
      // shell refuses (a cluster that is not on the list, nobody signed in) comes back in its words. This window stays where it is; the cluster's window opens beside it.
      _doOpenCluster: function (address) {
        var self = this;
        if (self._busy || self._opening || !address) return;
        self._opening = true;
        lively.identity.localIdentity.cxRoomOpen(address, function (err) {
          self._opening = false;
          if (err) { self._note = self._noteFor(err); self._drawContent(); return; }
          self._note = null;
          self._drawContent();
          lively.require("lively.identity.RoomView").toRun(function () { lively.identity.RoomView.openLocal(address, {}); });
        });
      },

      // "Listing" on a row the person owns: reads (one plain GET, nothing asked of the person) whether the host lists it, and shows a box under the row that says so and
      // offers the other way. A second press closes the box.
      _doListingMenu: function (address) {
        var self = this;
        if (self._busy || !address) return;
        if (self._listing && self._listing.address === address) { self._listing = null; self._drawContent(); return; }
        self._friends = null;
        lively.identity.localIdentity.cxListing(address, undefined, function (err, res) {
          if (err) { self._note = self._noteFor(err); self._listing = null; self._drawContent(); return; }
          self._note = null;
          self._listing = { address: address, listed: !!(res && res.listed) };
          self._drawContent();
        });
      },

      // List it or take it off the list: the shell asks its question first, then signs the request; what comes back is the host's answer, which the shell has checked.
      _doListingSet: function (address, listed) {
        var self = this;
        if (self._busy || !address) return;
        self._listing = null;
        self._asking();
        lively.identity.localIdentity.cxListing(address, listed, function (err, res) {
          if (err) { self._stay(err); return; }
          self._wrote(res && res.listed ? res.address + " is listed on its host. Anyone who searches that host's list can find it." : res.address + " is off its host's list. People who know its address can still reach it.");
        });
      },

      // "Add a friend" on a row: the friends the person has added, listed under the row; choosing one asks the shell, which puts its own question.
      _doInviteMenu: function (address) {
        var self = this;
        if (self._busy || !address) return;
        if (self._friends && self._friends.address === address) { self._friends = null; self._drawContent(); return; }
        self._listing = null;
        lively.identity.localIdentity.friendList(function (err, list) {
          if (err) { self._note = { kind: "error", text: "Could not read your friends: " + (err.message || err) }; self._drawContent(); return; }
          var friends = (list || []).filter(function (f) { return f && f.did; }).slice(0, 20);
          if (!friends.length) { self._note = { kind: "info", text: "You have no friends added yet. Add one in the Friends window first; only a friend can be added here." }; self._drawContent(); return; }
          self._note = null;
          self._friends = { address: address, list: friends };
          self._drawContent();
        });
      },

      _doInvite: function (address, did, name) {
        var self = this;
        if (self._busy) return;
        self._friends = null;
        self._asking();
        lively.identity.localIdentity.cxInvite(address, did, function (err, res) {
          if (err) { self._stay(err); return; }
          self._wrote((res.name || name || "They") + " is in " + res.address + "." + (res.sealed ? " Give the key so they can read it." : ""));
        });
      },

      // Opening the keys that wait: the shell asks the question, then the passkey once, and answers with what was opened and the screen as that run
      // found it. A sentence for each thing that did not open is shown as it comes.
      _doApprove: function () {
        var self = this;
        if (self._busy) return;
        self._busy = true;
        self._note = { kind: "busy", text: "Waiting for you: keo asks a question first, then your passkey." };
        self._draw();
        lively.identity.localIdentity.cxApprove(function (err, res) {
          self._busy = false;
          if (err) {
            self._note = self._noteFor(err);
            self._draw();
            self.load();
            return;
          }
          var s = (res && res.summary) || { opened: 0, followed: 0, problems: [] };
          var n = (s.opened || 0) + (s.followed || 0);
          var said = n ? "Opened " + n + (n === 1 ? " key." : " keys.") : "No key was opened.";
          if (s.problems && s.problems.length) self._note = { kind: "error", text: said + " " + s.problems.join(" ") };
          else self._note = { kind: "ok", text: said };
          if (res && res.view) { self._take(res.view); self._draw(); } else self.load();
        });
      },

      // ── Host: asking the host (the shell puts its question first, then the passkey) ──────────────────────────

      // Look: asks whether the person runs the host. A host the person runs then has its requests read (no new question: the passkey was just given).
      _doHostLook: function () {
        var self = this;
        if (self._busy) return;
        var host = self._hostTyped();
        if (!host) { self._note = { kind: "error", text: "Type the host." }; self._drawContent(); return; }
        self._clearHostResult();
        self._hostLoad(host, false);
      },

      _hostLoad: function (host, keepNote) {
        var self = this, h = this._host;
        self._busy = true;
        if (!keepNote) self._note = { kind: "busy", text: "Asking " + host + " ... keo may ask you a question first." };
        h.requests = null;
        self._drawContent();
        lively.identity.localIdentity.hostAdmin("me", host, {}, function (err, res) {
          self._busy = false;
          // The host now shows another key than this device pinned (it was reset, or it is not the host it was): the one way on is to forget the old key, offered under the note.
          if (err) { if (err.name === "HostKeyChanged" && self._hostTyped() === host) h.keyChanged = host; self._note = self._noteFor(err); self._draw(); return; }
          if (self._hostTyped() !== host) { self._drawContent(); return; }     // another host was typed meanwhile: that answer is not about it
          h.host = host;
          h.me = res;
          if (!keepNote) self._note = null;
          if (res && res.role) self._doHostRequests(); else self._drawContent();
        });
      },

      // Forget the key this device pinned for a host that was reset. The shell puts its question first (what goes, and that the next key will be believed) and sends nothing
      // to the host; afterwards the person presses Look again, which pins whatever the host now shows. A Cancel keeps the button, so the person may think again.
      _doHostForget: function (host) {
        var self = this, h = this._host;
        if (self._busy || !host) return;
        self._busy = true;
        self._note = { kind: "busy", text: "Waiting for you: keo asks a question first." };
        self._drawContent();
        lively.identity.localIdentity.hostForget(host, function (err) {
          self._busy = false;
          if (err) { self._note = self._noteFor(err); self._drawContent(); return; }
          h.keyChanged = null;
          self._note = { kind: "ok", text: "This device forgot what it kept for " + host + ". Press Look to ask it again." };
          self._drawContent();
        });
      },

      // The requests for a webID (a read: asks nothing of the person while the session holds a certificate for the host).
      _doHostRequests: function () {
        var self = this, h = this._host, host = h.host;
        if (self._busy || !host || !h.me || !h.me.role) return;
        self._busy = true;
        self._drawContent();
        lively.identity.localIdentity.hostAdmin("requests", host, {}, function (err, res) {
          self._busy = false;
          if (h.host !== host) { self._drawContent(); return; }
          if (err) { self._note = self._noteFor(err); self._draw(); return; }
          h.requests = res;
          if (h.me && res && res.registration) h.me.registration = res.registration;
          self._drawContent();
          self._doHostStatus();
        });
      },

      // The host's counts, for the line in the card and the numbers on the pills. A read that asks nothing (the session holds a certificate by now) and does not hold the
      // window up: it is not "busy", so a button pressed meanwhile still works. If it fails the line and the numbers are simply not there; nothing here depends on them.
      _doHostStatus: function () {
        var self = this, h = this._host, host = h.host;
        if (!host || !h.me || !h.me.role) return;
        lively.identity.localIdentity.hostAdmin("status", host, {}, function (err, res) {
          if (err || !res || h.host !== host) return;
          h.status = res;
          self._drawContent();
        });
      },

      // One read of the host for a section: the window is busy while it runs, the answer goes to `take`, and a refusal is said in the host's words.
      _hostRead: function (op, fields, take) {
        var self = this, h = this._host, host = h.host;
        if (self._busy || !host || !h.me || !h.me.role) return;
        self._busy = true;
        self._drawContent();
        lively.identity.localIdentity.hostAdmin(op, host, fields || {}, function (err, res) {
          self._busy = false;
          if (h.host !== host) { self._drawContent(); return; }
          if (err) { self._note = self._noteFor(err); self._draw(); return; }
          take(res);
          self._drawContent();
        });
      },

      // A pill: show that section, and read it the first time it is opened.
      _doHostSection: function (key) {
        var h = this._host;
        if (this._busy) return;
        h.section = key;
        this._note = null;
        this._drawContent();
        var have = key === "requests" ? h.requests : key === "webids" ? h.names : key === "admins" ? h.admins : key === "cx" ? h.cx : h.copies;
        if (!have) this._doHostLoadSection(key, false);
      },

      // Reads a section's first page (`more` false: what is held is replaced) or the page after what is held (`more` true: it is added to the end).
      _doHostLoadSection: function (key, more) {
        var h = this._host, page = function (held) { var f = { limit: 50 }; if (more && held && held.next) f.after = held.next; return f; };
        if (key === "requests") { this._doHostRequests(); return; }
        if (key === "webids") {
          this._hostRead("names", page(h.names), function (res) { h.names = { entries: (more && h.names ? h.names.entries : []).concat(res.entries), next: res.next }; });
        } else if (key === "admins") {
          this._hostRead("admins", {}, function (res) { h.admins = { admins: res.admins }; });
        } else if (key === "cx") {
          this._hostRead("constellations", page(h.cx), function (res) { h.cx = { entries: (more && h.cx ? h.cx.entries : []).concat(res.entries), next: res.next, total: res.total }; });
        } else if (key === "copies") {
          this._hostRead("copies", page(h.copies), function (res) {
            // the stopped ones come with the first page only; a later page keeps those already held
            h.copies = { entries: (more && h.copies ? h.copies.entries : []).concat(res.entries), stopped: more && h.copies ? h.copies.stopped : res.stopped, stoppedCount: res.stoppedCount, total: res.total, next: res.next };
          });
        }
      },

      // What the owner typed to add: an identity (did:...) or a name on this host (a "name@host" for this same host is read as the name). Shaped as the shell expects.
      _adminWho: function (text) {
        var t = String(text || "").trim(), host = this._host.host;
        if (!t) return { error: "Type a name on " + host + ", or an identity." };
        if (/^did:/i.test(t)) return { fields: { target: t } };
        t = t.toLowerCase().replace(/^@/, "");
        var at = t.indexOf("@");
        if (at >= 0) {
          if (t.slice(at + 1) !== host) return { error: "That is a name on another host. Type the name as it is on " + host + ", or the identity." };
          t = t.slice(0, at);
        }
        return { fields: { name: t } };
      },

      _doHostAdd: function () {
        var self = this, h = this._host, host = h.host;
        if (self._busy || !host || !h.me || h.me.role !== "owner") return;
        var w = self._adminWho(h.addText);
        if (w.error) { self._note = { kind: "error", text: w.error }; self._drawContent(); return; }
        self._asking();
        lively.identity.localIdentity.hostAdmin("add", host, w.fields, function (err, res) {
          if (err) { self._stay(err); return; }
          self._busy = false;
          h.addText = "";
          var who = lively.identity.localIdentity.shortDid(res.target);
          self._note = { kind: "ok", text: res.role === "owner" ? who + " is the owner of " + host + "." : who + " now helps run " + host + "." };
          h.admins = null;
          self._draw();
          self._doHostLoadSection("admins", false);
          self._doHostStatus();
        });
      },

      _doHostRemove: function (r) {
        var self = this, h = this._host, host = h.host;
        if (self._busy || !host || !r || !h.me || h.me.role !== "owner") return;
        self._asking();
        lively.identity.localIdentity.hostAdmin("remove", host, { target: r.target }, function (err, res) {
          if (err) { self._stay(err); return; }
          self._busy = false;
          self._note = { kind: "ok", text: lively.identity.localIdentity.shortDid(res.target) + " no longer helps run " + host + "." };
          h.admins = null;
          self._draw();
          self._doHostLoadSection("admins", false);
          self._doHostStatus();
        });
      },

      // Take a constellation off this host's list / let its owner list it again. The row held is changed in place (what the host answered says what it now is).
      _doHostUnlist: function (name) {
        var self = this, h = this._host, host = h.host;
        if (self._busy || !host || !name || !h.me || !h.me.role) return;
        self._asking();
        lively.identity.localIdentity.hostAdmin("unlist", host, { name: name }, function (err, res) {
          if (err) { self._stay(err); return; }
          self._busy = false;
          ((h.cx && h.cx.entries) || []).forEach(function (r) { if (r.name === res.name) { r.listed = false; r.delisted = true; } });
          self._note = { kind: "ok", text: name + " is off the list of " + host + ". Its owner cannot list it again until you allow it." };
          self._draw();
          self._doHostStatus();
        });
      },

      _doHostRelist: function (name) {
        var self = this, h = this._host, host = h.host;
        if (self._busy || !host || !name || !h.me || !h.me.role) return;
        self._asking();
        lively.identity.localIdentity.hostAdmin("relist", host, { name: name }, function (err, res) {
          if (err) { self._stay(err); return; }
          self._busy = false;
          ((h.cx && h.cx.entries) || []).forEach(function (r) { if (r.name === res.name) r.delisted = false; });
          self._note = { kind: "ok", text: "The owner of " + name + " may list it on " + host + " again. It is not on the list until they do." };
          self._draw();
          self._doHostStatus();
        });
      },

      _doHostClaim: function () {
        var self = this, h = this._host, host = h.host;
        if (self._busy || !host) return;
        var code = String(h.code || "").trim();
        if (!code) { self._note = { kind: "error", text: "Type the one-time code the host printed." }; self._drawContent(); return; }
        self._asking();
        lively.identity.localIdentity.hostAdmin("claim", host, { code: code }, function (err) {
          if (err) { self._stay(err); return; }
          self._busy = false;
          h.code = "";
          self._note = { kind: "ok", text: "You are the owner of " + host + "." };
          self._hostLoad(host, true);
        });
      },

      _doHostPolicy: function (policy) {
        var self = this, h = this._host, host = h.host;
        if (self._busy || !host || !h.me || h.me.registration === policy) return;
        self._asking();
        lively.identity.localIdentity.hostAdmin("policy", host, { policy: policy }, function (err, res) {
          if (err) { self._stay(err); return; }
          self._busy = false;
          if (h.me && h.host === host) { h.me.registration = res.registration; if (h.requests) h.requests.registration = res.registration; }
          // (the lit pill and the card's own sentence already say it; a second line repeating it was noise)
          self._note = null;
          self._draw();
        });
      },

      _doHostDecide: function (r, accept) {
        var self = this, h = this._host, host = h.host;
        if (self._busy || !host || !r) return;
        self._asking();
        lively.identity.localIdentity.hostAdmin("decide", host, { target: r.target, name: r.name, accept: accept }, function (err) {
          if (err) { self._stay(err); return; }
          self._busy = false;
          var who = lively.identity.localIdentity.shortDid(r.target);
          self._note = { kind: "ok", text: accept ? "You said yes to " + who + " for the name " + r.name + ". They can claim it by asking again." : "You turned down " + who + " for the name " + r.name + "." };
          self._draw();
          self._doHostRequests();
        });
      },
    }

    ); // end subclass

    Object.extend(ConstellationsClass, {
      // One window: a second request brings the open one forward and reads again. `opts.approve` is the toast's "Approve": once the window has
      // drawn what the shell says, and only if keys still wait, it does what its own Approve button does (the shell asks its question first, the
      // passkey comes only after that, and only from this click).
      open: function (opts) {
        var W = 480, H = 560;
        var world = lively.morphic.World.current();
        var win = world.submorphs.filter(function (m) { return m.name === "LocalConstellationsWindow"; })[0];
        var morph = win && win.targetMorph && win.targetMorph._isLocalConstellations ? win.targetMorph : null;
        if (!morph) {
          if (win) win.remove();
          morph = new lively.identity.LocalConstellations(lively.rect(0, 0, W, H));
          morph.setName("LocalConstellations");
          morph.openInWindow({ title: "Constellations", pos: world.visibleBounds().center().subPt(lively.pt(W / 2, H / 2)) });
          win = morph.getWindow();
          win.setName("LocalConstellationsWindow");
          _ensureChromeCss();
          win.addStyleClassName("lcx-chrome");
        }
        morph._note = null;
        morph._go("list");
        win.comeForward();
        morph.load(opts && opts.approve ? function () { if (morph._notice && !morph._busy) morph._doApprove(); } : null);
        return morph;
      },
      // The window a morph belongs to (kept from the older window, whose buttons sat a few levels down).
      windowOf: function (morph) {
        var m = morph;
        while (m) { if (m._isLocalConstellations) return m; m = m.owner; }
        return null;
      },
    });

  }); // end of module
