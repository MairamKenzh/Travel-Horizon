/* ==========================================================================
   Travel Horizon — API documentation (OpenAPI 3.0)
   Shown as Swagger UI at /api-docs and as raw JSON at /api-docs.json.
   Describes exactly what server.js does: when you add or change an endpoint
   there, update it here too.
   ========================================================================== */

const LANGUAGES = ["en", "ru", "es", "it", "ky", "fr"];
const CATEGORIES = ["lakes", "mountains", "history", "cities"];

/* ---------- Reusable error responses ---------- */
const errorResponse = (description, message) => ({
  description,
  content: { "application/json": { schema: { $ref: "#/components/schemas/Error" }, example: { error: message } } },
});
const serverError = errorResponse(
  "Unexpected server or database error, for example Supabase is unreachable. Details go to the server log only.",
  "Server error.",
);

const notConfigured = errorResponse(
  "The server has no Supabase settings (`SUPABASE_URL`, `SUPABASE_ANON_KEY` or `SUPABASE_SERVICE_KEY` is missing).",
  "The database is not configured on the server.",
);
const unauthorized = errorResponse(
  "The `Authorization: Bearer <access_token>` header is missing, or the token is invalid or expired.",
  "Please sign in.",
);

/* ---------- Example accounts ---------- */
const exampleUser = {
  id: "8b0c5f8e-3c1a-4f7e-9d61-2a4b6c8d0e12",
  email: "anna@example.com",
  phone: null,
  name: "Anna Müller",
  provider: "email",
  created_at: "2026-12-07T10:02:44.120+00:00",
};
const exampleSession = {
  access_token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI4YjBjNWY4ZSJ9.xxxx",
  refresh_token: "v1.Mz2kT9yQd7wPqLs",
  expires_at: 1796551364,
  token_type: "bearer",
};

/* ---------- Example data (taken from the real seed data) ---------- */
const issykKul = {
  id: "issykkul",
  category: ["lakes"],
  lat: 42.42,
  lng: 77.25,
  image: "images/issyk-kul.jpg",
  photo: "issyk-kul",
  credit: "",
  emoji: "🌊",
  sort: 0,
  texts: {
    en: {
      badge: "Lake",
      title: "Issyk-Kul Lake",
      description: "The \"pearl of Kyrgyzstan\": about 180 km long, at 1,600 m altitude. Swim in summer, visit Cholpon-Ata's petroglyphs, and enjoy mountain views from every beach.",
      tags: ["📍 Issyk-Kul", "☀️ Jun–Sep", "🚗 4–5 h from Bishkek"],
    },
    ru: {
      badge: "Озеро",
      title: "Озеро Иссык-Куль",
      description: "«Жемчужина Кыргызстана»: около 180 км в длину, на высоте 1600 м. Купайтесь летом, посетите петроглифы Чолпон-Аты и любуйтесь горами с любого пляжа.",
      tags: ["📍 Иссык-Куль", "☀️ Июнь–сент.", "🚗 4–5 ч от Бишкека"],
    },
  },
  updated_at: "2026-11-04T09:12:31.418+00:00",
};

module.exports = {
  openapi: "3.0.3",
  info: {
    title: "Travel Horizon API",
    version: "1.0.0",
    description: [
      "Backend of **Travel Horizon**, a travel guide to Kyrgyzstan for foreign tourists (Node.js + Express, data in Supabase).",
      "",
      "The API gives the website its list of places and receives booking requests from visitors.",
      "A booking request is saved to the database first and then sent to the team's Telegram chat.",
      "",
      "### Conventions",
      "- Send and receive **JSON**. `POST` requests need the header `Content-Type: application/json`.",
      "- Every error has the same shape: `{ \"error\": \"Human-readable message\" }`. Check the HTTP status, not the text.",
      "- Unknown paths under `/api/` return **404** `{ \"error\": \"Not found.\" }`.",
      "- A request body larger than **20 KB** returns **413**; a body that is not valid JSON returns **400**.",
      "",
      "### Authorization",
      "Most endpoints are public, and the secret keys (Supabase service key, Telegram bot token) stay on the server.",
      "",
      "Visitors can create an account (`POST /api/auth/register`) and sign in (`POST /api/auth/login`), or sign in",
      "with a phone number (`POST /api/auth/phone` + `/verify`), Telegram (`POST /api/auth/telegram`), Google or",
      "Facebook (through Supabase, see `GET /api/auth/providers`).",
      "Each returns a **session** with an `access_token`. Send it as `Authorization: Bearer <access_token>` to:",
      "- `GET /api/auth/me` and `GET /api/my/bookings` (required);",
      "- `POST /api/bookings` (optional: the request is then linked to the account).",
      "",
      "Access tokens expire after about an hour (`expires_at`, Unix seconds). The website renews them with the",
      "`refresh_token` through the Supabase client. To try the protected endpoints here, sign in with",
      "`POST /api/auth/login`, copy `session.access_token`, press **Authorize** at the top and paste it.",
      "",
      "Accounts are stored in **Supabase Auth**. If email confirmation is switched on in Supabase, a new account",
      "must open the link from the email before it can sign in.",
      "",
      "Admin features (adding, editing and deleting places, reading bookings) are **not** endpoints of this server.",
      "The admin panel (`/admin.html`) signs in with **Supabase Auth** and works with the Supabase tables `places`",
      "and `bookings` directly, using the settings from `GET /api/config`. Supabase Row Level Security allows that",
      "only for accounts listed in the `admins` table (see `supabase/schema.sql`).",
      "",
      "### Try it out",
      "Open an endpoint, press **Try it out**, change the example if you like, then press **Execute**.",
      "",
      "⚠️ `POST /api/bookings` creates a **real** booking and sends a **real** Telegram message.",
      "Use the *Invalid* example to test errors without saving anything.",
    ].join("\n"),
  },
  servers: [{ url: "/", description: "This server" }],
  tags: [
    { name: "Places", description: "Destinations shown on the website and the map" },
    { name: "Bookings", description: "Trip requests sent by visitors from the contact form" },
    { name: "Accounts", description: "Visitor registration, sign-in and the visitor's own requests (`/account.html`)" },
    { name: "Admin panel", description: "Helpers used by the admin panel (`/admin.html`)" },
  ],

  paths: {
    /* ---------------------------------------------------------------- */
    "/api/places": {
      get: {
        tags: ["Places"],
        summary: "List all places",
        description: [
          "Returns every destination for the **Destinations** page and the map, with texts in up to 6 languages.",
          "",
          "- No parameters: the whole list is returned, sorted by `sort` (ascending), then by `id`.",
          "- `texts.en` is always filled. Other languages may be missing or have empty fields: show the English",
          "  value in that case (the website does this field by field).",
          "- `image` is either a path on this site (`images/…`) or a full Supabase Storage URL; both work as `<img src>`.",
        ].join("\n"),
        operationId: "listPlaces",
        responses: {
          200: {
            description: "All places (an empty array if there are none).",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/Place" } },
                example: [issykKul],
              },
            },
          },
          500: serverError,
          503: errorResponse(
            "The server has no Supabase settings (`SUPABASE_URL` or `SUPABASE_SERVICE_KEY` is missing).",
            "The database is not configured on the server.",
          ),
        },
      },
    },

    /* ---------------------------------------------------------------- */
    "/api/bookings": {
      post: {
        tags: ["Bookings"],
        summary: "Send a booking request",
        description: [
          "Receives the trip request form from the **Contact** page.",
          "",
          "**What the server does, in this order:**",
          "1. If the database is not configured → **503**.",
          "2. If the hidden spam-trap field `website` is filled in → **201** without saving anything.",
          "3. If this IP address already had **5 accepted requests** in the current 10-minute window → **429**.",
          "   Rejected (400) requests are not counted. The window starts with the first accepted request.",
          "4. Validates the fields (rules are on each field of the request schema) → **400** if anything is wrong.",
          "5. Saves the request to the `bookings` table with status `new`.",
          "6. Sends it to the team's Telegram chat. If Telegram fails, the request stays saved, the admin panel",
          "   marks it *not sent to Telegram*, and the answer is still **201**.",
          "",
          "Text fields are trimmed, and text longer than the limit is cut to that length (not rejected).",
          "Unknown fields are ignored.",
          "",
          "**Signed-in visitors:** with `Authorization: Bearer <access_token>` the request is linked to the account",
          "and shows up in `GET /api/my/bookings`. Without the header it is saved as a guest request.",
          "An invalid or expired token returns **401** and saves nothing (checked after the validation in step 4).",
          "",
          "**Example from a frontend:**",
          "```js",
          "const res = await fetch(\"/api/bookings\", {",
          "  method: \"POST\",",
          "  headers: { \"Content-Type\": \"application/json\" },",
          "  body: JSON.stringify({ name, email, country, arrival, days, travelers }),",
          "});",
          "if (res.status === 201) showThanks();",
          "else if (res.status === 400) showFormErrors();",
          "else showTryLater(); // 429, 503, 500",
          "```",
        ].join("\n"),
        operationId: "createBooking",
        security: [{}, { bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/BookingRequest" },
              examples: {
                full: {
                  summary: "All fields (as the website's form sends them)",
                  value: {
                    name: "Anna Müller",
                    email: "anna@example.com",
                    phone: "+49 151 2345678",
                    country: "Germany",
                    destination: "Song-Kul Lake",
                    arrival: "2027-06-15",
                    days: 7,
                    travelers: 2,
                    interests: ["Trekking", "Horse riding"],
                    budget: "Comfort ($40–100/day)",
                    message: "We would like to spend two nights in a yurt camp.",
                    language: "en",
                    website: "",
                  },
                },
                minimal: {
                  summary: "Only the required fields",
                  value: { name: "Aibek", email: "aibek@example.com", country: "Kazakhstan", arrival: "2027-07-01", days: 3, travelers: 4 },
                },
                invalid: {
                  summary: "Invalid data (returns 400, saves nothing)",
                  value: { name: "A", email: "not-an-email", country: "", arrival: "2020-01-01", days: 0, travelers: 99 },
                },
              },
            },
          },
        },
        responses: {
          201: {
            description: "Accepted. The request is saved (or silently ignored if the spam trap `website` was filled in).",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Ok" }, example: { ok: true } } },
          },
          400: {
            description: [
              "Validation failed, the body is missing, or it was not sent as JSON (`Please check the form.`);",
              "or the body is not valid JSON (`Bad request.`). The server does not say which field is wrong:",
              "check the rules in the request schema and validate the form before sending.",
            ].join(" "),
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
                examples: {
                  validation: { summary: "Validation failed", value: { error: "Please check the form." } },
                  badJson: { summary: "Body is not valid JSON", value: { error: "Bad request." } },
                },
              },
            },
          },
          401: errorResponse(
            "An `Authorization` header was sent but the token is invalid or expired. Sign in again, or send the request without the header.",
            "Your session has expired. Please sign in again.",
          ),
          413: errorResponse("The request body is larger than 20 KB.", "Bad request."),
          429: errorResponse("This IP address already sent 5 accepted requests in the last 10 minutes. Try again later.", "Too many requests."),
          500: serverError,
          503: errorResponse(
            "The server has no Supabase settings (`SUPABASE_URL` or `SUPABASE_SERVICE_KEY` is missing).",
            "The database is not configured on the server.",
          ),
        },
      },
    },

    /* ---------------------------------------------------------------- */
    "/api/auth/register": {
      post: {
        tags: ["Accounts"],
        summary: "Create an account",
        description: [
          "Registers a visitor in **Supabase Auth** with a name, email and password.",
          "",
          "**What the server does, in this order:**",
          "1. If the database is not configured → **503**.",
          "2. If this IP address already made **10** sign-ups or failed sign-ins in the current 10-minute window → **429**.",
          "3. Validates the fields → **400** if anything is wrong.",
          "4. Creates the account. If the email is already registered → **409**.",
          "",
          "**Answer (201):**",
          "- Email confirmation **off** in Supabase: `session` holds the tokens and `confirmEmail` is `false`.",
          "  The visitor is signed in right away.",
          "- Email confirmation **on**: `session` is `null` and `confirmEmail` is `true`. Supabase emails a link",
          "  that opens `/account.html`; after that the visitor can sign in.",
          "",
          "The email is trimmed and lowercased; the name is trimmed and cut to 100 characters.",
        ].join("\n"),
        operationId: "register",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RegisterRequest" },
              examples: {
                valid: { summary: "New account", value: { name: "Anna Müller", email: "anna@example.com", password: "Issyk-Kul-2027" } },
                invalid: { summary: "Invalid data (returns 400)", value: { name: "A", email: "anna@", password: "123" } },
              },
            },
          },
        },
        responses: {
          201: {
            description: "Account created.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AuthResult" },
                examples: {
                  signedIn: { summary: "Email confirmation off", value: { user: exampleUser, session: exampleSession, confirmEmail: false } },
                  confirm: { summary: "Email confirmation on", value: { user: exampleUser, session: null, confirmEmail: true } },
                },
              },
            },
          },
          400: errorResponse("A field is missing or invalid, or Supabase rejected the password.", "Please check the form."),
          409: errorResponse("An account with this email already exists.", "An account with this email already exists."),
          429: errorResponse("Too many sign-ups or failed sign-ins from this IP address, or Supabase's own email limit was reached.", "Too many requests."),
          500: serverError,
          503: notConfigured,
        },
      },
    },

    /* ---------------------------------------------------------------- */
    "/api/auth/login": {
      post: {
        tags: ["Accounts"],
        summary: "Sign in",
        description: [
          "Signs a visitor in with email and password and returns a session.",
          "",
          "Use `session.access_token` as `Authorization: Bearer <token>` for the protected endpoints.",
          "Failed attempts count towards the limit of **10 per 10 minutes** per IP address (shared with sign-ups).",
        ].join("\n"),
        operationId: "login",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LoginRequest" },
              example: { email: "anna@example.com", password: "Issyk-Kul-2027" },
            },
          },
        },
        responses: {
          200: {
            description: "Signed in.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/LoginResult" },
                example: { user: exampleUser, session: exampleSession },
              },
            },
          },
          400: errorResponse("The email is not valid or the password is empty.", "Please check the form."),
          401: errorResponse("The email or password is wrong.", "Wrong email or password."),
          403: errorResponse("Email confirmation is on and the visitor has not opened the link yet.", "Please confirm your email first: open the link we sent you."),
          429: errorResponse("Too many failed sign-ins or sign-ups from this IP address.", "Too many requests."),
          500: serverError,
          503: notConfigured,
        },
      },
    },

    /* ---------------------------------------------------------------- */
    "/api/auth/providers": {
      get: {
        tags: ["Accounts"],
        summary: "List the sign-in methods that are switched on",
        description: [
          "Tells the account page which buttons to show. `email`, `google`, `facebook` and `phone` come from",
          "**Supabase → Authentication → Sign In / Providers** (checked at most once a minute). `telegram` is the",
          "username of the bot behind `TELEGRAM_BOT_TOKEN` (and `telegramBotId`, its id), or `null` when no bot is configured.",
          "",
          "**Google and Facebook** are not endpoints of this server: the website calls",
          "`supabase.auth.signInWithOAuth({ provider })`, Supabase sends the visitor to Google or Facebook and back",
          "to `/account.html` with the session. Use `GET /api/auth/me` to check the resulting token.",
        ].join("\n"),
        operationId: "listProviders",
        responses: {
          200: {
            description: "Sign-in methods.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Providers" },
                example: { email: true, google: true, facebook: false, phone: false, telegram: "TravelHorizon_bot", telegramBotId: 8123456789 },
              },
            },
          },
          500: serverError,
          503: notConfigured,
        },
      },
    },

    /* ---------------------------------------------------------------- */
    "/api/auth/phone": {
      post: {
        tags: ["Accounts"],
        summary: "Phone sign-in, step 1: send a code by SMS",
        description: [
          "Sends a 6-digit code by SMS through the SMS provider set up in Supabase. An account is created on the",
          "first sign-in with a number. Then call `POST /api/auth/phone/verify` with the code.",
          "",
          "Each SMS costs money, so **every** request counts towards the limit of 10 per 10 minutes per IP address.",
          "Spaces, dashes and brackets in the number are ignored.",
        ].join("\n"),
        operationId: "sendPhoneCode",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/PhoneRequest" }, example: { phone: "+996 700 123 456" } } },
        },
        responses: {
          200: { description: "The code was sent.", content: { "application/json": { schema: { $ref: "#/components/schemas/Ok" }, example: { ok: true } } } },
          400: errorResponse("The number is not in international format (`+` and 8–15 digits).", "Please check the form."),
          429: errorResponse("Too many requests from this IP address, or Supabase's own SMS limit was reached.", "Too many requests."),
          500: serverError,
          503: errorResponse("Phone sign-in is switched off in Supabase or the SMS could not be sent.", "Sign-in by phone is not available right now."),
        },
      },
    },

    /* ---------------------------------------------------------------- */
    "/api/auth/phone/verify": {
      post: {
        tags: ["Accounts"],
        summary: "Phone sign-in, step 2: check the code",
        description: "Checks the code from the SMS and returns a session. Wrong codes count towards the limit of 10 per 10 minutes per IP address.",
        operationId: "verifyPhoneCode",
        requestBody: {
          required: true,
          content: { "application/json": { schema: { $ref: "#/components/schemas/PhoneVerifyRequest" }, example: { phone: "+996700123456", code: "123456" } } },
        },
        responses: {
          200: {
            description: "Signed in.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/LoginResult" },
                example: { user: { ...exampleUser, email: null, phone: "+996700123456", name: "", provider: "phone" }, session: exampleSession },
              },
            },
          },
          400: errorResponse("The number or the code (6 digits) is not valid.", "Please check the form."),
          401: errorResponse("The code is wrong or has expired.", "The code is wrong or has expired."),
          429: errorResponse("Too many wrong codes from this IP address.", "Too many requests."),
          500: serverError,
          503: notConfigured,
        },
      },
    },

    /* ---------------------------------------------------------------- */
    "/api/auth/telegram": {
      post: {
        tags: ["Accounts"],
        summary: "Sign in with Telegram",
        description: [
          "Receives the data from the [Telegram Login Widget](https://core.telegram.org/widgets/login) exactly as",
          "the widget gives it, and returns a session.",
          "",
          "1. Checks `hash`: HMAC-SHA-256 of the other fields with the SHA-256 of the bot token as the key.",
          "   It must match and `auth_date` must be less than a day old → otherwise **401**.",
          "2. The first time, creates an account for this Telegram id (name and photo from Telegram).",
          "   Later sign-ins update the name and photo.",
          "",
          "The widget only works on the domain set for the bot with **@BotFather → /setdomain**, so this endpoint",
          "cannot be tried with made-up data here: the signature would not match.",
        ].join("\n"),
        operationId: "telegramLogin",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/TelegramLoginRequest" },
              example: { id: 123456789, first_name: "Aibek", username: "aibek_kg", photo_url: "https://t.me/i/userpic/320/aibek.jpg", auth_date: 1796700000, hash: "0f3c…64 hex characters" },
            },
          },
        },
        responses: {
          200: {
            description: "Signed in.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/LoginResult" },
                example: { user: { ...exampleUser, email: null, name: "Aibek", provider: "telegram" }, session: exampleSession },
              },
            },
          },
          401: errorResponse("The signature is wrong or the login is older than a day.", "Telegram sign-in could not be verified."),
          409: errorResponse("An account with this Telegram id exists but was not created by Telegram sign-in.", "This Telegram account cannot be used to sign in."),
          429: errorResponse("Too many failed attempts from this IP address.", "Too many requests."),
          500: serverError,
          503: errorResponse("The server has no Supabase settings or no `TELEGRAM_BOT_TOKEN`.", "Telegram sign-in is not configured."),
        },
      },
    },

    /* ---------------------------------------------------------------- */
    "/api/auth/me": {
      get: {
        tags: ["Accounts"],
        summary: "Get the signed-in visitor",
        description: "Returns the account that the access token belongs to. Useful to check that a saved token is still valid.",
        operationId: "getMe",
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: "The signed-in visitor.",
            content: { "application/json": { schema: { $ref: "#/components/schemas/User" }, example: exampleUser } },
          },
          401: unauthorized,
          500: serverError,
          503: notConfigured,
        },
      },
    },

    /* ---------------------------------------------------------------- */
    "/api/my/bookings": {
      get: {
        tags: ["Accounts"],
        summary: "List my booking requests",
        description: [
          "Returns the booking requests sent while signed in with this account, newest first.",
          "Requests sent as a guest (without a token) are not included, even with the same email.",
          "Contact details and internal fields are left out.",
        ].join("\n"),
        operationId: "listMyBookings",
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: "The visitor's requests (an empty array if there are none).",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/MyBooking" } },
                example: [{
                  id: 42,
                  created_at: "2026-12-07T10:15:02.511+00:00",
                  destination: "Song-Kul Lake",
                  arrival: "2027-06-15",
                  days: 7,
                  travelers: 2,
                  interests: ["Trekking", "Horse riding"],
                  budget: "Comfort ($40–100/day)",
                  message: "We would like to spend two nights in a yurt camp.",
                  status: "new",
                }],
              },
            },
          },
          401: unauthorized,
          500: serverError,
          503: notConfigured,
        },
      },
    },

    /* ---------------------------------------------------------------- */
    "/api/config": {
      get: {
        tags: ["Admin panel"],
        summary: "Get the public Supabase settings",
        description: [
          "Returns the Supabase project URL and the **anon (public) key**. The admin panel uses them to create a",
          "Supabase client, sign in with Supabase Auth, and manage places and bookings directly in Supabase.",
          "",
          "The anon key is meant to be public: Row Level Security only lets signed-in admins change data.",
          "The secret service key is never returned.",
        ].join("\n"),
        operationId: "getConfig",
        responses: {
          200: {
            description: "Public Supabase settings.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Config" },
                example: { url: "https://abcdefghijklmnop.supabase.co", anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.xxxx" },
              },
            },
          },
          503: errorResponse(
            "The server has no public Supabase settings (`SUPABASE_URL` or `SUPABASE_ANON_KEY` is missing).",
            "The database is not configured on the server.",
          ),
        },
      },
    },

    /* ---------------------------------------------------------------- */
    "/api/images": {
      get: {
        tags: ["Admin panel"],
        summary: "List the built-in photos",
        description: [
          "Returns the photos that ship with the website: the `.jpg`, `.jpeg`, `.png` and `.webp` files in the",
          "`images/` folder. The admin panel offers them in its photo list when a place is created or edited.",
          "",
          "Each item is a path relative to the site root, ready to use as `<img src>` or as a place's `image`.",
          "Photos uploaded through the admin panel are in Supabase Storage and are not listed here.",
        ].join("\n"),
        operationId: "listImages",
        responses: {
          200: {
            description: "Paths of the built-in photos (alphabetical file order).",
            content: {
              "application/json": {
                schema: { type: "array", items: { type: "string", example: "images/issyk-kul.jpg" } },
                example: ["images/ala-archa.jpg", "images/ala-kul.jpg", "images/altyn-arashan.jpg", "images/issyk-kul.jpg"],
              },
            },
          },
          500: serverError,
        },
      },
    },
  },

  /* ==================================================================== */
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "`session.access_token` from `POST /api/auth/login` or `POST /api/auth/register`.",
      },
    },
    schemas: {
      RegisterRequest: {
        type: "object",
        required: ["name", "email", "password"],
        properties: {
          name: { type: "string", minLength: 2, maxLength: 100, description: "Visitor's name: at least 2 characters after trimming.", example: "Anna Müller" },
          email: { type: "string", format: "email", maxLength: 150, description: "Email used to sign in. Stored in lowercase.", example: "anna@example.com" },
          password: { type: "string", format: "password", minLength: 8, maxLength: 72, description: "8–72 characters.", example: "Issyk-Kul-2027" },
        },
      },

      LoginRequest: {
        type: "object",
        required: ["email", "password"],
        properties: {
          email: { type: "string", format: "email", example: "anna@example.com" },
          password: { type: "string", format: "password", example: "Issyk-Kul-2027" },
        },
      },

      Providers: {
        type: "object",
        required: ["email", "google", "facebook", "phone", "telegram", "telegramBotId"],
        properties: {
          email: { type: "boolean", description: "Email and password." },
          google: { type: "boolean", description: "Google (through Supabase)." },
          facebook: { type: "boolean", description: "Facebook (through Supabase)." },
          phone: { type: "boolean", description: "Code by SMS (needs an SMS provider in Supabase)." },
          telegram: { type: "string", nullable: true, description: "Bot username for the Telegram login, or `null` when no bot is configured." },
          telegramBotId: { type: "integer", nullable: true, description: "Bot id, passed to `Telegram.Login.auth({ bot_id })` by the login button, or `null`." },
        },
      },

      PhoneRequest: {
        type: "object",
        required: ["phone"],
        properties: { phone: { type: "string", description: "International format: `+`, country code and number.", example: "+996 700 123 456" } },
      },

      PhoneVerifyRequest: {
        type: "object",
        required: ["phone", "code"],
        properties: {
          phone: { type: "string", description: "The same number as in step 1.", example: "+996700123456" },
          code: { type: "string", pattern: "^\\d{6}$", description: "The 6-digit code from the SMS.", example: "123456" },
        },
      },

      TelegramLoginRequest: {
        type: "object",
        description: "The object the Telegram Login Widget passes to its `data-onauth` callback, unchanged.",
        required: ["id", "auth_date", "hash"],
        properties: {
          id: { type: "integer", description: "Telegram user id.", example: 123456789 },
          first_name: { type: "string", example: "Aibek" },
          last_name: { type: "string", example: "" },
          username: { type: "string", example: "aibek_kg" },
          photo_url: { type: "string", format: "uri" },
          auth_date: { type: "integer", description: "Unix time of the login.", example: 1796700000 },
          hash: { type: "string", pattern: "^[a-f0-9]{64}$", description: "Telegram's signature of the other fields." },
        },
      },

      User: {
        type: "object",
        description: "A visitor account.",
        required: ["id", "email", "phone", "name", "provider", "created_at"],
        properties: {
          id: { type: "string", format: "uuid", description: "Account id in Supabase Auth.", example: exampleUser.id },
          email: { type: "string", format: "email", nullable: true, description: "`null` for accounts made with a phone number or Telegram.", example: exampleUser.email },
          phone: { type: "string", nullable: true, description: "Phone number of accounts made by SMS, else `null`.", example: null },
          name: { type: "string", description: "Name given at registration or taken from Google, Facebook or Telegram. May be empty for phone accounts.", example: exampleUser.name },
          provider: { type: "string", enum: ["email", "google", "facebook", "phone", "telegram"], description: "How the account was created.", example: "email" },
          created_at: { type: "string", format: "date-time", description: "When the account was created.", example: exampleUser.created_at },
        },
      },

      Session: {
        type: "object",
        description: "Tokens of a signed-in visitor.",
        required: ["access_token", "refresh_token", "expires_at", "token_type"],
        properties: {
          access_token: { type: "string", description: "Send as `Authorization: Bearer <access_token>`.", example: exampleSession.access_token },
          refresh_token: { type: "string", description: "Used by the Supabase client to get a new access token.", example: exampleSession.refresh_token },
          expires_at: { type: "integer", description: "When the access token expires (Unix time, seconds).", example: exampleSession.expires_at },
          token_type: { type: "string", enum: ["bearer"], example: "bearer" },
        },
      },

      AuthResult: {
        type: "object",
        required: ["user", "session", "confirmEmail"],
        properties: {
          user: { $ref: "#/components/schemas/User" },
          session: { allOf: [{ $ref: "#/components/schemas/Session" }], nullable: true, description: "`null` when the email must be confirmed first." },
          confirmEmail: { type: "boolean", description: "`true` when Supabase sent a confirmation email and the visitor is not signed in yet." },
        },
      },

      LoginResult: {
        type: "object",
        required: ["user", "session"],
        properties: {
          user: { $ref: "#/components/schemas/User" },
          session: { $ref: "#/components/schemas/Session" },
        },
      },

      MyBooking: {
        type: "object",
        description: "One of the visitor's own booking requests.",
        required: ["id", "created_at", "destination", "arrival", "days", "travelers", "interests", "budget", "message", "status"],
        properties: {
          id: { type: "integer", example: 42 },
          created_at: { type: "string", format: "date-time", description: "When the request was sent.", example: "2026-12-07T10:15:02.511+00:00" },
          destination: { type: "string", description: "May be an empty string.", example: "Song-Kul Lake" },
          arrival: { type: "string", format: "date", example: "2027-06-15" },
          days: { type: "integer", example: 7 },
          travelers: { type: "integer", example: 2 },
          interests: { type: "array", items: { type: "string" }, example: ["Trekking"] },
          budget: { type: "string", example: "Comfort ($40–100/day)" },
          message: { type: "string", example: "" },
          status: {
            type: "string",
            enum: ["new", "contacted", "closed"],
            description: "Set by the team in the admin panel: `new` (received), `contacted`, `closed` (completed).",
            example: "new",
          },
        },
      },

      Place: {
        type: "object",
        description: "A destination shown on the website.",
        required: ["id", "category", "lat", "lng", "image", "photo", "credit", "emoji", "sort", "texts", "updated_at"],
        properties: {
          id: { type: "string", pattern: "^[a-z0-9-]{2,40}$", description: "Unique id: 2–40 lowercase letters, digits and dashes. Used in links such as `destinations.html?place=issykkul`.", example: "issykkul" },
          category: {
            type: "array",
            minItems: 1,
            items: { type: "string", enum: CATEGORIES },
            description: "One or more categories, used by the filters on the Destinations page.",
            example: ["lakes"],
          },
          lat: { type: "number", format: "double", minimum: -90, maximum: 90, description: "Latitude for the map.", example: 42.42 },
          lng: { type: "number", format: "double", minimum: -180, maximum: 180, description: "Longitude for the map.", example: 77.25 },
          image: {
            type: "string",
            description: "Photo: a built-in path (`images/…`, see `GET /api/images`) or a public Supabase Storage URL.",
            example: "images/issyk-kul.jpg",
          },
          photo: { type: "string", description: "Key of a built-in photo in `js/credits.js`, used to show its credit. Empty string for uploaded photos.", example: "issyk-kul" },
          credit: { type: "string", description: "Photo credit typed in the admin panel for uploaded photos. Empty string for built-in ones.", example: "" },
          emoji: { type: "string", description: "Icon shown on the map pin. May be an empty string.", example: "🌊" },
          sort: { type: "integer", description: "Display order: lower numbers come first.", example: 0 },
          texts: {
            type: "object",
            description: `Texts by language code (${LANGUAGES.join(", ")}). \`en\` is always present; other languages may be missing.`,
            required: ["en"],
            properties: Object.fromEntries(LANGUAGES.map((lang) => [lang, { $ref: "#/components/schemas/PlaceText" }])),
          },
          updated_at: { type: "string", format: "date-time", description: "When the place was last changed.", example: "2026-11-04T09:12:31.418+00:00" },
        },
      },

      PlaceText: {
        type: "object",
        description: "A place's texts in one language. Any field may be empty except `title` in English.",
        properties: {
          badge: { type: "string", description: "Short label on the card photo.", example: "Lake" },
          title: { type: "string", description: "Name of the place.", example: "Issyk-Kul Lake" },
          description: { type: "string", description: "One or two sentences about the place.", example: "The \"pearl of Kyrgyzstan\": about 180 km long, at 1,600 m altitude." },
          tags: { type: "array", maxItems: 6, items: { type: "string" }, description: "Short facts shown as chips.", example: ["📍 Issyk-Kul", "☀️ Jun–Sep"] },
        },
      },

      BookingRequest: {
        type: "object",
        description: "Data from the booking form. Required: `name`, `email`, `country`, `arrival`, `days`, `travelers`.",
        required: ["name", "email", "country", "arrival", "days", "travelers"],
        properties: {
          name: { type: "string", minLength: 2, maxLength: 100, description: "Full name: at least 2 characters after trimming. Longer than 100 is cut.", example: "Anna Müller" },
          email: { type: "string", format: "email", maxLength: 150, description: "Email for the reply. Must look like `name@domain.tld` (no spaces).", example: "anna@example.com" },
          phone: {
            type: "string",
            maxLength: 40,
            pattern: "^$|^[+\\d@\\w][\\d\\w\\s()@._-]{4,39}$",
            description: "Optional phone, WhatsApp or Telegram contact. Empty is allowed. Otherwise: 5–40 characters; starts with `+`, `@`, a letter or a digit; then letters, digits, spaces and `( ) @ . _ -`.",
            example: "+49 151 2345678",
          },
          country: { type: "string", minLength: 1, maxLength: 80, description: "Visitor's country as text (the website sends the country name). Must not be empty.", example: "Germany" },
          destination: { type: "string", maxLength: 120, description: "Optional place the visitor is interested in.", example: "Song-Kul Lake" },
          arrival: {
            type: "string",
            format: "date",
            description: "Arrival date as `YYYY-MM-DD`. Must be a real date, not earlier than yesterday (UTC). Yesterday is allowed because of time zones.",
            example: "2027-06-15",
          },
          days: { type: "integer", minimum: 1, maximum: 60, description: "Trip length in days: a whole number from 1 to 60 (the visa-free stay). A numeric string such as `\"7\"` is also accepted.", example: 7 },
          travelers: { type: "integer", minimum: 1, maximum: 30, description: "Number of travellers: a whole number from 1 to 30. A numeric string such as `\"2\"` is also accepted.", example: 2 },
          interests: {
            type: "array",
            items: { type: "string", maxLength: 60 },
            description: "Optional interests. Empty items are dropped, each item is cut to 60 characters, and only the first 10 are kept.",
            example: ["Trekking", "Horse riding"],
          },
          budget: { type: "string", maxLength: 80, description: "Optional budget, as text.", example: "Comfort ($40–100/day)" },
          message: { type: "string", maxLength: 1500, description: "Optional free-text message.", example: "We would like to spend two nights in a yurt camp." },
          language: {
            type: "string",
            maxLength: 5,
            description: `Optional language of the site when the form was sent (${LANGUAGES.join(", ")}). Stored with the request; not checked against the list.`,
            example: "en",
          },
          website: {
            type: "string",
            description: "Spam trap: a hidden form field that must stay **empty** or be left out. If it has a value, the server answers 201 but saves nothing.",
            example: "",
          },
        },
      },

      Config: {
        type: "object",
        required: ["url", "anonKey"],
        properties: {
          url: { type: "string", format: "uri", description: "Supabase project URL.", example: "https://abcdefghijklmnop.supabase.co" },
          anonKey: { type: "string", description: "Supabase anon (public) key.", example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.xxxx" },
        },
      },

      Ok: {
        type: "object",
        required: ["ok"],
        properties: { ok: { type: "boolean", example: true } },
      },

      Error: {
        type: "object",
        description: "Every error response has this shape.",
        required: ["error"],
        properties: { error: { type: "string", description: "Human-readable message.", example: "Please check the form." } },
      },
    },
  },
};
