/* ==========================================================================
   Travel Horizon — visitor account page (account.html)
   Registration and sign-in go through the server (POST api/auth/register,
   POST api/auth/login). The returned session is handed to the Supabase client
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
});

document.addEventListener("DOMContentLoaded", initAccountPage);

function initAccountPage() {
  const $ = (sel) => document.querySelector(sel);
  const loginForm = $("#login-form");
  const registerForm = $("#register-form");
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

  function selectTab(name) {
    const login = name === "login";
    $("#tab-login").setAttribute("aria-selected", login);
    $("#tab-register").setAttribute("aria-selected", !login);
    loginForm.hidden = !login;
    registerForm.hidden = login;
  }
  $("#tab-login").addEventListener("click", () => { selectTab("login"); message = null; renderMessage(); });
  $("#tab-register").addEventListener("click", () => { selectTab("register"); message = null; renderMessage(); });

  function renderProfile() {
    if (!user) return;
    const name = user.user_metadata?.name || user.email;
    $("#profile-avatar").textContent = name.trim().charAt(0).toUpperCase();
    $("#profile-name").textContent = name;
    $("#profile-email").textContent = user.email;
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
    const button = form.querySelector('[type="submit"]');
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
    // Also picks up the session from an email confirmation link (account.html#access_token=…)
    const session = await getSession();
    if (session) signedIn(session.user);
    else signedOut();
    if (location.hash.includes("error_description")) {
      showMessage("acc.err.generic");
      history.replaceState(null, "", location.pathname);
    }
    sb.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && user) signedOut();
    });
  })();
}
