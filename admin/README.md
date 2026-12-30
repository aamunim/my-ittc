# MY ITTC admin panel

The office's web panel for MY ITTC: students, courses and batches now; fees, the payment
counter, approvals, reports and the receipt designer next. Next.js 16 (App Router) on the
MY ITTC Supabase project ([supabase/README.md](../supabase/README.md)). Bangla throughout.

Everything the panel does goes through the signed-in staff member's own session, so the
database's row level security and RPC checks decide what they may see and do. The one exception
is the staff page (super admins only): inviting staff, reading their sign-in and 2FA state and
removing a lost 2FA factor need Auth's admin API, so the server holds the service_role key in
`SUPABASE_SERVICE_ROLE_KEY`. It is read only in `src/lib/supabase/admin.ts` (a `server-only`
module), never reaches the browser, and the staff table itself is still written through the
signed-in user's session (row level security and the audit log apply).

## Running it

Node 22 or newer.

```sh
cd admin
npm ci
cp .env.example .env.local   # then fill in the two values
npm run dev                  # http://localhost:3000
```

| Variable | What |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | The project URL (Supabase → Project Settings → API) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The project's anon (publishable) key. Never the service_role key. |
| `PUBLIC_SITE_URL` | The panel's public address, e.g. `https://admin.ittc.edu.bd`. Printed in every receipt's QR; required in production. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only, never `NEXT_PUBLIC_`. Needed by the staff page to invite staff and reset 2FA, and to write the sign-in log and lock-outs; without it the page says so and those buttons are off, and sign-ins are not logged. |
| `WEBSITE_URL` | Optional. The college website, whose LMS gives an exam its subjects and class attendance. Default `https://ittc.edu.bd`. |
| `EMERGENCY_ALLOWED_IPS` | Optional. Addresses (comma separated; IPv4 ranges like `203.0.113.0/28` work) that always get past the panel's IP list, even if the list in Settings is emptied by mistake. Kept here, not in the panel, so nobody can remove it from inside. The IP list itself needs `SUPABASE_SERVICE_ROLE_KEY`, and trusts the visitor address Vercel puts in `X-Real-IP`; hosted anywhere else, the panel must sit behind a proxy that sets that header itself. |

`.env.local` is never committed. Checks, the same as CI runs (`.github/workflows/admin.yml`):

```sh
npm run lint
npm run typecheck   # next typegen, then tsc
npm test            # vitest: form rules, search, formatting, safe redirects
npm run build
```

### After a migration

`src/lib/database.types.ts` is generated from the database. Regenerate it when a migration
changes a table, view or function the panel uses (Supabase CLI v3), then format it:

```sh
supabase gen types --remote=<project ref> --schema public > src/lib/database.types.ts
npx prettier --write src/lib/database.types.ts
```

Keep the comment at the top of the file.

## Supabase settings the panel needs

In the Supabase dashboard of the project:

- **Authentication → URL Configuration**
  - Site URL: the panel's address, e.g. `https://admin.ittc.edu.bd`.
  - Redirect URLs: `https://admin.ittc.edu.bd/auth/confirm` only. No wildcards, no preview
    domains, no localhost. Email links always go to the Site URL, so a reset asked for on a
    development copy still opens the real panel.
- **Authentication → Email Templates (required).** Point the links at `/auth/confirm` with a
  token hash. The default links do not reach the panel's sign-in: without this, an invited
  staff member lands on the login page with nothing set up.
  - Invite user: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`
  - Reset password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
- **Authentication → Multi-Factor:** TOTP (authenticator app) on. Staff cannot do anything
  without it while `app_settings.require_staff_mfa` is on.
- **Authentication → Sign In / Providers:** leave "Allow new users to sign up" on: it is one
  switch for every provider, and the student app's phone sign-in needs it. Someone who signs
  up by email on their own gets an account with no staff row and sees nothing.

## Adding a staff member

1. Supabase → Authentication → Users → **Invite user** with their email.
2. They open the email link, set up 2FA in an authenticator app (Google Authenticator,
   Microsoft Authenticator…), then choose a password. Set up 2FA with them in person, so nobody
   else can do it on their account first.
3. Until step 4 they see "অ্যাক্সেস নেই" with their User ID. A super admin adds the staff row
   with that ID, in the SQL editor for now (a staff page comes later):

   ```sql
   insert into public.staff (user_id, full_name, role)
   values ('<user id>', '<name>', 'cashier');  -- super_admin, accounts, cashier or viewer
   ```

A staff member who loses their phone: a super admin removes their factor (Authentication →
Users → the user → delete the MFA factor); they set up 2FA again at the next sign-in.

## How it is put together

| Path | What |
|---|---|
| `src/proxy.ts` | Refreshes the session cookie on every request and sends signed-out visitors to `/login` |
| `src/lib/auth.ts` | `requireStaff()` (signed in, 2FA done, has a staff role) and `requireRole()`; every admin page and action calls one |
| `src/lib/roles.ts` | Which roles may do what in the panel (mirrors the database's rules) |
| `src/app/login/…`, `auth/confirm`, `forgot-password`, `account/password` | Sign-in, 2FA set-up and check, email links, password reset |
| `src/app/(admin)/…` | The panel: dashboard, students, courses and batches, fee set-up |
| `src/app/(admin)/fees/…` | Fee heads, fee plans (the plan editor), and the money actions: a plan or an extra charge for one student or a whole batch |
| `src/lib/fee-plan.ts`, `money.ts` | Checks a plan and amounts the same way the database does; turns database errors into messages |
| `src/lib/student-form.ts` | Checks a student form the same way the database does, so errors show next to the field |
| `src/lib/say.ts` | The panel's two languages: `say("English", "বাংলা")` (see below) |
| `src/lib/format.ts` | Taka, digits, dates and times in Asia/Dhaka, in the reader's language; `printed` is always Bangla |

The database is the real gatekeeper: the panel's role checks only decide what to show, and
a request it lets through is still refused by row level security if the role may not do it.

## The two languages

The panel is in English unless the reader presses "বাংলা" (top bar, account menu on phones,
sign-in page, payment page). The choice is kept in the `panel_language` cookie for a year.

- Write every text as `say("English", "বাংলা")`, on the server and in the browser alike.
- Never call `say()` while a module loads (`const X = say(…)` at the top of a file): the
  language is known only while a page is being made. Use a function or a getter, and
  `generateMetadata()` for titles. `language.test.ts` fails on both this and Bangla left alone.
- What is printed or saved stays Bangla in either language: receipts, ID cards, SMS and the
  names of instalments. Use `printed`, `PRINTED_METHOD_NAMES`, `instalmentName()`.
- On the server `say.ts` reads the cookie through an internal Next.js import
  (`workUnitAsyncStorage`). Check it after every Next.js upgrade.

## Known trade-offs

- **Sign-in rate limits are shared.** Sign-in, 2FA codes and password resets reach Supabase
  from the panel's server, and Supabase limits attempts per IP address, so someone hammering
  the login page can make everyone wait a few minutes. Whoever hosts the panel should limit
  requests per visitor to `/login` and `/forgot-password` (Vercel firewall, or nginx
  `limit_req` on our own server). The limit never makes guessing a password easier.
- **Email links sign in on open.** A link in an email someone else sent could sign a staff
  member into that person's account, which has no staff row and sees nothing. Link-checking
  mail scanners can use up a link; the person then asks for a new one.
- **No script Content-Security-Policy yet** (only framing, plugins, `<base>` and form targets
  are limited); it needs a nonce on every page.

## Hosting (Vercel)

1. Vercel → **Add New → Project** → import `aamunim/my-ittc`.
2. **Root Directory:** `admin`. Framework preset: Next.js (build and start commands stay as they
   are). **Settings → General → Node.js Version:** 22.x.
3. **Settings → Environment Variables**, for **Production** only:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (production project) and
   `PUBLIC_SITE_URL` (`https://admin.ittc.edu.bd`), and `SUPABASE_SERVICE_ROLE_KEY` (Supabase →
   Project Settings → API Keys) for the staff page. Never give the service_role key a
   `NEXT_PUBLIC_` name, and never add it to Preview.
4. **Settings → Domains:** add `admin.ittc.edu.bd`, then at the domain's DNS add the CNAME
   record Vercel shows.
5. Preview deployments (every branch) would run without these variables and fail to sign
   in: turn them off (**Settings → Git**, or **Deployment Protection**).
6. **Firewall:** if the plan offers rate limiting, limit requests per visitor to `/login` and
   `/forgot-password` (see Known trade-offs).
7. **Region:** `admin/vercel.json` runs the panel's server in Singapore (`sin1`), next to the
   Supabase project (Southeast Asia). Every page asks the database several things; with the
   server on another continent each question costs a few hundred milliseconds. If the Supabase
   project ever moves, change the region there to match.

Then set the Supabase URL configuration and email templates above to the same address.
