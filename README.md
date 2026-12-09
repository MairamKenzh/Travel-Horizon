# Travel Horizon

A travel guide to Kyrgyzstan for foreign tourists, in 6 languages, with booking requests sent to
Telegram, visitor accounts and an admin panel. Data and logins are handled by [Supabase](https://supabase.com).

## Setup

Requires [Node.js](https://nodejs.org) 24.

### 1. Supabase

1. Create a project.
2. In the **SQL Editor**, run `supabase/schema.sql`, then `supabase/seed.sql` (the 17 starting places).
3. In **Authentication → Users**, create your admin user.
4. Make that user an admin (a login alone gives no access), replacing the email:

   ```sql
   insert into public.admins (user_id, role)
   select id, 'admin' from auth.users where email = 'you@example.com'
   on conflict (user_id) do update set role = 'admin';
   ```

5. **Authentication → URL Configuration:** set **Site URL** to your site's address
   (for example `https://travel-horizon.onrender.com`) and add `http://localhost:3000/**` and
   `https://<your-site>/**` to **Redirect URLs**. Email confirmation links open `/account.html`.
6. **Authentication → Sign In / Providers → Email:** decide whether new visitors must confirm their email.
   Supabase's built-in email service sends only a few emails per hour, so for a demo or a class project
   switch **Confirm email** off (visitors are signed in right after registering). Leave it on if you
   set up your own SMTP server.

Already have a database from an older version? Run `supabase/add-user-accounts.sql` once to add
visitor accounts (it links booking requests to accounts).

**Free projects are paused** after about a week without activity. If the site shows no places and the
server log says `ENOTFOUND <project>.supabase.co`, open the project in the Supabase dashboard and press
**Restore**. If the project was deleted, create a new one, repeat the steps above, and put the new keys in
`.env.local` and in Render's environment variables.

### 2. Telegram

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. Send your bot any message, or add it to a group that should receive requests.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `chat.id` from the response.

### 3. Run

Copy `.env.example` to `.env.local` (or `.env`), fill it in, then:

```bash
npm install     # first time only
npm start
```

- Website: <http://localhost:3000>
- Visitor account (register / sign in): <http://localhost:3000/account.html>
- Admin panel: <http://localhost:3000/admin.html>
- API documentation (Swagger UI): <http://localhost:3000/api-docs>; raw OpenAPI JSON: <http://localhost:3000/api-docs.json>

## Visitor accounts

Visitors can create an account on `/account.html` (name, email, password) and sign in. Signed-in visitors:

- see all the trip requests they sent and their status (Received, We contacted you, Completed), which the
  team sets in the admin panel;
- get their name and email filled in on the trip request form.

Signing in is optional: guests can still send requests. The header shows **Sign in** or the visitor's
name on every page. Accounts live in Supabase Auth; a visitor account has no admin rights unless it is
added to the `admins` table.

### Other ways to sign in

The account page shows a button for each method that is switched on (`GET /api/auth/providers`).
Accounts made these ways see their requests in the same account page.

| Method | How to switch it on |
|---|---|
| **Telegram** | Works with the booking bot (`TELEGRAM_BOT_TOKEN`). In [@BotFather](https://t.me/BotFather): `/setdomain` → choose the bot → `travel-horizon.onrender.com`. The button only works on that domain, not on localhost. |
| **Google** | [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → Create credentials → OAuth client ID → Web application. Authorized redirect URI: `https://<project>.supabase.co/auth/v1/callback`. Paste the Client ID and secret in Supabase → Authentication → Sign In / Providers → Google. |
| **Facebook** | [Meta for Developers](https://developers.facebook.com/apps) → Create app → Facebook Login. Valid OAuth redirect URI: `https://<project>.supabase.co/auth/v1/callback`. Paste the App ID and secret in Supabase → Providers → Facebook. Until the app is published (Live), only its admins and testers can sign in. |
| **Phone (SMS)** | Supabase → Providers → Phone, with an SMS provider (Twilio, Vonage, MessageBird or Textlocal). SMS are paid. |

For Google and Facebook, also add `https://travel-horizon.onrender.com/**` to Supabase → Authentication →
URL Configuration → Redirect URLs.

Telegram accounts are created by the server (Supabase has no Telegram sign-in) with a made-up address
`telegram-<id>@telegram.travel-horizon.onrender.com`, which is never shown or emailed.

## Admin panel

- **Places:** add, edit or delete destinations, with texts in 6 languages, a photo, categories and a map location.
- **Bookings:** read requests, set their status (new, contacted, closed), or delete them. Requests from
  signed-in visitors are marked "registered user".
- **Account:** change your password.

To add or remove an admin, use Supabase: **Authentication → Users** and the `admins` table.

## How it works

| Part | Where |
|---|---|
| Website, places API, booking requests, Telegram | `server.js` (Express) |
| Tables, security rules, photo storage | `supabase/schema.sql` |
| Starting places | `supabase/seed.sql` |
| Admin panel (talks to Supabase directly) | `admin.html`, `js/admin.js`, `css/admin.css` |
| Public site | `*.html`, `css/style.css`, `js/main.js` |
| Visitor account page | `account.html`, `js/account.js` |
| Translations of the fixed site text | `js/i18n/*.js` |

| Method | URL | Purpose |
|---|---|---|
| GET | `/api/places` | List places |
| POST | `/api/bookings` | Send a booking request (validated, saved, then sent to Telegram) |
| POST | `/api/auth/register` | Create a visitor account |
| POST | `/api/auth/login` | Sign in, returns a session (access token) |
| GET | `/api/auth/providers` | Which sign-in methods are switched on |
| POST | `/api/auth/phone`, `/api/auth/phone/verify` | Sign in with a code by SMS |
| POST | `/api/auth/telegram` | Sign in with the Telegram Login Widget |
| GET | `/api/auth/me` | The signed-in visitor (needs `Authorization: Bearer <token>`) |
| GET | `/api/my/bookings` | The visitor's own requests (needs the token) |
| GET | `/api/config` | Public Supabase settings for the admin panel and the visitor's session |
| GET | `/api/images` | Built-in photos offered in the admin panel |

Full documentation of every endpoint (fields, validation rules, status codes, examples, Try it out) is at
`/api-docs`. The spec lives in `docs/openapi.js`: update it whenever you change an endpoint in `server.js`.

**Security:** Row Level Security lets anyone read places, and only accounts in `admins` change places or
photos and read bookings; a signed-in visitor can read only their own bookings. Visitors can't write to
the database directly: registration, sign-in and bookings go through the server,
which holds `SUPABASE_SERVICE_KEY` and `TELEGRAM_BOT_TOKEN`. Keep both out of the browser and out of Git.

A booking is saved before the Telegram message is sent, so it isn't lost if Telegram is down. The admin
panel marks such requests as "not sent to Telegram".

## Putting the site online (Render)

1. Push the project to GitHub.
2. On [render.com](https://render.com): **New → Blueprint** → choose the repository.
3. Enter the 5 values from your `.env` when Render asks for them, then deploy.

Every push to GitHub updates the site. On the free plan the site sleeps after 15 minutes without
visitors and takes up to a minute to wake up. All data is in Supabase, so restarts lose nothing.

Opening the HTML files directly (without `npm start`) still shows the site, but with the places built
into `destinations.html`, and bookings and the admin panel don't work.
