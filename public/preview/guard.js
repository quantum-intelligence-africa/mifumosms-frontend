/*
 * Runs first when SENDA is opened inside the click heatmap's preview (see the top of index.html).
 *
 * The preview is the real interface with sample data. This file cuts it off from everything real before
 * any app code runs: the signed-in account, the API, sockets, calls and other tabs. Nothing here is a
 * sign-in: the preview holds no token, so there is nothing it could open or change.
 *
 * Fails closed: __SENDA_PREVIEW is set on the last line, and without it the app is not started.
 */
(function () {
  "use strict";
  var w = window;
  var view = (/^senda-preview:(owner|callcenter|guest):(en|sw)$/.exec(w.name) || [])[1] || "guest";
  var lang = /:sw$/.test(w.name) ? "sw" : "en";

  // 1. The browser itself refuses every connection, form and frame, whatever the code tries.
  var csp = document.createElement("meta");
  csp.httpEquiv = "Content-Security-Policy";
  csp.content =
    "connect-src 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; media-src data: blob:; " +
    "img-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; base-uri 'self'";
  document.head.appendChild(csp);

  // 2. Storage and cookies of its own, gone when the frame closes. The real ones are never read or written.
  function memory(start) {
    var data = new Map(Object.entries(start));
    var api = {
      getItem: function (k) { return data.has(String(k)) ? data.get(String(k)) : null; },
      setItem: function (k, v) { data.set(String(k), String(v)); },
      removeItem: function (k) { data.delete(String(k)); },
      clear: function () { data.clear(); },
      key: function (i) { return Array.from(data.keys())[i] || null; },
      get length() { return data.size; },
    };
    return new Proxy(api, {
      get: function (t, k) { return k in t ? t[k] : data.get(k); },
      set: function (t, k, v) { data.set(String(k), String(v)); return true; },
      deleteProperty: function (t, k) { data.delete(k); return true; },
      ownKeys: function () { return Array.from(data.keys()); },
      getOwnPropertyDescriptor: function (t, k) {
        return data.has(k) ? { value: data.get(k), enumerable: true, configurable: true, writable: true } : undefined;
      },
    });
  }
  function put(target, name, value) {
    Object.defineProperty(target, name, { value: value, configurable: false, writable: false });
    if (target[name] !== value) throw new Error("preview: could not replace " + name);
  }
  var signedIn = view !== "guest";
  var user = {
    id: "u1", email: "amina@example.com", first_name: "Amina", last_name: "Juma", full_name: "Amina Juma",
    phone_number: "+255712000001", is_verified: true, phone_verified: true, is_active: true, is_owner: true,
    is_partina: view === "owner", ivr_access_enabled: true, sms_access_enabled: view !== "callcenter", has_password: true,
    company: "Example Traders",
    memberships: [{ id: "m1", tenant: "t1", tenant_id: "t1", tenant_name: "Example Traders", role: "owner", status: "active", is_current: true }],
  };
  var start = { "language-preference": lang, language: lang, "theme-preference": "light" };
  if (signedIn) {
    start.access_token = "preview";
    start.refresh_token = "preview";
    start.user = JSON.stringify(user);
    start.auth_remember = "true";
    start.auth_last_activity = String(Date.now());
    start.mifumo_tutorial_seen_u1 = "true";
  }
  put(w, "localStorage", memory(start));
  put(w, "sessionStorage", memory({}));
  Object.defineProperty(document, "cookie", { configurable: false, get: function () { return ""; }, set: function () {} });
  // Signing in or out in the real tabs is not news here, and nothing here is announced to them.
  w.addEventListener("storage", function (e) { e.stopImmediatePropagation(); }, true);
  put(w, "BroadcastChannel", function () { return { postMessage: function () {}, close: function () {}, addEventListener: function () {}, removeEventListener: function () {} }; });

  // 3. Requests are answered here with sample data. Anything that would change something is refused.
  var preview = { view: view, lang: lang, user: user, refused: 0, answer: null };
  var ready = new Promise(function (resolve) { preview.ready = resolve; });
  put(w, "fetch", function (input, init) {
    var url = new URL(typeof input === "string" ? input : input.url || String(input), location.href);
    var method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
    function reply(status, body) {
      return new Response(JSON.stringify(body), { status: status, headers: { "Content-Type": "application/json" } });
    }
    if (method !== "GET" && method !== "HEAD") {
      preview.refused++;
      var message = lang === "sw" ? "Huu ni mwonekano wa majaribio. Hakuna kilichobadilishwa." : "This is a preview. Nothing was changed.";
      return Promise.resolve(reply(403, { success: false, message: message, error: message, detail: message }));
    }
    return ready.then(function (answer) {
      var body = answer(url.pathname, url.searchParams);
      return body === undefined ? reply(404, { success: false, error: "Not part of the preview" }) : reply(200, body);
    });
  });
  function Silent() {
    var self = this;
    self.readyState = 0;
    self.upload = new EventTarget();
    self.status = 0;
    ["open", "setRequestHeader", "abort", "close", "getAllResponseHeaders"].forEach(function (m) { self[m] = function () {}; });
    self.addEventListener = function (type, f) { if (type === "error") self.onerror = f; };
    self.removeEventListener = function () {};
    self.send = function () { preview.refused++; setTimeout(function () { if (self.onerror) self.onerror(new Event("error")); }, 0); };
  }
  ["XMLHttpRequest", "WebSocket", "EventSource", "RTCPeerConnection", "Notification"].forEach(function (name) { put(w, name, Silent); });
  put(w, "open", function () { return null; });
  put(navigator, "sendBeacon", function () { return true; });

  // 4. Moving around stays inside the frame: no steps in the staff member's own history, no outside addresses.
  put(history, "pushState", history.replaceState.bind(history));
  ["back", "forward", "go"].forEach(function (name) { put(history, name, function () {}); });
  w.addEventListener("click", function (e) {
    var a = e.target && e.target.closest && e.target.closest("a[href]");
    if (a && new URL(a.href, location.href).origin !== location.origin) e.preventDefault();
  }, true);
  w.addEventListener("submit", function (e) { e.preventDefault(); });

  w.__SENDA_PREVIEW = preview;
})();
