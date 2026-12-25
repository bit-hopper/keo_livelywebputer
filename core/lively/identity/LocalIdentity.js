/**
 * lively.identity.LocalIdentity
 *
 * World-side client for keo's LOCAL identities: an identity made on the user's own device, with no server and no handle
 * (livelykeo.md 7 and 9.4l). The work happens in the shell page of the keo package (keo-lab/keo-world-ext-src/keo-identity.js),
 * which owns the passkey, the account secret and the keys; this module only asks it, over the keo bridge
 * (window.keo.call, keo-bridge.js), and gets plain data back. No key material ever reaches the world.
 *
 * isAvailable() is true only inside the keo package (the bridge exists and is not the standalone stand-in). On a normal
 * server-backed page it is false, and the dialogs keep using the server flow.
 *
 * What an identity summary looks like (what create/list/rename/signIn resolve to):
 *   { did, label, createdAt, rpId, authorityKeys, notRecoverable }
 *   - did            did:keo:<z32 discovery key>:<b64url hash of the inception>  (see shortDid for a display form)
 *   - label          the user's own name for it on this device; changeable with rename(), never leaves the device
 *   - notRecoverable true until a second credential on another rpId is enrolled (a first-run account may have none)
 * There is no handle on a local identity: a host grants one later, when the user registers with it.
 *
 * Async convention: thenDo(err, result) throughout, matching the rest of lively.identity.
 *
 * Dependencies: none (talks to window.keo).
 */

module("lively.identity.LocalIdentity")
  .requires()
  .toRun(function () {

    // Passkey prompts wait on a person; create asks for two of them in a row.
    var CEREMONY_TIMEOUT_MS = 300000;

    Object.subclass("lively.identity.LocalIdentity", {

      // True when the shell can be reached. Not just "window.keo exists": the standalone stand-in has no shell behind it.
      isAvailable: function isAvailable() {
        return !!(window.keo && !window.keo.standalone && typeof window.keo.call === "function");
      },

      // options.backup: what to do about the first backup copy: "folder" (the folder chosen with backupPick), "download", or nothing. The answer's `backup`
      // says what happened: { mode, saved, folder, name, error }.
      create: function create(label, thenDo, options) {
        this._run("identity.create", { label: label, backup: options && options.backup }, CEREMONY_TIMEOUT_MS, thenDo);
      },

      // The folder the backup goes to. { folder, lost }: `folder` is the chosen folder's NAME when it can be written now, `lost` the name of one chosen earlier that
      // needs the person's OK again; both null when none was chosen. Asks nothing of the person.
      backupState: function backupState(thenDo) {
        this._run("backup.state", {}, 30000, thenDo);
      },

      // Chooses the folder. The shell puts its own question first and then the browser's chooser; a person can take their time, so the wait is as long as a passkey's.
      // Answers { folder } (a name, never a path or a handle) or an error whose message is a sentence.
      backupPick: function backupPick(thenDo) {
        this._run("backup.pick", {}, CEREMONY_TIMEOUT_MS, thenDo);
      },

      // Whether a backup copy of the signed-in identity is owed, for the notice above the presence panel. Reads what the shell knows and asks nothing of the person or the
      // authenticator: { show, text, needsOk, folder }. `show` is true only when a folder is chosen and a copy is owed (a device was linked since the last copy, or no copy is
      // there yet); `text` is the shell's sentence for it, `needsOk` that the browser wants the person's OK to write to the folder again, `folder` its NAME. Never a path, a handle
      // or a DID.
      backupNotice: function backupNotice(thenDo) {
        this._run("backup.notice", {}, 30000, thenDo);
      },

      // Back up now: the shell puts its own question to the person (naming the folder, and saying so when the browser will first ask for the OK to write there again) and after a
      // "yes" writes one more copy, even when nothing changed. Answers { folder, name, events } or an error whose message is a sentence (a "no" too). The ceremony's timeout applies.
      backupNow: function backupNow(thenDo) {
        this._run("backup.now", {}, CEREMONY_TIMEOUT_MS, thenDo);
      },

      // ─── the Backup tab of the Settings window (kernel BackupTab) ──────────────────────────────────────────────────────────────────────────────────────
      // All of them are about the identity that is signed in. The world gets sentences, times, counts, a folder NAME and the names of this identity's own copy files; never a handle,
      // a path, a DID or a file's contents. None asks the passkey.
      // What the tab draws: { kind, folder, lastCopy, count, more, copies: [{ name, at, dayOnly, bytes }], text, downloadedAt }. kind is "none" (no folder chosen), "needsOk"
      // (the browser wants the person's OK to use the folder again), "unreachable" (the folder cannot be reached), "owed" (a copy is owed; `text` is the shell's sentence) or "ok".
      backupOverview: function backupOverview(thenDo) {
        this._run("backup.overview", {}, 30000, thenDo);
      },
      // The shell asks its own question, then the browser for its OK to use the folder again. Answers { folder, lost }.
      backupAllow: function backupAllow(thenDo) {
        this._run("backup.allow", {}, CEREMONY_TIMEOUT_MS, thenDo);
      },
      // One of this identity's copies in the folder, to the browser's downloads (after the shell's question). Answers { name, folder }.
      backupDownload: function backupDownload(name, thenDo) {
        this._run("backup.download", { name: name }, CEREMONY_TIMEOUT_MS, thenDo);
      },
      // A fresh backup file made now, to the browser's downloads (after the shell's question; no folder is needed). Answers { name }.
      backupFile: function backupFile(thenDo) {
        this._run("backup.file", {}, CEREMONY_TIMEOUT_MS, thenDo);
      },

      // ─── the Quantum-safe keys section of the Settings window's Security tab (kernel PqKeysSection) ───────────────────────────────────────────────────
      // About the identity that is signed in. The world gets words, key versions and yes or no; never a DID, a key, an event or a certificate.
      // What the section draws: { show, hasKeys, version, mailVersion, act, prompts, severalPasskeys, allUsed, thisDeviceCanSign }. `show` is false while the build has the switch
      // off (nothing is drawn then). `act` is what a press does: "publishBoth", "publish", "rotate" or null; `prompts` is how many times the passkey will be asked. Asks nothing.
      pqState: function pqState(thenDo) {
        this._run("pq.state", {}, 30000, thenDo);
      },
      // The shell's question, then the passkey 3 or 4 times. Answers { version, mailVersion, certRenewed, signInAgain, certWhy } or an error whose message is a sentence (a "no" too).
      pqPublish: function pqPublish(thenDo) {
        this._run("pq.publish", {}, CEREMONY_TIMEOUT_MS, thenDo);
      },
      // The shell's question, then the passkey 3 times. Answers { version, certRenewed, signInAgain, certWhy } or an error whose message is a sentence.
      pqRotate: function pqRotate(thenDo) {
        this._run("pq.rotate", {}, CEREMONY_TIMEOUT_MS, thenDo);
      },

      // ─── bringing an identity back from a backup (kernel RestoreDialog; shell/keo-restore.js) ───────────────────────────────────────────────────────────
      // The shell keeps the files it read and hands the world opaque ids; the world never holds a file's text or a DID.
      // source "folder" or "file": the shell's question, then the browser's chooser. Answers { source, folder, file, groups: [{ label, copies: [{ id, madeAt, events, bytes, name }] }],
      // refused: [{ name, error }], more }.
      restorePick: function restorePick(source, thenDo) {
        this._run("restore.pick", { source: source }, CEREMONY_TIMEOUT_MS, thenDo);
      },
      // What one copy is, before anything is asked of the passkey: { label, createdAt, madeAt, events, alreadyHere, problem, words (a list of eight), folder }.
      restorePreview: function restorePreview(id, thenDo) {
        this._run("restore.preview", { id: id }, 30000, thenDo);
      },
      // The shell's question, then the passkey ONCE. Answers { label, events, folder, adopted }. Does not sign in.
      restoreRun: function restoreRun(id, thenDo) {
        this._run("restore.run", { id: id }, CEREMONY_TIMEOUT_MS, thenDo);
      },
      // Lets the shell let go of the files it read (the person went back or closed the window).
      restoreForget: function restoreForget(thenDo) {
        this._run("restore.forget", {}, 30000, thenDo || function () {});
      },

      list: function list(thenDo) {
        this._run("identity.list", {}, 30000, thenDo);
      },

      rename: function rename(did, label, thenDo) {
        this._run("identity.rename", { did: did, label: label }, 30000, thenDo);
      },

      // Removes the identity from this device only; the passkey itself stays in the authenticator.
      remove: function remove(did, thenDo) {
        this._run("identity.remove", { did: did }, 30000, thenDo);
      },

      // Unlock with the passkey. Resolves to the identity summary plus assertionOrigin / secretNonExtractable.
      signIn: function signIn(did, thenDo) {
        this._run("identity.signIn", { did: did }, CEREMONY_TIMEOUT_MS, thenDo);
      },

      // The public part of the shell's session { did, label, issuedAt, exp, cert }, or null when nobody is signed in.
      session: function session(thenDo) {
        this._run("session.current", {}, 30000, thenDo);
      },

      // Ends the session. The shell then shows its sign-in screen again, so the world does not outlive the call.
      signOut: function signOut(thenDo) {
        this._run("session.signOut", {}, 30000, thenDo);
      },

      // Moves to another page for the signed-in identity: "homestar", "blank", or "world" with a saved world's name. "enter" lets
      // the shell choose, as it does after a sign-in: the world saved last, else the home page.
      go: function go(kind, name, thenDo) {
        this._run("world.go", { kind: kind, name: name }, 120000, thenDo || function () {});
      },

      // ─── linking a webputer to an identity (shell/keo-enroll.js) ──────────────────
      // Asks the shell to put its own dialog in front of the person; the world can only ASK, naming a side, and never sees the
      // words, the codes or the passkey prompt (a hostile world must not be able to fill the dialog in or approve it). Not for
      // anything that has to run without a person present.
      //   enrollOpen("old")  the identity signed in here is to be linked to another webputer (needs someone signed in)
      //   enrollOpen("new")  this webputer has no identity and asks for one to be linked to it
      // thenDo(err): the shell refuses with a sentence when one is already open, was closed a moment ago, or nobody is signed in.
      enrollOpen: function enrollOpen(mode, thenDo) { this._run("enroll.open", { mode: mode }, 30000, thenDo || function () {}); },

      // ─── moving the identity's data to another webputer (shell/keo-transfer.js) ────────
      // Asks the shell for its dialog, in which the person saves the signed-in identity's saved worlds and library as a file, or adds
      // such a file made on another webputer for the same identity. The world can only ASK: it never sees the file, what is in it or
      // what was added. thenDo(err): refused with a sentence when one is open, was closed a moment ago, or nobody is signed in.
      transferOpen: function transferOpen(thenDo) { this._run("transfer.open", {}, 30000, thenDo || function () {}); },

      // ─── the worlds saved on this device (shell/keo-worlds.js) ──────────────────
      // All of it is the signed-in identity's own; the shell keeps the worlds encrypted and does the searching, so nothing here
      // sees a key. A name that is taken is refused by the shell (rename, duplicate, and go("blank", name)).
      //   worldList()                -> [{ name, savedAt, createdAt, bytes, tags, note, template, last }], newest first (template: the
      //                                 preset a world was started from, or null)
      //   worldSearch(query)         -> { hits: [{ ...the same, score, where: ["name"|"tags"|"note"|"text"], snippet }], skipped }
      //                                 every word has to be found (any order), "quoted phrases"; skipped counts records that
      //                                 could not be read
      //   worldRename(from, to), worldDuplicate(from, to), worldMeta(name, tags, note), worldRemove(name)
      //                              tags is a list (or comma-separated text), note is text; a field left undefined stays as it is
      //   goNew(name, template)      a new world under that name, optionally from a preset ("shop", "inventory", "gallery", "books",
      //                              "game", "music", "diary"); the shell refuses a name that is taken, and the world is in the
      //                              library as soon as it is up. Restarts the world frame.
      // A change tells the page ("keo-worlds-changed" on window) so the lists that copy the library (the world menu) read it again.
      goNew: function goNew(name, template, thenDo) {
        this._run("world.go", { kind: "blank", name: name, template: template || undefined }, 120000, thenDo || function () {});
      },
      worldList: function worldList(thenDo) { this._run("world.list", {}, 30000, thenDo); },
      worldSearch: function worldSearch(query, thenDo) { this._run("world.search", { query: query }, 60000, thenDo); },
      worldRename: function worldRename(from, to, thenDo) { this._runChange("world.rename", { from: from, to: to }, thenDo); },
      worldDuplicate: function worldDuplicate(from, to, thenDo) { this._runChange("world.duplicate", { from: from, to: to }, thenDo); },
      worldMeta: function worldMeta(name, tags, note, thenDo) { this._runChange("world.meta", { name: name, tags: tags, note: note }, thenDo); },
      worldRemove: function worldRemove(name, thenDo) { this._runChange("world.remove", { name: name }, thenDo); },
      _runChange: function _runChange(op, args, thenDo) {
        this._run(op, args, 60000, function (err, result) {
          if (!err) { try { window.dispatchEvent(new Event("keo-worlds-changed")); } catch (e) {} }
          if (thenDo) thenDo(err, result);
        });
      },

      // ─── the library objects on this device (shell/keo-library.js) ─────────────────
      // What the runtime's apps (Books, Music, Gallery) keep as small objects, when there is no host to keep them. FileCrypto calls
      // these in place of the host's /@<handle>/<objId> routes while the session is local; nothing else should.
      //   libGet(objId)        -> the stored document, or null when this identity has none under that id
      //   libPut(objId, doc)   -> true; doc.objId must be objId and doc.did the signed-in identity; the shell stores it as it is
      // Not here: pictures and files (no blob store yet), signatures, a version history, sync.
      libGet: function libGet(objId, thenDo) { this._run("library.get", { objId: objId }, 30000, thenDo); },
      libPut: function libPut(objId, doc, thenDo) { this._run("library.put", { objId: objId, doc: doc }, 30000, thenDo); },
      // Files kept by their hash (a picture): libBlobPut(cid, bytes) -> true (cid must be the base64url SHA-256 of the bytes, which the shell
      // checks; bytes an ArrayBuffer or typed array), libBlobGet(cid) -> an ArrayBuffer or null, libBlobRemove(cid) -> true when one was removed.
      libBlobPut: function libBlobPut(cid, bytes, thenDo) { this._run("library.blobPut", { cid: cid, bytes: bytes }, 120000, thenDo); },
      libBlobGet: function libBlobGet(cid, thenDo) { this._run("library.blobGet", { cid: cid }, 120000, thenDo); },
      libBlobRemove: function libBlobRemove(cid, thenDo) { this._run("library.blobRemove", { cid: cid }, 30000, thenDo); },
      // How much the library's files take and the room the browser says is left for more, in bytes: { files, free, quota, usage }.
      // free, quota and usage are null when the browser does not say. Only the shell can ask the browser (its storage estimate is not
      // available in the world), which is why this is a call and not a read here. For a line on a screen, not for deciding anything.
      libSpace: function libSpace(thenDo) { this._run("library.space", {}, 30000, thenDo); },

      // A read of the music catalogue's search or lookup address, made by the shell (the world's origin is refused by that site; the
      // shell has permission for it and accepts only those two paths). thenDo(err, the parsed JSON).
      catalogGet: function catalogGet(url, thenDo) { this._run("catalog.get", { url: url }, 30000, thenDo); },

      // ─── direct connections to another device (shell/keo-p2p.js) ────────────────
      // Two devices connect by swapping two short codes by hand (paste, or later a QR); no server is involved, so it works
      // between devices that can reach each other directly. peerOffer makes an invitation, the other device takes it with
      // peerAnswer, and its reply goes back through peerFinish. The codes name nobody: WHO is there is proven over the channel
      // and arrives as a "state" event with state "ready" and peer { did, name } (see onPeerEvent). `name` is what this side
      // chooses to show the other (the identity's label never leaves the device on its own); empty means none.
      //   peerOffer(name)               -> { id, code }
      //   peerAnswer(code, name)        -> { id, code }
      //   peerOfferFor(did, name)       -> { id, code }   an invitation FOR one device (a reconnect to a friend): the connection is
      //                                                  closed if the device that answers proves a different identity
      //   peerFinish(id, code)          -> { id }
      //   peerSend(id, file)            -> { fid }   a Blob/File; the other side must agree before a byte moves
      //   peerRespond(id, fid, accept)  -> true      answers an incoming offer
      //   peerCancel(id, fid), peerSave(id, fid) (a received file goes to the browser's download), peerClose(id), peerList()
      peerOffer: function peerOffer(name, thenDo) { this._run("p2p.offer", { name: name }, 60000, thenDo); },
      peerAnswer: function peerAnswer(code, name, thenDo) { this._run("p2p.answer", { code: code, name: name }, 60000, thenDo); },
      peerOfferFor: function peerOfferFor(did, name, thenDo) { this._run("p2p.offer", { name: name, expect: did }, 60000, thenDo); },
      peerFinish: function peerFinish(id, code, thenDo) { this._run("p2p.finish", { id: id, code: code }, 60000, thenDo); },
      peerSend: function peerSend(id, file, thenDo) { this._run("p2p.send", { id: id, file: file }, 60000, thenDo); },
      peerRespond: function peerRespond(id, fid, accept, thenDo) { this._run("p2p.respond", { id: id, fid: fid, accept: !!accept }, 30000, thenDo); },
      peerCancel: function peerCancel(id, fid, thenDo) { this._run("p2p.cancel", { id: id, fid: fid }, 30000, thenDo); },
      peerSave: function peerSave(id, fid, thenDo) { this._run("p2p.save", { id: id, fid: fid }, 30000, thenDo); },
      peerClose: function peerClose(id, thenDo) { this._run("p2p.close", { id: id }, 30000, thenDo || function () {}); },
      peerList: function peerList(thenDo) { this._run("p2p.list", {}, 30000, thenDo); },

      // Events the shell pushes about connections: { type, id, ... } with type "state" (state: invited / connecting / open / ready
      // / closed, peer, why, and friend / added / theirs, see below), "friendship" (friend / added / theirs changed on a ready
      // connection), "incoming", "progress", "received", "saved", "delivered", "declined", "cancelled", "failed" (the file events
      // carry fid, name and dir "in" or "out"). Not queued: ask peerList for the state at hand when a listener starts.
      // Returns a function that stops listening.
      // friend: files, messages and calls work only when it is true, which needs BOTH added (this identity checked the device's
      // eight words and added it) and theirs (the device has told us, on this connection, that it added us).
      onPeerEvent: function onPeerEvent(fn) {
        if (!this.isAvailable() || typeof window.keo.on !== "function") return function () {};
        return window.keo.on("p2p", fn);
      },

      // The person asked, in the toolbar popup, to reconnect to a friend: fn({ did, name }). The shell only says that it was asked (and
      // checked that the device is a friend); the world opens the Connect a device window for it. Not queued: a world that is not up
      // misses it. Returns a function that stops listening.
      onReconnectRequest: function onReconnectRequest(fn) {
        if (!this.isAvailable() || typeof window.keo.on !== "function") return function () {};
        return window.keo.on("reconnect", fn);
      },

      // The person clicked something else in the toolbar popup that opens a window here: fn({ what, did, name }) with what "chat" (the
      // Messages window for a connected friend), "connect" (the Connect a device window) or "signout". The shell has checked the
      // request makes sense (a signed-in session, and for chat a friend with a connection that is ready); the world only draws.
      // Not queued: a world that is not up misses it. Returns a function that stops listening.
      onOpenRequest: function onOpenRequest(fn) {
        if (!this.isAvailable() || typeof window.keo.on !== "function") return function () {};
        return window.keo.on("open", fn);
      },

      // ─── receiving files from a phone (shell/keo-phone.js, the desktop app only) ───────────────────────────────
      // The window (PhoneDialog) starts a small web server in the desktop app, shows its address as a code, and tells the person what is
      // happening. The QUESTION about each batch of files is the shell's own: nothing here answers it. phoneStart resolves { running, urls,
      // qrs (a picture of each address as a data URL), claimed, phone: { who, ip } | null, asking }; phoneStop stops the server.
      // onPhoneEvent(fn): fn({ type }) with type "claimed" (who, ip), "asked" (count, total), "answered" (accepted), "progress" (done, total),
      // "saving" (index, count), "saved" (count, existed, failed, folder), "cancelled", "refused" (reason), "error" (message), "expired",
      // "closed". Never a file name or a byte. Not queued: ask phoneState for what is at hand when a listener starts. Returns a function that
      // stops listening. phoneReady says whether this app can do it at all (learned once, so a menu can be drawn without waiting).
      phoneReady: false,

      checkPhoneAvailable: function checkPhoneAvailable(thenDo) {
        var self = this;
        if (!this.isAvailable()) return thenDo && thenDo(null, false);
        this._run("phone.available", {}, 15000, function (err, yes) {
          self.phoneReady = !err && yes === true;
          thenDo && thenDo(null, self.phoneReady);
        });
      },
      phoneStart: function phoneStart(thenDo) { this._run("phone.start", {}, 60000, thenDo); },
      phoneStop: function phoneStop(thenDo) { this._run("phone.stop", {}, 30000, thenDo || function () {}); },
      phoneState: function phoneState(thenDo) { this._run("phone.state", {}, 30000, thenDo); },
      onPhoneEvent: function onPhoneEvent(fn) {
        if (!this.isAvailable() || typeof window.keo.on !== "function") return function () {};
        return window.keo.on("phone", fn);
      },

      // ─── friends (shell/keo-friend.js, keo-contacts.js) ─────────────────────────
      // Files, messages and calls work only between friends. Two devices become friends when each person has added the other,
      // and adding happens only in a dialog the SHELL draws: the person reads their own eight words to the other and types the
      // eight words they hear back, and the dialog adds the device only if those match the identity that proved itself. The world
      // can only ASK for that dialog, list who was added, read its own words, and ask to remove a friend (the shell asks the
      // person first). It cannot add, answer or hide anything, and it is never given the other device's words.
      //   friendStart(id)    -> true             puts the shell's dialog up for a ready connection
      //   friendList()       -> [{ did, name, at }]   the devices this identity has added
      //   friendWords()      -> [8 words]        this identity's own words (to show, so they can be read out)
      //   friendRemove(did)  -> true             the shell asks first; the device is told and any connection to it ends
      //   onFriendEvent(fn): { type: "friend", kind: "theirs" | "untheirs" | "added" | "removed", peer { did, name } }
      friendStart: function friendStart(id, thenDo) { this._run("friend.start", { id: id }, 30000, thenDo); },
      friendList: function friendList(thenDo) { this._run("friend.list", {}, 30000, thenDo); },
      friendWords: function friendWords(thenDo) { this._run("friend.words", {}, 30000, thenDo); },
      friendRemove: function friendRemove(did, thenDo) { this._run("friend.remove", { did: did }, 120000, thenDo || function () {}); },
      onFriendEvent: function onFriendEvent(fn) {
        if (!this.isAvailable() || typeof window.keo.on !== "function") return function () {};
        return window.keo.on("friend", fn);
      },

      // ─── wiki pages (shell/keo-wikipages.js) ──────────────────────────────────────────────────────────────────
      // A person's wiki pages are kept on this device by the shell, as signed edits in a sealed store. The world only ASKS: the shell builds
      // and signs each edit itself and says what its checks made of it, so the world is never the judge of its own edit, cannot sign
      // anything it chooses, and cannot say who may write a page. All bytes are Yjs updates (a Uint8Array).
      //   wikiList()       -> [{ id, name, owner, mine, versions, pending, updated, created, category, tags, unreadable }]   newest change first; a
      //                       page exists once it has a saved edit. created is the earliest date an edit of it states (null if none), category
      //                       and tags are the page's own (null and []), unreadable says its history could not be read (it is still listed)
      //   wikiSearch(query) -> [{ id, name, owner, mine, category, tags, score, where, snippet }]   the pages that mention the words (every word,
      //                       or "quoted phrase", has to be found; case and accents do not matter), best first, at most fifty. The shell reads the
      //                       page's name, category, tags and TEXT; `where` says which of "name", "tags", "text" matched and `snippet` is a short
      //                       piece of the text around the first match ("" when the text did not match). No page's text is handed over but that.
      //   wikiRead(ref)    -> { id, name, owner, mine, canEdit, heads, state, versions, pending, updated, authors }   a page to READ, with no editing
      //                       session (nothing is held for the reader, so there is nothing to give back). `state` is the page's Yjs update, `canEdit`
      //                       whether this identity may write it, `versions` how many edits it holds, `pending` how many more wait for something
      //                       and are not in the text, `updated` when THIS device last took a change into it (its own clock), `authors` the DIDs
      //                       that wrote an edit. Fails with a sentence for a page this device does not hold.
      //   wikiExport({ id, format }) -> { name, size }   saves the page as a file on the computer: format is "markdown" or "html". The SHELL makes
      //                       the file from the stored page and hands it to the browser's download (this frame may not download, and the world
      //                       must not be able to make a file out of anything it likes); the world is told the file's name and size. At most
      //                       one file a second.
      //   wikiDelete(id)   -> { removed, versions, pending }   takes one of this identity's own pages off this device, with its whole history
      //                       (not undone). The shell refuses a page someone else made. The question to the person is the caller's.
      //   wikiOpen(ref)    -> { session, id, name, owner, mine, isNew, canEdit, clientId, heads, state }
      //                       ref is { name } for this identity's own page (made when first saved) or { id } for any page held here. `state`
      //                       is the page's Yjs update; `clientId` is the number the editor must give its Yjs document (a fresh one at every
      //                       opening): an edit under any other client id is refused.
      //   wikiEdit({ session, n, update }) -> { status, cid, error, saved }   `n` counts the editor's saves; the same n with the same bytes
      //                       gets the earlier answer, so a lost answer can be asked for again. saved is false for anything but a stored edit.
      //   wikiClose(session) -> true
      //   wikiGo(ref)      -> true   moves to the page: the world frame restarts as a world of its own with the page filling it (its reading
      //                       view if the device holds it, the editor for a new name), the way a page of a wiki is on a host (go("world", name)
      //                       does the same for a saved world). ref is { id } for a page
      //                       held here or { name } for this identity's own page. The shell refuses a page of someone else's that it does not
      //                       hold. What the editor has typed and not yet saved is saved first (the bridge's beforeLeave).
      //   wikiIndexGo(opts) -> true   moves to the person's wiki: the world frame restarts as a world of its own with the index of their pages
      //                       filling it (cards, lists, a page opened inside it), as the host's page for a wiki does. opts.id names a page to
      //                       show open in it, opts.newPage asks for the new-page dialog at once (the host's "?new=1").
      //   wikiHere(ref)    -> true   the index says which page it shows ({ id } or { name }, or null for none), so that a refresh comes back to
      //                       it. Only a world that was started as the index may say so.
      wikiList: function wikiList(thenDo) { this._run("wiki.list", {}, 30000, thenDo); },
      wikiSearch: function wikiSearch(query, thenDo) { this._run("wiki.search", { query: String(query) }, 30000, thenDo); },
      // The pages of a wikiList answer whose name holds the words (any case); all of them when there are none. The one rule that the
      // My worlds list and the count My files shows of it both use, so the two cannot disagree. It looks at names only: the shell's
      // world search does not read wiki pages, and the text of pages is searched in the wiki's own window (wikiSearch).
      wikiNameMatches: function wikiNameMatches(pages, query) {
        var needle = String(query || "").toLowerCase();
        return (pages || []).filter(function (p) { return !needle || String(p.name).toLowerCase().indexOf(needle) !== -1; });
      },
      // How many worlds and how many wiki pages My worlds would list for these words (for all of them when there are none), asked
      // from another window to say "also in My worlds". thenDo(err, { worlds, wiki }); `wiki` is null when the pages could not be
      // read (the worlds are still counted); an error is only when the worlds could not be counted. Each call searches every world's
      // text in the shell when there are words, so a caller waits for a pause in typing.
      countWorldsAndWiki: function countWorldsAndWiki(query, thenDo) {
        var self = this, q = String(query || "").trim();
        function withWiki(err, worlds) {
          if (err) return thenDo(err);
          if (typeof self.wikiList !== "function") return thenDo(null, { worlds: worlds, wiki: null });
          self.wikiList(function (wikiErr, pages) {
            thenDo(null, { worlds: worlds, wiki: wikiErr ? null : self.wikiNameMatches(pages, q).length });
          });
        }
        if (q) this.worldSearch(q, function (err, r) { withWiki(err, r && r.hits ? r.hits.length : 0); });
        else this.worldList(function (err, l) { withWiki(err, l ? l.length : 0); });
      },
      wikiIndexGo: function wikiIndexGo(opts, thenDo) {
        var o = opts || {};
        this._run("world.go", { kind: "wikiindex", id: o.id || undefined, newPage: o.newPage === true }, 120000, thenDo || function () {});
      },
      wikiHere: function wikiHere(ref, thenDo) {
        this._run("wiki.here", ref && ref.id ? { id: ref.id } : ref && ref.name ? { name: ref.name } : {}, 30000, thenDo || function () {});
      },
      wikiGo: function wikiGo(ref, thenDo) { this._run("world.go", ref.id ? { kind: "wiki", id: ref.id } : { kind: "wiki", name: ref.name }, 120000, thenDo || function () {}); },
      wikiRead: function wikiRead(ref, thenDo) { this._run("wiki.read", ref.id ? { id: ref.id } : { name: ref.name }, 30000, thenDo); },
      wikiExport: function wikiExport(a, thenDo) { this._run("wiki.export", { id: String(a.id), format: String(a.format) }, 60000, thenDo); },
      wikiDelete: function wikiDelete(id, thenDo) { this._run("wiki.delete", { id: String(id) }, 30000, thenDo); },
      wikiOpen: function wikiOpen(ref, thenDo) { this._run("wiki.open", ref.id ? { id: ref.id } : { name: ref.name }, 30000, thenDo); },
      wikiEdit: function wikiEdit(a, thenDo) { this._run("wiki.edit", { session: a.session, n: a.n, update: a.update }, 60000, thenDo); },
      wikiClose: function wikiClose(session, thenDo) { this._run("wiki.close", { session: session }, 30000, thenDo || function () {}); },

      // ─── the identity's own profile (shell/keo-profile.js) ─────────────────────────────────────────────────────
      // The profile window's data (name, pronouns, bio, picture, banner, links, signs, accounts, orbit) is kept on this device by the shell,
      // sealed under the identity, and nothing is sent anywhere. The shell checks every field and refuses what is not one by name.
      //   profileGet()         -> { payload, visibility, created, updated, stored, nameFromWebName, joined }   `payload` always has every field; the name is
      //                           the webName until a name is written (nameFromWebName says so). Pictures are data: addresses of small images.
      //                           `joined` is when the identity was made on this device (or null).
      //   profileSet(payload)  -> the same, after the save   `payload` names the fields to change; the others stay as they are.
      //   profileEnvelope()    -> the same profile in the shape a host's profile envelope has ({ objId, did, created, record: { payload } }),
      //                           for the windows written for a host (ProfileCard, UserSpace.getProfile) to read without knowing the difference.
      profileGet: function profileGet(thenDo) { this._run("profile.get", {}, 30000, thenDo); },
      // `who` is optional: { field: "anyone" | "friends" | "orbit" | "private" } for the fields whose choice changes. `visibility` in an answer names every field
      // (a field never chosen for is "private"); an older shell sends none, and a window that finds none draws no choice.
      profileSet: function profileSet(payload, thenDo, who) { this._run("profile.set", who ? { payload: payload, who: who } : { payload: payload }, 30000, thenDo); },
      // ─── the identity's own badge row (shell/keo-badges.js) ─────────────────────────────────────────────────────
      // The small tags the home page shows under the name (a place, transit lines, a school, a library, a team), kept on this device by the
      // shell, sealed under the identity. The shell checks the whole list with the rules a host applies and refuses a list that breaks one,
      // naming the badge.
      //   badgesGet()      -> { badges, created, updated, stored }   `badges` is the list in display order (the place, if any, first); each
      //                       badge has its `visibility` (anyone, friends, orbit or private), which is kept but not read on this device yet.
      //   badgesSet(list)  -> the same, after the save   the WHOLE list as it should now be; the shell checks it as a whole.
      badgesGet: function badgesGet(thenDo) { this._run("badges.get", {}, 30000, thenDo); },
      badgesSet: function badgesSet(list, thenDo) { this._run("badges.set", { badges: list }, 30000, thenDo); },
      // ─── webIDs: names a keo-server host keeps for this identity, written name@host (shell/keo-hostclient.js) ───────
      // The shell talks to the host and keeps the host's signed record sealed on this device. The world can only ASK: claiming and leaving
      // each put a question to the person (drawn by the shell, not by this window) and then ask for their passkey, so the timeout is the
      // ceremony's, not a quick call's. No key or certificate ever comes back, only the public summary of a record.
      //   hostRecords()            -> [{ address, host, name, did, status, seq, time, keptAt }]  what this device holds, sorted by address; no network
      //   hostClaim(name, host)    -> the same summary for the new webID, once the host has agreed
      //   hostRelease(address)     -> { address, status: "released", seq }   LEAVES the name (the older word "release" stays in the op and the status
      //                              until the `moved` ending is built): the name is dead for good and only this identity may claim it again
      //   hostMove(address, name, host) -> { address, to, status: "moved", seq, moved }   MOVES a webID to another host: claims `name` (empty = the
      //                              same name) on `host`, then the old host marks the old name moved, pointing at the new address; `moved` is the
      //                              summary of the new webID. One question for both hosts and up to two passkey prompts; if the second host fails
      //                              after the first agreed, the error says the person now holds both
      hostRecords: function hostRecords(thenDo) { this._run("host.records", {}, 30000, thenDo); },
      hostClaim: function hostClaim(name, host, thenDo) { this._run("host.claim", { name: name, host: host }, CEREMONY_TIMEOUT_MS, thenDo); },
      hostRelease: function hostRelease(address, thenDo) { this._run("host.release", { address: address }, CEREMONY_TIMEOUT_MS, thenDo); },
      hostMove: function hostMove(address, name, host, thenDo) { this._run("host.move", { address: address, name: name, host: host }, CEREMONY_TIMEOUT_MS, thenDo); },
      //   hostForget(host)         -> { host, key, names }   makes this device forget the key it pinned for `host` and its records of the names held there
      //                              (key: whether a key was held, names: how many records went). Nothing is sent to the host and no passkey is asked; the
      //                              shell puts a question first that says the next key the host shows will be believed. Only for a host that was reset
      //                              or lost its key: an error whose `name` is "HostKeyChanged" is the cue that offers it.
      hostForget: function hostForget(host, thenDo) { this._run("host.forget", { host: host }, CEREMONY_TIMEOUT_MS, thenDo); },
      // A claim or a move that a host holds for the hosts who run it to say yes to comes back as an ERROR whose `name` is "HostPending" and whose message is the
      // sentence to show: nothing was given, so it is information, never "is yours".
      //
      // ─── publishing the person's page at a webID (shell/shell.js host.publish and host.published; the webIDs window) ───────────────────────────────────
      //   hostPublish(address)     -> { address, seq, live, same, items, left, sent: { pieces, bytes }, confirmed }   the shell's question first (what goes public, by kind and
      //                              size, never a value), then at most the host-certificate prompts (none while the session holds one), then ONE signed page and its pictures in pieces.
      //                              `confirmed` says whether a second plain read of the host showed the page that was sent. A "No" and a host's refusal are errors whose message is a
      //                              sentence. The call can be long (a big picture over a slow link, and the person's own time at the question), so the ceremony's timeout applies; when
      //                              even that runs out the shell goes on, and hostPublished says where it has got to.
      //   hostPublished()          -> [{ address, host, name, seq, live, at, confirmed, sending }]   what THIS DEVICE keeps about the page at each name it holds; no network, no
      //                              question, no passkey. `seq` is null when it never sent one; `live` false means a send was cut short (pressing Publish carries on); `confirmed` is
      //                              true, false or null (unknown); `sending` is null or { step: "statement" | "pieces" | "readback", now: "picture" | "banner" | null, pieces,
      //                              piecesDone, bytes, bytesDone }. It says what this device sent, not what the host serves now.
      hostPublish: function hostPublish(address, thenDo) { this._run("host.publish", { address: address }, CEREMONY_TIMEOUT_MS, thenDo); },
      hostPublished: function hostPublished(thenDo) { this._run("host.published", {}, 30000, thenDo); },
      //
      // ─── running a host: the people who run a keo-server host (shell/shell.js host.registration, host.known, host.admin.*) ───────
      // Nobody needs a name on a host to run it, so none of this is gated on names; the host says no, in its words, to anybody who does not run it.
      //   hostKnown()              -> [host]   the hosts this device already knows of (where a name is held or a constellation is listed); no network
      //   hostRegistration(host)   -> { host, registration: "open" | "approval" | "closed" }   how the host takes in new names: one plain read, no question
      //   hostAdmin(op, host, fields) -> the host's answer, rebuilt by the shell. Each op is one signed request; the shell puts the question first and then the
      //                              passkey (a READ asks only the first time for a host in a session). The ops and their answers:
      //     me                       -> { host, role: null | "admin" | "owner", claimable, registration? }   (registration only when role is not null)
      //     claim { code }           -> { host, role: "owner" }   the one-time code the host printed on its console
      //     policy { policy }        -> { host, registration }    open, approval or closed
      //     requests                 -> { host, registration, total, requests: [{ target, name, status: pending|approved|declined, time }] }   `target` is the asker's identity
      //     decide { target, name, accept } -> { host, target, name, status }
      //     status                   -> { host, registration, names: { active, released, moved }, admins, waiting, constellations, listed, copies, stopped }   counts only
      //     names { after?, limit? } -> { host, entries: [{ name, target, status: active|released|moved, time }], next }   a page of 1 to 100; `after` is the last name of the page before
      //     admins                   -> { host, admins: [{ target, role: admin|owner, added }] }
      //     add { target | name }    -> { host, target, role }   owner only: one of an identity (`target`) or a name held on that host (`name`), not both
      //     remove { target | name } -> { host, target, role: null }   owner only; the owner cannot be removed
      //     constellations { after?, limit? } -> { host, entries: [{ name, members, join, sealed, history, listed, delisted }], next, total }   the ones this host is home for
      //     unlist { name }          -> { host, name, listed: false, delisted: true }   takes it off the host's list and keeps it off until `relist`
      //     relist { name }          -> { host, name, delisted: false }   lets its owner list it again (does not list it)
      //     copies { after?, limit? } -> { host, entries, stopped, stoppedCount, total, next }   what the host keeps of other hosts' constellations; `stopped` (first page only) come first
      //   Every `target` is an identity, never `did`. The Host screen of LocalConstellations.js uses all of these.
      hostKnown: function hostKnown(thenDo) { this._run("host.known", {}, 30000, thenDo); },
      hostRegistration: function hostRegistration(host, thenDo) { this._run("host.registration", { host: host }, 30000, thenDo); },
      hostAdmin: function hostAdmin(op, host, fields, thenDo) {
        var args = { host: host };
        Object.keys(fields || {}).forEach(function (k) { args[k] = fields[k]; });
        this._run("host.admin." + op, args, CEREMONY_TIMEOUT_MS, thenDo);
      },
      // ─── constellations: the groups a person is in on a keo-server host, and the keys of the private ones (shell/keo-cxview.js) ──────
      // The Constellations window asks; the shell reads the hosts and keeps the keys. What comes back is addresses, states and sentences ONLY (never a
      // key, a key change or a copy). Adding puts a question to the person (drawn by the shell), and so does opening keys, which then asks the passkey
      // ONCE, so those two use the ceremony's timeout.
      //   cxList()          -> { rows: [{ address, host, name, state, label, text, waiting, held, added, role, due }], notice: null | { waiting, text }, stopped, checkedAt }
      //                        state is one of approve, give, open, notin, unreachable, missing, plain, trouble, wait, nokeys, unchecked (`give`: the person is an
      //                        owner or an admin and the log needs a key change: `due` is { reason, people }). `role` is the person's own: owner, admin, member or null. Reads each host's log
      //                        (kept for fifteen seconds) and asks for no passkey.
      //   cxNotice()        -> null (nobody signed in) or { notice, checkedAt } from what is known now; reads no host (starts a read when it is old).
      //   cxAdd(address)    -> { added, address }   address = host/c/name, a scheme in front is fine. Adding does not make the person a member.
      //   cxRemove(address) -> { removed, address }   off the list; the keys already held stay on this device.
      //   cxLookup(address) -> { address, host, name, members, join: "open" | "invite", sealed, history }   what the host says about one constellation by name
      //                        (one plain read, nothing asked of the person, nothing kept; the host's own word, not checked). An error whose message is a sentence
      //                        when the host has none of that name or cannot be reached.
      //   cxSearch(host, q, after) -> { host, q, entries: [{ address, name, members, join, sealed, history }], next }   a host's listing: the constellations whose
      //                        owners chose to be found there, by a part of the name (q may be empty: everything listed). One page; `next` is a name to pass as `after`
      //                        for the page after it, or null. The same kind of read as cxLookup (nothing asked of the person, nothing kept, the host's own word).
      //   cxListing(address, listed?) -> { address, listed }   whether the owner has put a constellation in its host's list. Without `listed` it only READS (one plain GET, no question).
      //                        With true or false it asks the person (the shell's own question), then sends the host a signed request to list it or take it off the list; an owner only.
      //   cxApprove()     -> { summary: { opened, followed, problems, stopped }, view }   view is cxList's answer as that run found it.
      cxList: function cxList(thenDo) { this._run("cx.list", {}, 90000, thenDo); },
      cxNotice: function cxNotice(thenDo) { this._run("cx.notice", {}, 30000, thenDo); },
      cxAdd: function cxAdd(address, thenDo) { this._run("cx.add", { address: address }, CEREMONY_TIMEOUT_MS, thenDo); },
      cxRemove: function cxRemove(address, thenDo) { this._run("cx.remove", { address: address }, 30000, thenDo); },
      cxLookup: function cxLookup(address, thenDo) { this._run("cx.lookup", { address: address }, 60000, thenDo); },
      cxSearch: function cxSearch(host, q, after, thenDo) { this._run("cx.search", { host: host, q: q, after: after || undefined }, 60000, thenDo); },
      cxListing: function cxListing(address, listed, thenDo) {
        var a = { address: address }, write = listed === true || listed === false;
        if (write) a.listed = listed;
        this._run("cx.listing", a, write ? CEREMONY_TIMEOUT_MS : 60000, thenDo);
      },
      cxApprove: function cxApprove(thenDo) { this._run("cx.approve", {}, CEREMONY_TIMEOUT_MS, thenDo); },
      // Writing to a constellation. Each puts a question to the person (drawn by the shell) and then, at most once per host and session, asks the passkey, so
      // all four use the ceremony's timeout. What comes back is an address, flags and a sentence: never a key, an id or a DID.
      //   cxCreate({ name, host, join: "open" | "invite", sealed, history }) -> { address, sealed, keyed, problem }
      //                       `keyed` is false for a private one whose first key could not be made (it exists; `problem` says why; cxKeychange makes the key)
      //   cxJoin(address)     -> { address, sealed, already, problem }   a member, as oneself, of an OPEN constellation
      //   cxInvite(address, did) -> { address, name, sealed }   adds a FRIEND (a did from friendList) as a member; an owner or an admin only
      //   cxKeychange(address)   -> { address, due, reason, people }   gives out the key the log says is due (an owner or an admin)
      cxCreate: function cxCreate(args, thenDo) { this._run("cx.create", args || {}, CEREMONY_TIMEOUT_MS, thenDo); },
      cxJoin: function cxJoin(address, thenDo) { this._run("cx.join", { address: address }, CEREMONY_TIMEOUT_MS, thenDo); },
      cxInvite: function cxInvite(address, did, thenDo) { this._run("cx.invite", { address: address, did: did }, CEREMONY_TIMEOUT_MS, thenDo); },
      cxKeychange: function cxKeychange(address, thenDo) { this._run("cx.keychange", { address: address }, CEREMONY_TIMEOUT_MS, thenDo); },
      // Reading the postcards of a private constellation on the person's list (the shell opens them with the keys held on this device; shell/keo-cxfeed.js).
      // Nothing is asked of the person and no passkey is used; the shell contacts only a host that is on the list. `address` is the row's address.
      //   cxFeed(address, { limit, cursor }) -> { postcards: [{ objId, replies, reactions, envelope }], cursor, text, address }   newest first; `reactions` is { star, goose, mine:
      //                        { star, goose } }: how many people hold each and whether this person does (one reaction a person a post; counts only, never who); `envelope` is what PostCardView
      //                        draws (not signed, `local` is true); `cursor` is null at the end; `text` says in words what could not be shown
      //   cxCard(address, id)                -> { postcard: { objId, replies, envelope }, address }   one post
      //   cxReplies(address, id, { limit, cursor }) -> { postcards, cursor, text, address }   the replies to one post, oldest first
      //   loungeGo(address)  moves the world to the constellation's lounge (a world of its own, like the wiki's index); the shell checks the address is on the list
      cxFeed: function cxFeed(address, o, thenDo) { o = o || {}; this._run("cx.feed", { address: address, limit: o.limit, cursor: o.cursor }, 90000, thenDo); },
      cxCard: function cxCard(address, id, thenDo) { this._run("cx.card", { address: address, id: id }, 90000, thenDo); },
      cxReplies: function cxReplies(address, id, o, thenDo) { o = o || {}; this._run("cx.replies", { address: address, id: id, limit: o.limit, cursor: o.cursor }, 90000, thenDo); },
      // The rooms ("clusters") of a constellation, to look at (shell/keo-hostclient.js rooms and keo-cxfeed.js room). Neither changes anything.
      //   cxRooms(address, { mine, after, limit }) -> { address, signed, entries: [{ address, name, members, join, sealed, history, voice, video, ephemeral, archived? }], next }
      //                        `archived: true` is on an entry only in a signed answer, and only for a room the person may restore (an owner or an admin of it): archived rooms are in no other list
      //                        `mine` false or left out lists the rooms anybody may see: plain reads, nothing asked of the person. `mine: true` asks the host, in the person's
      //                        name, for the private ones they may see too: the shell puts a question first only while no certificate for that host is held, and the passkey
      //                        follows that, so it uses the ceremony's timeout. `next` is where the next page starts (null at the end).
      //   cxRoom(address)                    -> { address, parent, join, sealed, voice, video, ephemeral, look, lookState: "none" | "open" | "wait" | "broken", why?, manage, archived? }
      //                        `archived: true` only when the room is archived (read-only: nobody may post, join or call in it)
      //                        `manage` is whether the person is an owner or an admin of this room (a screen offers the settings gear only then; the shell refuses anybody else)
      //                        one room's settings and look, read from its own log; a private room's look is opened with the key this device holds ("wait" when it holds none)
      cxRooms: function cxRooms(address, o, thenDo) { o = o || {}; this._run("cx.rooms", { address: address, mine: o.mine === true, after: o.after, limit: o.limit }, o.mine === true ? CEREMONY_TIMEOUT_MS : 60000, thenDo); },
      cxRoom: function cxRoom(address, thenDo) { this._run("cx.room", { address: address }, 90000, thenDo); },
      // The shell's question before a cluster's room window is opened: it reads the cluster (plain reads), refuses in words what cannot be opened, then asks the person, saying what the
      // cluster is and has and that opening turns on no microphone or camera. Information first: opening only reads. -> { address } after a yes; a no is an error with the shell's words
      // ("Not opened: it was not confirmed."). It waits for the person, so it uses the ceremony's timeout.
      //   cxRoomOpen(address)                -> { address }
      cxRoomOpen: function cxRoomOpen(address, thenDo) { this._run("cx.roomopen", { address: address }, CEREMONY_TIMEOUT_MS, thenDo); },
      // Making a room ("cluster") in a constellation the person owns or administers (a question from the shell, then at most one passkey: the ceremony's timeout).
      //   cxMakeRoom({ parent, name, join: "open" | "invite", sealed, history, voice, video, ephemeral }) -> { address, parent, sealed, keyed, problem }
      //                        `parent` is the constellation's address as the lounge holds it. Every refusal the shell can see (a name that is not a name, a name the host holds,
      //                        a parent that is itself a room, not an owner or an admin, no name on any host) comes back in words with nothing asked. `keyed` is false for a private
      //                        room that was made but whose first key was not; `problem` says why.
      cxMakeRoom: function cxMakeRoom(args, thenDo) { this._run("cx.makeroom", args || {}, CEREMONY_TIMEOUT_MS, thenDo); },
      // Changing a room ("cluster") that exists: its settings and its look, all at once (a question from the shell, then at most one passkey: the ceremony's timeout).
      //   cxRoomSet({ address, voice, video, ephemeral, join: "open" | "invite", look: { title?, activity?, pinned? } }) -> { address, id, seq }
      //                        EVERYTHING is stated each time: a flag or a look field left out is off or cleared. Only an owner or an admin of the room may; a private room's key
      //                        must be held on this device and none due. Every refusal the shell can see comes back in words with nothing asked.
      cxRoomSet: function cxRoomSet(args, thenDo) { this._run("cx.roomset", args || {}, CEREMONY_TIMEOUT_MS, thenDo); },
      // Putting a room ("cluster") away, and bringing it back (a question from the shell, then at most one passkey: the ceremony's timeout).
      //   cxArchive({ address, archived: true | false }) -> { address, archived, id, seq }
      //                        An archived room leaves every list but its managers' signed one and becomes read-only (nobody posts, joins or calls in it); nothing is deleted and an
      //                        owner or an admin may restore it. Only an owner or an admin of the room may do either, and only a change (archiving what is archived is refused in
      //                        words). No key is needed. There is no permanent delete.
      cxArchive: function cxArchive(args, thenDo) { this._run("cx.archive", args || {}, CEREMONY_TIMEOUT_MS, thenDo); },
      // A call in a private constellation or room (shell/keo-cxcall.js, sound only). cxCall(address) only ASKS: the shell refuses in words what cannot be done (the answer is then an
      // error carrying its sentence) and otherwise puts its own panel in front of the person, who must click Join there before anything is captured; the answer is { address, state:
      // "asking" }. The world is never given a stream, a key or a ticket. cxCallState() reads { state: "asking" | "joining" | "active" | "ended", mic, people, names } or null;
      // cxCallMute() turns the microphone OFF (the world cannot turn it on); cxCallEnd() leaves. The shell also sends the world "cxcall" events with the same fields.
      cxCall: function cxCall(address, thenDo) { this._run("cx.call", { address: address }, 90000, thenDo); },
      cxCallState: function cxCallState(thenDo) { this._run("cx.call.state", {}, 30000, thenDo); },
      cxCallMute: function cxCallMute(thenDo) { this._run("cx.call.lower", { what: "mic" }, 30000, thenDo); },
      cxCallEnd: function cxCallEnd(thenDo) { this._run("cx.call.end", {}, 30000, thenDo); },
      // The calls going on in the private constellations the person is in (members make a sealed announcement when they join and leave one). cxCalls() reads what the shell knows
      // and asks no host and no passkey (the shell reads the hosts itself, at most once a minute): { calls: [{ address, id, count, names }], checkedAt } where `count` is the
      // people in it (not the person), `names` at most four ("name@host" or "Someone"), `id` the call as it stood (a call somebody new joined has a new id). Never a DID or a key.
      // cxCallsDismiss(address, id) hides one call for this session -> { dismissed }. Joining is cxCall(address) and the person's own click in the shell's panel.
      cxCalls: function cxCalls(thenDo) { this._run("cx.calls", {}, 30000, thenDo); },
      cxCallsDismiss: function cxCallsDismiss(address, id, thenDo) { this._run("cx.calls.dismiss", { address: address, id: id }, 30000, thenDo); },
      // People who left the constellation a PRIVATE CLUSTER belongs to and are still on the cluster's list (and so still hold its key), for an owner or an admin of the cluster.
      // cxLeft() reads what the shell knows and asks no host and no passkey (the shell reads the hosts itself, at most every five minutes): { clusters: [{ address, id, count,
      // parent, more }], checkedAt } where `count` is the people the person may take off, `parent` the name of the constellation they left and `more` the ones only the cluster's
      // owner may take off. Never a DID or a key. cxLeftDismiss(address, id) hides that set of people for this session -> { dismissed }. cxLeftRenew(address) puts the shell's
      // question to the person and, after a "yes", takes them off the cluster's list and makes the cluster's key again -> { address, removed, keyed, problem }; a refusal or a
      // "No" is an error whose message is a sentence. The ceremony's timeout applies.
      cxLeft: function cxLeft(thenDo) { this._run("cx.left", {}, 30000, thenDo); },
      cxLeftDismiss: function cxLeftDismiss(address, id, thenDo) { this._run("cx.left.dismiss", { address: address, id: id }, 30000, thenDo); },
      cxLeftRenew: function cxLeftRenew(address, thenDo) { this._run("cx.left.renew", { address: address }, 180000, thenDo); },
      // Writing a postcard into a private constellation on the person's list (shell/keo-cxwrite.js post). The card is { v: 1, kind: "postcard", title, doc }
      // (plus replyTo: { id } for a reply). The shell checks it, puts a question to the person (drawn by the shell), and only after
      // a "yes" seals it under the group key held on this device and sends it, so the ceremony's timeout applies. A refusal or a "No" comes back as an error
      // whose message is a sentence. What comes back is an address, the post's id and its number: never a key.
      //   cxPost(address, card) -> { address, id, seq }
      cxPost: function cxPost(address, card, thenDo) { this._run("cx.post", { address: address, card: card }, CEREMONY_TIMEOUT_MS, thenDo); },
      // A star or a goose on a post of a private constellation on the person's list, or taking it back (shell/keo-cxwrite.js react). `what` is "star" or "goose", `on` true
      // (hold it) or false (take it back); a person holds ONE reaction to a post, so "on" of the other kind replaces the one held, in this one post. The shell refuses in words what
      // it can (a public constellation, a key change due, too many in a minute or a day: the error's message is the sentence) and puts its own question to the person on the
      // first reaction in a constellation after signing in (then not again until sign-out), so the ceremony's timeout applies. The answer is { address, id, seq, what, on }:
      // read the counts again with cxCard, which the shell does not answer from memory after a reaction.
      //   cxReact(address, post, what, on) -> { address, id, seq, what, on }
      cxReact: function cxReact(address, post, what, on, thenDo) { this._run("cx.react", { address: address, post: post, what: what, on: on }, CEREMONY_TIMEOUT_MS, thenDo); },
      // A room's CHAT, read flat (shell/keo-cxfeed.js chatPage): every post the shell can open, replies too, OLDEST first, the newest `limit` (at most 100, default 50) of those before `cursor`.
      // Nothing is asked of the person and no passkey is used; same reading rules as cxFeed.
      //   cxChat(address, { limit, cursor }) -> { address, postcards: [{ objId, replies, reactions, mine, envelope }], cursor, text, space }
      //                        `mine` is whether this person wrote the post (the shell compares; the world is not given its own DID to compare with); `envelope.replyTo.objId` names the post it answers;
      //                        `cursor` is null when nothing older is held; `text` says in words what could not be shown; `space` is the one cxFeed gives
      cxChat: function cxChat(address, o, thenDo) { o = o || {}; this._run("cx.chat", { address: address, limit: o.limit, cursor: o.cursor }, 90000, thenDo); },
      // A LINE OF CHAT in a room (shell/keo-cxwrite.js speak). You send WORDS, never a card: the shell makes a plain-text card of them (a paragraph for each line, at most 2000 characters and 40
      // lines), `replyTo` is the id of the post answered (a row's objId). The shell refuses in words what it can (not a member, a room that keeps no chat, an archived room, a key due or not
      // held, more than 30 a minute or 1000 a day: the error's message is the sentence) and puts its own question to the person on the FIRST line in a room after signing in (then not again
      // until sign-out), so the ceremony's timeout applies. The answer is { address, id, seq }: read the chat again with cxChat, which the shell does not answer from memory after a post.
      //   cxSay(address, text, replyTo) -> { address, id, seq }
      cxSay: function cxSay(address, text, replyTo, thenDo) { this._run("cx.say", { address: address, text: text, replyTo: replyTo || undefined }, CEREMONY_TIMEOUT_MS, thenDo); },
      loungeGo: function loungeGo(address, thenDo) { this._run("world.go", { kind: "lounge", address: address }, 120000, thenDo || function () {}); },
      profileEnvelope: function profileEnvelope(thenDo) {
        var user = lively.identity.did.currentUser();
        this.profileGet(function (err, r) {
          if (err) return thenDo(err);
          // `created` is what the window's "Joined" line reads: when this identity was made on this device (the profile's own date is
          // `r.created`, which is empty until the first save).
          thenDo(null, { objId: "profile", did: user && user.did, type: "profile", created: r.joined || r.created, record: { cid: null, payload: r.payload, visibility: r.visibility }, state: { name: "profile" } });
        });
      },

      // ─── introductions (shell/keo-intro.js) ───────────────────────────────────────────────────────────────────
      // An introduction says who a person is (their identity) and where they can be asked to connect, small enough for a QR code. Both screens
      // are drawn by the SHELL, because our own addresses and the Add button must stay out of the world: the world can only ask for one to
      // open. It is handed no text, no address and no answer, and it cannot fill, add or close either screen.
      //   introShow() -> true   puts up the shell's screen with this identity's QR code, its eight words and the same as text
      //   introRead() -> true   puts up the shell's screen that reads someone's introduction and adds them after the eight-word check
      // Adding from it is told the same way as in the friend dialog (onFriendEvent kind "added").
      introShow: function introShow(thenDo) { this._run("intro.show", {}, 30000, thenDo); },
      introRead: function introRead(thenDo) { this._run("intro.read", {}, 30000, thenDo); },

      // ─── friends on the same network (shell/keo-lan.js; the desktop app only) ──────────────────────────────────
      // In the desktop app a friend on the same network can be found and connected to by their key, with no codes passed. The world is
      // given names, identities and a connection id: never an address, a code or a tag.
      //   lanStatus()      -> { available, signedIn, visible, note, found: [{ did, name }] }   available is false outside the desktop app
      //   lanVisible(on)   -> { visible }      whether this webputer announces itself to friends on the network (kept with the identity)
      //   lanDial(did)     -> { id }           the connection to that friend; its progress arrives as peer events
      //   onLanEvent(fn): { type: "found", found: [did] }   who of the friends is on the network changed
      lanStatus: function lanStatus(thenDo) { this._run("lan.status", {}, 30000, thenDo); },
      lanVisible: function lanVisible(on, thenDo) { this._run("lan.visible", { on: !!on }, 30000, thenDo || function () {}); },
      lanDial: function lanDial(did, thenDo) { this._run("lan.dial", { did: did }, 120000, thenDo || function () {}); },
      onLanEvent: function onLanEvent(fn) {
        if (!this.isAvailable() || typeof window.keo.on !== "function") return function () {};
        return window.keo.on("lan", fn);
      },

      // ─── calls (shell/keo-call.js) ──────────────────────────────────────────────
      // The world can only ASK. callStart puts a prompt in front of the person in the shell's own call panel (outside this frame);
      // nothing is captured until they click it there, and there is no way from here to accept, answer, move or hide anything.
      // The camera and microphone, and the pictures, stay in the shell: the world gets text events only.
      //   callStart(id, thenDo, opts) -> { cid }   `id` is a connection that is ready (peerList / the 'ready' state event); refused
      //                               while a call is under way, and for a few seconds after the person dismissed a prompt.
      //                               opts.audioOnly: the prompt offers no video choice (a request can only ask for less)
      //   callEnd(id)    -> true      hangs up or withdraws the prompt
      //   callState()    -> the call at hand or null
      //   onCallEvent(fn): { type: "call", id, cid, state, dir, peer { did, name }, video, wantsVideo, mic, cam, remoteVideo, why }
      //     with state confirming / starting / ringing / incoming / accepting / connecting / active / ended (why says how it ended).
      //     Not queued: ask callState when a listener starts. Returns a function that stops listening.
      callStart: function callStart(id, thenDo, opts) { this._run("call.start", { id: id, audioOnly: !!(opts && opts.audioOnly) }, 30000, thenDo); },
      callEnd: function callEnd(id, thenDo) { this._run("call.end", { id: id }, 30000, thenDo || function () {}); },
      // callLower(id, what) -> true   what is "mic" or "cam": mutes the microphone or switches the camera off. The world may only LOWER
      // what is captured; turning either back on is a click in the shell's call panel.
      callLower: function callLower(id, what, thenDo) { this._run("call.lower", { id: id, what: what }, 30000, thenDo || function () {}); },
      callState: function callState(thenDo) { this._run("call.state", {}, 30000, thenDo); },
      onCallEvent: function onCallEvent(fn) {
        if (!this.isAvailable() || typeof window.keo.on !== "function") return function () {};
        return window.keo.on("call", fn);
      },

      // ─── text messages (shell/keo-dm.js) ────────────────────────────────────────
      // Over a ready connection, only while it is up (no host, so nowhere to leave a message for later). The world PULLS what
      // arrived, because events are not queued: onDmEvent says something is waiting, dmTake lists the waiting messages
      // ({ id, mid, text, at, peer { did, name } }), and dmDone(mids) drops the ones that have been saved.
      //   dmSend(id, text) -> { mid, at, peer }       text up to 8000 characters
      dmSend: function dmSend(id, text, thenDo) { this._run("dm.send", { id: id, text: text }, 30000, thenDo); },
      dmTake: function dmTake(thenDo) { this._run("dm.take", {}, 30000, thenDo); },
      dmDone: function dmDone(mids, thenDo) { this._run("dm.done", { mids: mids }, 30000, thenDo || function () {}); },
      onDmEvent: function onDmEvent(fn) {
        if (!this.isAvailable() || typeof window.keo.on !== "function") return function () {};
        return window.keo.on("dm", fn);
      },

      // ─── message history (shell/keo-chatlog.js) ─────────────────────────────────
      // The signed-in identity's conversations, kept by the shell encrypted under that identity: only its own are reachable, and
      // removing the identity removes them. A message is { k, dir ("in" | "out"), text, at (ISO time) }; `k` names it, so adding
      // the same one twice keeps it once.
      //   chatAppend({ peerDid, label, k, dir, text, at }) -> { added }
      //   chatThread(peerDid) -> [message] oldest first      chatThreads() -> [{ peerDid, label, lastText, lastAt, lastDir }]
      //   chatRemove(peerDid) -> true
      chatAppend: function chatAppend(row, thenDo) { this._run("chat.append", row, 30000, thenDo); },
      chatThread: function chatThread(peerDid, thenDo) { this._run("chat.thread", { peerDid: peerDid }, 30000, thenDo); },
      chatThreads: function chatThreads(thenDo) { this._run("chat.threads", {}, 30000, thenDo); },
      chatRemove: function chatRemove(peerDid, thenDo) { this._run("chat.remove", { peerDid: peerDid }, 30000, thenDo || function () {}); },

      // Puts text on the clipboard from inside the sandboxed world, where the clipboard API is not allowed: tries it, then
      // the old way (a selected text field and a copy command, which a click in this page permits). thenDo(true|false).
      copyText: function copyText(text, thenDo) {
        function legacy() {
          var ok = false, ta = document.createElement("textarea");
          ta.value = text;
          ta.setAttribute("readonly", "");
          ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
          document.body.appendChild(ta);
          ta.select();
          try { ok = document.execCommand("copy"); } catch (e) {}
          document.body.removeChild(ta);
          thenDo(ok);
        }
        // Inside keo the clipboard API is always refused by the sandbox's permissions policy (and says so in the console
        // each time), so go straight to the old way there.
        if (this.isAvailable()) return legacy();
        try {
          navigator.clipboard.writeText(text).then(function () { thenDo(true); }, legacy);
        } catch (e) { legacy(); }
      },

      // A short form of a DID for places a name is not available: the first and last four characters of the HASH part,
      // the part bound to the authority set (the first part is only a lookup hint), e.g. "keo:7Q2F…xK9A". Anything that
      // is not a did:keo comes back unchanged.
      shortDid: function shortDid(did) {
        var m = /^did:keo:[^:]+:([A-Za-z0-9_-]{43})$/.exec(String(did));
        return m ? "keo:" + m[1].slice(0, 4) + "…" + m[1].slice(-4) : String(did);
      },

      _run: function _run(op, args, timeoutMs, thenDo) {
        if (!this.isAvailable()) {
          return thenDo(new Error("Local identities need the keo app: no shell to ask."));
        }
        window.keo.call(op, args, timeoutMs).then(
          function (result) { thenDo(null, result); },
          function (err) { thenDo(err); }
        );
      }
    });

    lively.identity.localIdentity = new lively.identity.LocalIdentity();
    // Learn once whether this app can receive files from a phone, so the menu can offer it without waiting (the desktop app only).
    try { lively.identity.localIdentity.checkPhoneAvailable(); } catch (e) { /* not inside keo */ }

  }); // end module('lively.identity.LocalIdentity')
