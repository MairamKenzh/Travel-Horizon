/* ==========================================================================
   Travel Horizon — visitor account page (account.html)
   Registration and sign-in go through the server (POST api/auth/register,
   POST api/auth/login, api/auth/phone, api/auth/telegram); Google and Facebook
   go through Supabase directly. The returned session is handed to the Supabase client
   (getAuthClient in main.js), which stores it and renews the access token.
   The visitor's own requests come from GET api/my/bookings.
   Uses t(), escapeHtml(), currentLang, getAuthClient() and getSession() from main.js.
   ========================================================================== */

// English versions of the strings this script creates
Object.assign(SCRIPT_STRINGS, {
  "acc.loading": "Loading…",
  "acc.memberSince": "Member since {date}",
  "acc.empty": "You haven't sent any trip requests yet.",
  "acc.emptyLink": "Plan your first trip →",
  "acc.anyDest": "Anywhere in Kyrgyzstan",
  "acc.arrival": "Arrival",
  "acc.trip": "{days} days · {travelers} travellers",
  "acc.sent": "Sent {date}",
  "acc.status.new": "Received",
  "acc.status.contacted": "We contacted you",
  "acc.status.closed": "Completed",
  "acc.bookingsError": "Could not load your requests. Please try again later.",
  "acc.err.wrong": "Wrong email or password.",
  "acc.err.confirmEmail": "Please confirm your email first: open the link we sent you.",
  "acc.err.exists": "An account with this email already exists. Try signing in.",
  "acc.err.tooMany": "Too many attempts. Please wait a few minutes and try again.",
  "acc.err.generic": "Something went wrong. Please try again in a few minutes.",
  "acc.unavailable": "Accounts are not available right now. Please try again later.",
  "acc.checkEmail": "Almost done! We sent a confirmation link to {email}. Open it, then sign in here.",
  "acc.codeSent": "We sent a 6-digit code to {phone}. Enter it below.",
  "acc.err.code": "The code is wrong or has expired. Check it or ask for a new one.",
  "acc.err.smsOff": "Sign-in by phone is not available right now. Please use another way.",
  "acc.err.telegram": "Telegram sign-in failed. Please try again or use another way.",
});

document.addEventListener("DOMContentLoaded", initAccountPage);

function initAccountPage() {
  const $ = (sel) => document.querySelector(sel);
  const loginForm = $("#login-form");
  const registerForm = $("#register-form");
  const phoneForm = $("#phone-form");
  const msg = $("#auth-msg");
  let sb = null;
  let user = null;     // signed-in user (Supabase user object)
  let bookings = null; // their requests; null while loading, "error" if loading failed
  let message = null;  // { key, vars, isError } shown above the forms

  const formatDate = (value, withYear = true) =>
    new Date(value.length === 10 ? `${value}T00:00:00` : value)
      .toLocaleDateString(currentLang, { day: "numeric", month: "long", ...(withYear && { year: "numeric" }) });

  /* ----- Messages above the forms ----- */
  function showMessage(key, vars = {}, isError = true) {
    message = { key, vars, isError };
    renderMessage();
  }
  function renderMessage() {
    msg.hidden = !message;
    if (!message) return;
    msg.textContent = t(message.key, message.vars);
    msg.classList.toggle("account-msg--error", message.isError);
  }

  /* ----- Views ----- */
  function showView(name) {
    $("#account-loading").hidden = true;
    $("#auth-view").hidden = name !== "auth";
    $("#profile-view").hidden = name !== "profile";
  }

  let socialAvailable = false; // at least one of Google, Facebook, phone, Telegram is switched on
  let providersLoaded = false;

  // name: "login", "register" or "phone"
  function selectTab(name) {
    $("#tab-login").setAttribute("aria-selected", name === "login");
    $("#tab-register").setAttribute("aria-selected", name === "register");
    loginForm.hidden = name !== "login";
    registerForm.hidden = name !== "register";
    phoneForm.hidden = name !== "phone";
    $("#social").hidden = !socialAvailable || name === "phone";
  }
  $("#tab-login").addEventListener("click", () => { selectTab("login"); message = null; renderMessage(); });
  $("#tab-register").addEventListener("click", () => { selectTab("register"); message = null; renderMessage(); });

  function renderProfile() {
    if (!user) return;
    const name = userName(user);
    const avatar = $("#profile-avatar");
    const photo = user.user_metadata?.avatar_url || user.user_metadata?.picture;
    if (photo && /^https:\/\//.test(photo)) {
      avatar.innerHTML = `<img src="${escapeHtml(photo)}" alt="" referrerpolicy="no-referrer">`;
      avatar.querySelector("img").addEventListener("error", () => (avatar.textContent = name.trim().charAt(0).toUpperCase()));
    } else {
      avatar.textContent = name.trim().charAt(0).toUpperCase();
    }
    $("#profile-name").textContent = name;
    $("#profile-email").textContent = userContact(user);
    $("#profile-since").textContent = t("acc.memberSince", { date: formatDate(user.created_at) });
    renderBookings();
  }

  function renderBookings() {
    const box = $("#my-bookings");
    if (bookings === null) {
      box.innerHTML = `<p class="muted-text">${escapeHtml(t("acc.loading"))}</p>`;
    } else if (bookings === "error") {
      box.innerHTML = `<p class="account-msg account-msg--error">${escapeHtml(t("acc.bookingsError"))}</p>`;
    } else if (!bookings.length) {
      box.innerHTML = `<div class="my-bookings__empty">
        <p>${escapeHtml(t("acc.empty"))}</p>
        <a class="btn btn--dark" href="contact.html">${escapeHtml(t("acc.emptyLink"))}</a></div>`;
    } else {
      box.innerHTML = bookings.map((b) => `
        <article class="my-booking my-booking--${escapeHtml(b.status)}">
          <div class="my-booking__head">
            <h3>📍 ${escapeHtml(b.destination || t("acc.anyDest"))}</h3>
            <span class="my-booking__status">${escapeHtml(t(`acc.status.${b.status}`))}</span>
          </div>
          <p class="my-booking__trip">
            <strong>${escapeHtml(t("acc.arrival"))}:</strong> ${escapeHtml(formatDate(b.arrival))}
            · ${escapeHtml(t("acc.trip", { days: b.days, travelers: b.travelers }))}
          </p>
          ${b.interests?.length ? `<div class="card__meta">${b.interests.map((i) => `<span class="tag">${escapeHtml(i)}</span>`).join("")}</div>` : ""}
          ${b.message ? `<p class="my-booking__message">${escapeHtml(b.message)}</p>` : ""}
          <p class="my-booking__sent">${escapeHtml(t("acc.sent", { date: formatDate(b.created_at) }))}</p>
        </article>`).join("");
    }
  }

  async function loadBookings() {
    bookings = null;
    renderBookings();
    try {
      const session = await getSession();
      if (!session) return signedOut();
      const res = await fetch("api/my/bookings", { headers: { Authorization: `Bearer ${session.access_token}` } });
      if (res.status === 401) return signOut();
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      bookings = await res.json();
    } catch (err) {
      bookings = "error";
    }
    renderBookings();
  }

  function signedIn(newUser) {
    user = newUser;
    message = null;
    document.dispatchEvent(new CustomEvent("authchange"));
    showView("profile");
    renderProfile();
    loadBookings();
  }

  function signedOut() {
    user = null;
    bookings = null;
    document.dispatchEvent(new CustomEvent("authchange"));
    showView("auth");
    renderMessage();
  }

  async function signOut() {
    await sb?.auth.signOut({ scope: "local" });
    signedOut();
  }
  $("#signout").addEventListener("click", signOut);

  /* ----- Field checks (same look as the trip request form) ----- */
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  function check(form, rules) {
    let firstBad = null;
    for (const [name, ok] of Object.entries(rules)) {
      const input = form.elements[name];
      const valid = ok(input.value);
      input.closest(".field").classList.toggle("invalid", !valid);
      if (!valid) firstBad ??= input;
    }
    firstBad?.focus();
    return !firstBad;
  }

  const loginRules = {
    email: (v) => EMAIL_RE.test(v.trim()),
    password: (v) => v.length > 0,
  };
  const registerRules = {
    name: (v) => v.trim().length >= 2,
    email: (v) => EMAIL_RE.test(v.trim()),
    password: (v) => v.length >= 8,
    confirm: (v) => v === registerForm.elements.password.value,
  };

  // POST to the server; returns { status, body }
  async function post(url, data) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  }

  async function busy(form, task) {
    const button = [...form.querySelectorAll('[type="submit"]')].find((b) => !b.hidden);
    const label = button.innerHTML;
    button.disabled = true;
    button.textContent = t("js.sending");
    try {
      await task();
    } catch (err) {
      showMessage("acc.err.generic");
    } finally {
      button.disabled = false;
      button.innerHTML = label;
    }
  }

  const errorKey = (status) => ({
    401: "acc.err.wrong",
    403: "acc.err.confirmEmail",
    409: "acc.err.exists",
    429: "acc.err.tooMany",
    503: "acc.unavailable",
  })[status] || "acc.err.generic";

  // Give the server's session to the Supabase client, which saves and renews it
  async function startSession(session) {
    const { data, error } = await sb.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
    if (error) throw error;
    signedIn(data.user);
  }

  loginForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!check(loginForm, loginRules)) return;
    busy(loginForm, async () => {
      const { status, body } = await post("api/auth/login", {
        email: loginForm.elements.email.value.trim(),
        password: loginForm.elements.password.value,
      });
      if (status !== 200) return showMessage(errorKey(status));
      loginForm.reset();
      await startSession(body.session);
    });
  });

  registerForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!check(registerForm, registerRules)) return;
    busy(registerForm, async () => {
      const email = registerForm.elements.email.value.trim();
      const { status, body } = await post("api/auth/register", {
        name: registerForm.elements.name.value.trim(),
        email,
        password: registerForm.elements.password.value,
      });
      if (status !== 201) return showMessage(errorKey(status));
      registerForm.reset();
      if (body.session) return startSession(body.session);
      // Email confirmation is switched on in Supabase: sign in after opening the link
      selectTab("login");
      loginForm.elements.email.value = email;
      showMessage("acc.checkEmail", { email }, false);
    });
  });

  [loginForm, registerForm].forEach((form) => {
    const rules = form === loginForm ? loginRules : registerRules;
    Object.keys(rules).forEach((name) => {
      form.elements[name].addEventListener("blur", () => {
        if (form.elements[name].value) form.elements[name].closest(".field").classList.toggle("invalid", !rules[name](form.elements[name].value));
      });
    });
  });

  /* ----- Phone number: send a code by SMS, then check it ----- */
  let phoneNumber = null; // set once the code was sent
  const PHONE_RE = /^\+[1-9]\d{7,14}$/;
  const cleanPhone = (v) => v.replace(/[\s()-]/g, "");

  function phoneStep(codeSent) {
    $("#phone-step").hidden = codeSent;
    $("#code-step").hidden = !codeSent;
    $("#phone-send").hidden = codeSent;
    $("#phone-verify").hidden = !codeSent;
    (codeSent ? phoneForm.elements.code : phoneForm.elements.phone).focus();
  }

  $("#phone-start").addEventListener("click", () => {
    message = null;
    renderMessage();
    phoneNumber = null;
    phoneForm.reset();
    selectTab("phone");
    phoneStep(false);
  });
  $("#phone-back").addEventListener("click", () => {
    message = null;
    renderMessage();
    selectTab("login");
  });

  phoneForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!phoneNumber) {
      if (!check(phoneForm, { phone: (v) => PHONE_RE.test(cleanPhone(v)) })) return;
      const phone = cleanPhone(phoneForm.elements.phone.value);
      busy(phoneForm, async () => {
        const { status } = await post("api/auth/phone", { phone });
        if (status !== 200) return showMessage(status === 503 ? "acc.err.smsOff" : errorKey(status));
        phoneNumber = phone;
        showMessage("acc.codeSent", { phone }, false);
        phoneStep(true);
      });
    } else {
      if (!check(phoneForm, { code: (v) => /^\d{6}$/.test(v.trim()) })) return;
      busy(phoneForm, async () => {
        const { status, body } = await post("api/auth/phone/verify", { phone: phoneNumber, code: phoneForm.elements.code.value.trim() });
        if (status === 401) return showMessage("acc.err.code");
        if (status !== 200) return showMessage(errorKey(status));
        phoneForm.reset();
        phoneNumber = null;
        selectTab("login");
        await startSession(body.session);
      });
    }
  });

  /* ----- Google and Facebook: Supabase sends the visitor to the provider and back here ----- */
  document.querySelectorAll("[data-provider]").forEach((button) => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      const { error } = await sb.auth.signInWithOAuth({
        provider: button.dataset.provider,
        options: { redirectTo: `${location.origin}${location.pathname}` },
      });
      if (error) {
        button.disabled = false;
        showMessage("acc.err.generic");
      }
    });
  });

  /* ----- Telegram: the official login button; the server checks Telegram's signature ----- */
  window.onTelegramAuth = async (tgUser) => {
    try {
      const { status, body } = await post("api/auth/telegram", tgUser);
      if (status !== 200) return showMessage(status === 429 ? "acc.err.tooMany" : "acc.err.telegram");
      await startSession(body.session);
    } catch (err) {
      showMessage("acc.err.telegram");
    }
  };

  // Our own button in the site's style; Telegram's script opens its official login window
  function addTelegramButton(botId) {
    const button = $("#telegram-start");
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.addEventListener("load", () => (button.hidden = false));
    document.head.append(script);
    button.addEventListener("click", () => {
      message = null;
      renderMessage();
      window.Telegram.Login.auth({ bot_id: botId, request_access: "write", lang: currentLang }, (tgUser) => {
        if (tgUser) window.onTelegramAuth(tgUser); // false when the window was closed
      });
    });
  }

  async function loadProviders() {
    try {
      const res = await fetch("api/auth/providers");
      if (!res.ok) return;
      const on = await res.json();
      document.querySelectorAll("[data-provider]").forEach((b) => (b.hidden = !on[b.dataset.provider]));
      $("#phone-start").hidden = !on.phone;
      if (on.telegramBotId) addTelegramButton(on.telegramBotId);
      socialAvailable = Boolean(on.google || on.facebook || on.phone || on.telegramBotId);
      if (phoneForm.hidden) $("#social").hidden = !socialAvailable;
    } catch (err) {
      /* other sign-in methods just stay hidden */
    }
  }

  document.addEventListener("languagechange", () => {
    renderMessage();
    renderProfile();
  });

  /* ----- Start ----- */
  (async () => {
    sb = await getAuthClient();
    if (!sb) {
      showView("auth");
      showMessage("acc.unavailable");
      [loginForm, registerForm].forEach((f) => (f.querySelector('[type="submit"]').disabled = true));
      return;
    }
    // Also picks up the session after an email confirmation link or Google/Facebook (account.html#access_token=…)
    const session = await getSession();
    if (session) signedIn(session.user);
    else {
      signedOut();
      loadProviders();
    }
    if (location.hash.includes("error_description")) {
      showMessage("acc.err.generic");
      history.replaceState(null, "", location.pathname);
    }
    sb.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && user) signedOut();
    });
    // Signing out later shows the sign-in forms: make sure the other methods are there too
    document.addEventListener("authchange", () => {
      if (!user && !providersLoaded) { providersLoaded = true; loadProviders(); }
    });
    providersLoaded = !session;
  })();
}
