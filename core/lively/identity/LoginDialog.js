/**
 * lively.identity.LoginDialog
 *
 * Window dialog for signing in to an existing identity.
 *
 * Handle is required. Two paths, chosen by whether the typed handle has a
 * matching credential in the local WebAuthn roster:
 *
 *   Known-device path — local WebAuthn roster has a credential for this
 *     rpId + handle. Succeeds without fetching the DID document from the
 *     server because completeAuthentication() reads it from local
 *     lively.IndexedDB.
 *
 *   New-device path — no local roster entry matches (e.g. first sign-in on
 *     this browser).
 *     Uses an empty allowCredentials list so the OS shows a discoverable-
 *     credential picker. After the authenticator fires, the handle is
 *     extracted from userHandle bytes ("lively-user:<handle>"), the server
 *     verifies the assertion, and the DID document is fetched from /@handle
 *     and saved to local lively.IndexedDB before completeAuthentication runs.
 *
 * Inside the keo app (lively.identity.localIdentity.isAvailable()) there is no server and no handle: the dialog lists the
 * identities made on this webputer by their label, and a click unlocks that one with its passkey (one prompt). The shell then
 * holds the session and decides the landing page (the world saved last, else the identity's home page); the dialog asks for it
 * with localIdentity.go("enter"). "New identity" leads to the local form of RegisterDialog. The server flow below is untouched.
 *
 * Async convention: thenDo(err, result) throughout.
 *
 * Dependencies:
 *   lively.identity.DID         — completeAuthentication, saveDocument, isLoggedIn
 *   lively.identity.WebAuthn    — authenticate, getCredentials
 *   lively.identity.ObjectStore — sync (post-login background pull)
 *   lively.identity.Crypto      — base64urlDecode (via WebAuthn module)
 */

module("lively.identity.LoginDialog")
  .requires(
    "lively.identity.DID",
    "lively.identity.WebAuthn",
    "lively.identity.LocalIdentity",
    "lively.identity.PostCardUtils",
    "lively.identity.ObjectStore",
    "lively.identity.PasskeyPrimingDialog",
    "lively.persistence.BuildSpec",
    "lively.morphic.Complete",
  )
  .toRun(function () {
    lively.BuildSpec("lively.identity.LoginDialog", {
      _BorderRadius: 7,
      _Extent: lively.pt(400, 174),
      _Fill: Color.rgb(255, 16, 144),
      // Above every other morph: a world may give its own morphs an explicit z-index (a morph with one is drawn over any
      // later morph that has none), and a sign-in dialog must never end up under the page it was opened on.
      _ZIndex: 1000,
      className: "lively.morphic.Window",
      contentOffset: lively.pt(3, 22),
      draggingEnabled: true,
      droppingEnabled: false,
      layout: { adjustForNewBounds: true },
      name: "IdentityLoginDialog",
      titleBar: "Sign in",
      submorphs: [
        {
          _Extent: lively.pt(394, 146),
          _Fill: Color.rgb(250, 250, 250),
          _Position: lively.pt(3, 22),
          className: "lively.morphic.Box",
          layout: {
            adjustForNewBounds: true,
            resizeHeight: true,
            resizeWidth: true,
          },
          name: "loginContent",
          submorphs: [],
        },
      ],

      // ─── lifecycle ──────────────────────────────────────────────────────────────

      onFromBuildSpecCreated: function onFromBuildSpecCreated() {
        // Window's own onFromBuildSpecCreated (BuildSpecMorphExtensions.js)
        // is what actually builds the title bar from the titleBar: BuildSpec
        // property above -- skipping $super() renders with no title bar at
        // all (confirmed gotcha, see WalletSetupDialog.js's identical note).
        $super();
        this._ensureAccentChromeCss();
        this.addStyleClassName("identity-accent-chrome");
        this.buildForm();
      },

      // The base theme's default title-text color (#555) doesn't have
      // enough contrast against this dialog's saturated pink _Fill (which
      // already shows through as the title bar's own background for free,
      // since `.Window .TitleBar` is transparent by design) -- scoped to a
      // small shared class so it never affects any other window. Same
      // technique as DMChat.js's applyAccentChrome/_ensureAccentChromeCss.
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

      // ─── form construction ──────────────────────────────────────────────────────

      buildForm: function buildForm() {
        var self = this;
        var content = this.get("loginContent");
        if (!content) return;
        content.removeAllMorphs();

        // Inside the keo app there is no server to sign in to: pick one of the identities on this webputer.
        if (lively.identity.localIdentity.isAvailable()) return this.buildLocalForm(content);

        var pad = 14;
        var y = pad;
        var w = content.getExtent().x - pad * 2;

        function addLabel(text) {
          var lbl = new lively.morphic.Text(lively.rect(pad, y, w, 16), text);
          lbl.applyStyle({
            allowInput: false,
            fontFamily: "Arial, sans-serif",
            fontSize: 11,
            textColor: Color.rgb(70, 70, 70),
            padding: lively.rect(4, 3, 0, 0),
            fill: null,
            borderWidth: 0,
            borderColor: null,
          });
          content.addMorph(lbl);
          y += 22; // 16px label + 6px gap before its input
          return lbl;
        }

        function addInput(name) {
          var inp = new lively.morphic.Text(lively.rect(pad, y, w, 22), "");
          inp.name = name;
          inp.applyStyle({
            allowInput: true,
            fontFamily: "Helvetica",
            fontSize: 12,
            fill: Color.white,
            borderWidth: 1,
            borderColor: Color.rgb(203, 203, 203),
            borderRadius: 3.75,
            padding: lively.rect(4, 4, 0, 0),
          });
          inp.beInputLine();
          content.addMorph(inp);
          y += 34; // 22px field + 12px gap before the next label
          return inp;
        }

        addLabel("Handle:");
        addInput("handleInput");

        y += 2;
        var statusText = new lively.morphic.Text(
          lively.rect(pad, y, w, 28),
          "",
        );
        statusText.name = "statusText";
        statusText.applyStyle({ allowInput: false, fontSize: 11, fill: null, borderWidth: 0, borderColor: null });
        content.addMorph(statusText);
        y += 36;

        function paintButton(btn, borderColor, borderWidth, borderRadius, fill) {
          // applyStyle alone silently fails to reach the DOM for buttons
          // created procedurally (new Button(...) + addMorph) rather than
          // declared as static BuildSpec submorphs — write the real CSS
          // directly as well, verified via getComputedStyle. Deferred one
          // tick because a layout pass still in flight right after
          // construction (content pane's resizeWidth/resizeHeight layout)
          // otherwise regenerates the shapeNode and discards a same-tick
          // direct-DOM write.
          btn.applyStyle({
            borderColor: borderColor,
            borderWidth: borderWidth,
            borderRadius: borderRadius,
            fill: fill,
          });
          (function () {
            var node = btn.renderContext && btn.renderContext().shapeNode;
            if (node) {
              node.style.borderColor = borderColor;
              node.style.borderWidth = borderWidth + "px";
              node.style.borderRadius = borderRadius + "px";
              node.style.background = fill || "";
            }
          }).delay(0);
        }

        var signInBtn = new lively.morphic.Button(
          lively.rect(pad + w - 100, y, 100, 24),
          "Sign in",
        );
        signInBtn.name = "signInBtn";
        content.addMorph(signInBtn);
        paintButton(signInBtn, "rgb(240,190,210)", 1.184, 5.2, "rgb(255,240,247)");
        lively.bindings.connect(signInBtn, "fire", self, "signIn");

        var cancelBtn = new lively.morphic.Button(
          lively.rect(pad, y, 80, 24),
          "Back",
        );
        content.addMorph(cancelBtn);
        paintButton(cancelBtn, "rgb(214,214,214)", 1, 5, null);
        lively.bindings.connect(cancelBtn, "fire", self, "goBack");
      },

      // ─── local sign-in (keo app) ────────────────────────────────────────────────

      // The list comes from the shell, so the form is drawn when it answers (the window is closed by then, or not: check).
      buildLocalForm: function buildLocalForm(content) {
        var self = this;
        this._localBusy = false;
        this.layoutLocal(content, null, null);
        lively.identity.localIdentity.list(function (err, list) {
          if (!self.world()) return;
          self.layoutLocal(self.get("loginContent"), err, list || []);
        });
      },

      // list === null: still asking. Otherwise one button per identity, named by its label (with the short DID added when two
      // share a label, so they can be told apart), then "New identity" and a way out. The window is sized to fit the list.
      layoutLocal: function layoutLocal(content, err, list) {
        var self = this;
        content.removeAllMorphs();
        var pad = 14;
        var y = pad;
        var w = 394 - pad * 2;
        var ROW_H = 38, AV = 28;

        function addLabel(text) {
          var lbl = new lively.morphic.Text(lively.rect(pad, y, w, 16), text);
          lbl.applyStyle({
            allowInput: false,
            fontFamily: "Arial, sans-serif",
            fontSize: 11,
            textColor: Color.rgb(70, 70, 70),
            padding: lively.rect(4, 3, 0, 0),
            fill: null,
            borderWidth: 0,
            borderColor: null,
          });
          content.addMorph(lbl);
          y += 22;
        }

        function paintButton(btn, borderColor, borderWidth, borderRadius, fill) {
          // see the identical helper in buildForm for why the DOM is written too
          btn.applyStyle({ borderColor: borderColor, borderWidth: borderWidth, borderRadius: borderRadius, fill: fill });
          (function () {
            var node = btn.renderContext && btn.renderContext().shapeNode;
            if (node) {
              node.style.borderColor = borderColor;
              node.style.borderWidth = borderWidth + "px";
              node.style.borderRadius = borderRadius + "px";
              node.style.background = fill || "";
            }
          }).delay(0);
        }

        if (list === null) {
          addLabel("Looking for identities on this webputer…");
        } else if (err) {
          addLabel("Could not read the identities on this webputer.");
        } else if (list.length === 0) {
          addLabel("There is no identity on this webputer yet.");
        } else {
          addLabel("Sign in as:");
          var labels = {};
          list.forEach(function (id) { labels[id.label] = (labels[id.label] || 0) + 1; });
          list.forEach(function (id) {
            var text = labels[id.label] > 1 ? id.label + "  (" + lively.identity.localIdentity.shortDid(id.did) + ")" : id.label;
            var btn = new lively.morphic.Button(lively.rect(pad, y, w, ROW_H), text);
            btn.name = "identityBtn";
            btn.did = id.did;
            content.addMorph(btn);
            paintButton(btn, "rgb(240,190,210)", 1.184, 5.2, "rgb(255,240,247)");
            lively.bindings.connect(btn, "fire", self, "signInLocal", {
              converter: function () { return this.sourceObj.did; },
            });
            // The same identicon the menu bar and the home page show for this identity: seeded by the DID, not the label,
            // so renaming does not change it. It sits over the button's left edge and lets clicks through to the button.
            var av = new lively.morphic.Image(lively.rect(pad + 8, y + (ROW_H - AV) / 2, AV, AV));
            av.name = "identityAvatar";
            av.applyStyle({ borderRadius: AV / 2, borderWidth: 0, clipMode: "hidden" });
            av.setImageURL(lively.identity.postCardUtils.identiconDataUrl(id.did, AV));
            av.ignoreEvents();
            content.addMorph(av);
            y += ROW_H + 6;
          });
        }

        // For a webputer that has no identity (or not the one wanted): ask the shell for its dialog, which takes a code from a
        // webputer that has the identity. Drawn also when the list is empty, which is when it is most needed.
        if (list !== null) {
          var linkBtn = new lively.morphic.Button(lively.rect(pad, y, w, 24), "Link this webputer to an identity ...");
          linkBtn.name = "linkWebputerBtn";
          content.addMorph(linkBtn);
          paintButton(linkBtn, "rgb(214,214,214)", 1, 5, null);
          lively.bindings.connect(linkBtn, "fire", self, "openLink");
          y += 30;
          // For a webputer whose stored data was lost while the identity's backup survives: a short walk (RestoreDialog) that puts the identity back. Green when there is
          // no identity here (it is then the likeliest way on), plain otherwise. It does not sign in.
          var restoreBtn = new lively.morphic.Button(lively.rect(pad, y, w, 24), "Restore from a backup ...");
          restoreBtn.name = "restoreBackupBtn";
          content.addMorph(restoreBtn);
          if (!err && list && list.length === 0) {
            restoreBtn.applyStyle({ borderColor: Color.rgb(47, 158, 91), borderWidth: 1, borderRadius: 5, fill: Color.rgb(47, 158, 91) });
            if (restoreBtn.label) restoreBtn.label.setTextColor(Color.white);
            (function () {
              var node = restoreBtn.renderContext && restoreBtn.renderContext().shapeNode;
              if (node) { node.style.borderColor = "rgb(47,158,91)"; node.style.borderWidth = "1px"; node.style.borderRadius = "5px"; node.style.background = "rgb(47,158,91)"; }
              var ln = restoreBtn.label && restoreBtn.label.renderContext && restoreBtn.label.renderContext().shapeNode;
              if (ln) { ln.style.color = "#fff"; ln.style.fontWeight = "bold"; Array.prototype.forEach.call(ln.querySelectorAll("*"), function (c) { c.style.color = "#fff"; c.style.fontWeight = "bold"; }); }
            }).delay(0);
          } else paintButton(restoreBtn, "rgb(214,214,214)", 1, 5, null);
          lively.bindings.connect(restoreBtn, "fire", self, "openRestore");
          y += 30;
        }

        y += 2;
        // room for two lines: an error from the shell can wrap
        var statusText = new lively.morphic.Text(lively.rect(pad, y, w, 2 * 18 + 8), "");
        statusText.name = "statusText";
        statusText.applyStyle({ allowInput: false, fontSize: 11, fill: null, borderWidth: 0, borderColor: null });
        content.addMorph(statusText);
        y += 2 * 18 + 16;
        if (err) this.setStatus(err.message || String(err), true);

        var newBtn = new lively.morphic.Button(lively.rect(pad + w - 120, y, 120, 24), "New identity");
        newBtn.name = "newIdentityBtn";
        content.addMorph(newBtn);
        paintButton(newBtn, "rgb(214,214,214)", 1, 5, null);
        lively.bindings.connect(newBtn, "fire", self, "openRegister");

        var closeBtn = new lively.morphic.Button(lively.rect(pad, y, 80, 24), "Close");
        closeBtn.name = "closeBtn";
        content.addMorph(closeBtn);
        paintButton(closeBtn, "rgb(214,214,214)", 1, 5, null);
        lively.bindings.connect(closeBtn, "fire", self, "remove");

        // the window frame is 28px taller than its content (title bar and borders). The window's own layout stretches the
        // content by the change of its height, so the content's size is set last, to what it should be.
        var contentH = y + 24 + pad;
        this.setExtent(lively.pt(400, contentH + 28));
        content.setExtent(lively.pt(394, contentH));
      },

      // One passkey prompt: unlock the identity, which also starts the session. Then the shell chooses where to land and
      // restarts the world there, so this window goes away with it.
      signInLocal: function signInLocal(did) {
        var self = this;
        if (this._localBusy) return;
        this._localBusy = true;
        this.get("loginContent").submorphs.forEach(function (m) { if (m.setActive) m.setActive(false); });
        this.setStatus("Waiting for your passkey…");
        lively.identity.localIdentity.signIn(did, function (err) {
          if (err) {
            self._localBusy = false;
            self.get("loginContent").submorphs.forEach(function (m) { if (m.setActive) m.setActive(true); });
            return self.setStatus("Could not sign in: " + (err.message || err), true);
          }
          self.setStatus("Signed in. Opening…");
          lively.identity.localIdentity.go("enter", undefined, function (goErr) {
            if (goErr) self.setStatus("Signed in, but could not open the page: " + (goErr.message || goErr), true);
          });
        });
      },

      // The shell's dialog opens over the whole page; this window stays under it, so a refusal (one is already open) is shown here.
      openLink: function openLink() {
        var self = this;
        lively.identity.localIdentity.enrollOpen("new", function (err) {
          if (err) self.setStatus(err.message || String(err), true);
        });
      },

      // The sign-in window gives way to the restore window; its first step takes the person back here.
      openRestore: function openRestore() {
        this.remove();
        lively.require("lively.identity.RestoreDialog").toRun(function () {
          lively.BuildSpec("lively.identity.RestoreDialog").createMorph().openInWorldCenter();
        });
      },

      openRegister: function openRegister() {
        this.remove();
        lively.require("lively.identity.RegisterDialog").toRun(function () {
          lively.BuildSpec("lively.identity.RegisterDialog").createMorph().openInWorldCenter();
        });
      },

      // ─── navigation ─────────────────────────────────────────────────────────────

      goBack: function goBack() {
        this.remove();
        lively.require("lively.identity.AuthChoiceDialog").toRun(function () {
          lively.BuildSpec("lively.identity.AuthChoiceDialog").createMorph().openInWorldCenter();
        });
      },

      // ─── sign-in ceremony ───────────────────────────────────────────────────────

      signIn: function signIn() {
        var self = this;
        var typedHandle = (this.get("handleInput").textString || "").trim().replace(/^@/, "");
        if (!typedHandle) {
          return this.setStatus("Handle is required.", true);
        }
        // A verified domain handle (contains a dot) signs in as its account:
        // map it to the registered handle first, since this device's saved
        // credentials are keyed on that. Second pass re-enters with the result.
        if (this._resolvedFor === typedHandle) {
          typedHandle = this._resolvedHandle;
          this._resolvedFor = null;
        } else if (typedHandle.indexOf(".") !== -1) {
          this.setStatus("Looking up " + typedHandle + "…");
          var domainTyped = typedHandle;
          var again = function (registered) {
            self._resolvedFor    = domainTyped;
            self._resolvedHandle = registered || domainTyped;
            self.signIn();
          };
          fetch("/@" + encodeURIComponent(domainTyped), { credentials: "include", headers: { "Accept": "application/json" } })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (j) { again(j && j.registeredHandle); })
            .catch(function () { again(null); });
          return;
        }

        lively.identity.PasskeyPrimingDialog.maybeShow(function () {
          self._startAuthCeremony(typedHandle);
        });
      },

      // ─── sign-in ceremony (post-priming) ────────────────────────────────────────

      _startAuthCeremony: function _startAuthCeremony(typedHandle) {
        var self = this;
        var btn = this.get("signInBtn");
        if (btn) btn.setActive(false);
        this.setStatus("Requesting challenge…");

        fetch("/nodejs/IdentityServer/challenge", { credentials: "include" })
          .then(function (res) { return res.json(); })
          .then(function (body) {
            if (body.error) throw new Error(body.error);

            var c = lively.identity.crypto;
            var challengeBytes = c.base64urlDecode(body.challenge);
            var rpId = window.location.hostname;
            var webAuthn = lively.identity.webAuthn;

            // Decide which path based on local roster.
            webAuthn.getCredentials(function (err, records) {
              if (err) records = [];

              // Filter to credentials matching the typed handle and current rpId.
              var matching = records.filter(function (r) {
                return r.rpId === rpId && r.handle === typedHandle;
              });

              if (matching.length > 0) {
                // ── known-device path ──────────────────────────────────────
                self.setStatus("Waiting for device authentication…");
                var credentialIds = matching.map(function (r) { return r.credentialId; });
                webAuthn.authenticate(
                  { challenge: challengeBytes, rpId: rpId, credentialIds: credentialIds },
                  function (authErr, assertion) {
                    if (authErr) {
                      if (btn) btn.setActive(true);
                      return self.setStatus("Authentication cancelled: " + authErr.message, true);
                    }
                    // Pass the roster record for this credential so the POST body
                    // includes credentialPublicKeyBytes (belt-and-suspenders; server
                    // already has COSE bytes in HandleRegistry).
                    var rosterRecord = null;
                    for (var i = 0; i < matching.length; i++) {
                      if (matching[i].credentialId === assertion.credentialId) {
                        rosterRecord = matching[i];
                        break;
                      }
                    }
                    self._postAuthenticate(assertion, typedHandle, rpId, btn, rosterRecord);
                  },
                );
              } else {
                // ── new-device path ────────────────────────────────────────
                self.setStatus("No local credential found — opening device picker…");
                webAuthn.authenticate(
                  { challenge: challengeBytes, rpId: rpId, credentialIds: [] },
                  function (authErr, assertion) {
                    if (authErr) {
                      if (btn) btn.setActive(true);
                      return self.setStatus("Authentication cancelled: " + authErr.message, true);
                    }
                    self._postAuthenticateNewDevice(assertion, typedHandle, rpId, btn);
                  },
                );
              }
            });
          })
          .catch(function (e) {
            if (btn) btn.setActive(true);
            self.setStatus("Could not get challenge: " + e.message, true);
          });
      },

      // ─── known-device POST + session ────────────────────────────────────────────

      _postAuthenticate: function _postAuthenticate(assertion, handle, rpId, btn, rosterRecord) {
        var self = this;
        self.setStatus("Verifying with server…");
        var postBody = {
          handle: handle,
          credentialId: assertion.credentialId,
          authenticatorData: assertion.authenticatorData,
          clientDataJSON: assertion.clientDataJSON,
          signature: assertion.signature,
          userHandle: assertion.userHandle,
        };
        if (rosterRecord && rosterRecord.credentialPublicKeyBytes) {
          postBody.credentialPublicKeyBytes = rosterRecord.credentialPublicKeyBytes;
        }
        fetch("/nodejs/IdentityServer/authenticate", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(postBody),
        })
          .then(function (res) { return res.json(); })
          .then(function (body) {
            if (body.error) throw new Error(body.error);
            self.setStatus("Establishing session…");
            var did = lively.identity.did;
            did.completeAuthentication(
              assertion,
              {
                did: body.did,
                handle: body.handle,
                displayName: body.handle,
                credentialId: assertion.credentialId,
                rpId: rpId,
              },
              function (sessionErr) {
                if (btn) btn.setActive(true);
                if (sessionErr) {
                  return self.setStatus("Session setup failed: " + sessionErr.message, true);
                }
                self._backgroundSync(body.handle);
                self.remove();
                self._redirectAfterLogin(body.handle);
              },
            );
          })
          .catch(function (e) {
            if (btn) btn.setActive(true);
            self.setStatus("Server error: " + e.message, true);
          });
      },

      // ─── new-device POST + DID fetch + session ──────────────────────────────────

      _postAuthenticateNewDevice: function _postAuthenticateNewDevice(assertion, handle, rpId, btn) {
        var self = this;
        self.setStatus("Verifying with server…");
        fetch("/nodejs/IdentityServer/authenticate", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            handle: handle,
            credentialId: assertion.credentialId,
            authenticatorData: assertion.authenticatorData,
            clientDataJSON: assertion.clientDataJSON,
            signature: assertion.signature,
            userHandle: assertion.userHandle,
          }),
        })
          .then(function (res) { return res.json(); })
          .then(function (body) {
            if (body.error) throw new Error(body.error);

            // Fetch the DID document from the dedicated endpoint so that
            // completeAuthentication can read it via loadDocument().
            self.setStatus("Fetching identity document…");
            console.log("[LoginDialog] Fetching /@" + body.handle + "/did-document");
            return fetch("/@" + body.handle + "/did-document", { credentials: "include" })
              .then(function (res) {
                if (!res.ok) throw new Error("Could not fetch DID document for @" + body.handle + " (HTTP " + res.status + ")");
                return res.json();
              })
              .then(function (didDoc) {
                if (didDoc.error) throw new Error(didDoc.error);

                // Save to local lively.IndexedDB so completeAuthentication's
                // loadDocument() call succeeds on this new device.
                self.setStatus("Saving identity document locally…");
                var did = lively.identity.did;
                did.saveDocument(didDoc, function (saveErr) {
                  if (saveErr) {
                    if (btn) btn.setActive(true);
                    return self.setStatus("Could not save DID document: " + saveErr.message, true);
                  }

                  self.setStatus("Establishing session…");
                  did.completeAuthentication(
                    assertion,
                    {
                      did: body.did,
                      handle: body.handle,
                      displayName: body.handle,
                      credentialId: assertion.credentialId,
                      rpId: rpId,
                    },
                    function (sessionErr) {
                      if (btn) btn.setActive(true);
                      if (sessionErr) {
                        return self.setStatus("Session setup failed: " + sessionErr.message, true);
                      }
                      self._backgroundSync(body.handle);
                      self.remove();
                      self._redirectAfterLogin(body.handle);
                    },
                  );
                });
              });
          })
          .catch(function (e) {
            if (btn) btn.setActive(true);
            self.setStatus("Error: " + e.message, true);
          });
      },

      // ─── post-login sync ────────────────────────────────────────────────────────

      // Signing in lands on the account's own homestar. Someone signing in while
      // already on one of their own pages (a world, a postcard) stays put, except
      // on their homestar itself, which reloads so it renders the owner's view.
      _redirectAfterLogin: function _redirectAfterLogin(handle) {
        var path = window.location.pathname;
        var pathHandle = (path.match(/^\/@([^\/]+)/) || [])[1];
        var onOwnHomestar = pathHandle === handle && /^\/@[^\/]+\/?$/.test(path);
        if (pathHandle === handle && !onOwnHomestar) return;
        if (typeof lively !== 'undefined' && lively.Config) lively.Config.askBeforeQuit = false;
        if (onOwnHomestar) return window.location.reload();
        window.location.href = '/@' + encodeURIComponent(handle);
      },

      _backgroundSync: function _backgroundSync(handle) {
        // Pull any remote updates accumulated since the last login.
        // Non-blocking — failure is logged but does not affect the login outcome.
        lively.identity.objectStore.sync(
          handle,
          window.location.origin,
          function (err, result) {
            if (err) {
              console.warn("[Identity] Post-login sync failed:", err.message);
            } else {
              console.log("[Identity] Post-login sync:", result);
            }
          },
        );

        // NOTE: a post-login KEK warm-up (a second, auto-chained
        // navigator.credentials.get()) previously lived here and was
        // removed — it fired with no fresh user gesture, several async
        // hops downstream of the original sign-in click (session
        // establishment, IndexedDB writes), which is exactly the pattern
        // RegisterDialog.js's own delegation ceremony explicitly avoids for
        // the same reason (see its module doc comment: silently fails in
        // some browsers without a fresh click). It also doubled up the
        // WebAuthn prompt on every login even when nothing private was ever
        // opened that session. KEK derivation now happens lazily on demand
        // wherever it's actually needed (PostCardSerializer.deserializeEncrypted's
        // owner branch, FileCrypto._withKek, PostCardEditor._saveNowPrivate) —
        // each of those already prompts correctly from its own fresh click.
      },

      // ─── helpers ────────────────────────────────────────────────────────────────

      setStatus: function setStatus(msg, isError) {
        var t = this.get("statusText");
        if (!t) return;
        t.setTextString(msg || "");
        t.setTextColor(isError ? Color.rgb(204, 51, 51) : Color.rgb(153, 153, 153));
      },
    });
  }); // end module('lively.identity.LoginDialog')
