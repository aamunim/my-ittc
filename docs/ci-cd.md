# CI/CD

What runs on GitHub Actions, and what has to be set up in GitHub for it to work.

## Workflows

| Workflow | When | What |
|---|---|---|
| **Database** (`database.yml`) | Push that touches `supabase/`, and every PR | Builds a fresh database from the migrations on Postgres 16 and runs the SQL tests. On a PR it also fails if a migration that is already on `main` was edited, renamed or deleted, if a new one is badly named, or if a new one would run before an existing one. |
| **Deploy database** (`deploy-database.yml`) | By hand only, to **production**, from `main` only | Runs the Database tests, shows which migrations are new (dry run), applies them with `supabase db push`, then deploys Edge Functions if there are any. A run from another branch fails. |
| **Sleep mode** (`sleep-mode.yml`) | By hand, by the owner, from `main` | The switch that lets Claude merge and deploy while the owner sleeps ([below](#sleep-mode)). Changes nothing by itself. |
| **Backup** (`backup.yml`) | Every night at 2:17 in Dhaka, and by hand | Sends an encrypted copy of the database and the students' photos to the college's own storage ([backup.md](backup.md)). Keeps nothing on GitHub. Until environment `backup` is filled in, the nightly run only says so. |
| **Watch** (`watch.yml`) | Every hour, and by hand | Opens the website, the LMS sign-in and the admin panel's sign-in. When one does not open in four tries, the run fails and GitHub emails about it. No secret, changes nothing. |
| **Secrets scan** (`secrets-scan.yml`) | Every push and PR | Fails if a key file is tracked (keystore, `google-services.json`, `.env`, service account JSON) or the admin panel uses a `NEXT_PUBLIC_…SERVICE_ROLE` variable, then runs gitleaks over the whole history. |
| **Admin panel** (`admin.yml`) | Push or PR that touches `admin/` | `npm ci`, lint, type check, tests, `next build` with placeholder Supabase settings. Does nothing until `admin/package.json` exists. |
| **Android** (`android.yml`) | Push or PR that touches `android/` | Lint, unit tests and a debug APK (kept 7 days as a download). Uses a fake `google-services.json`. Does nothing until `android/gradlew` exists. |
| **Android release** (`android-release.yml`) | By hand only, from `main` | Signed release APK (to install on a phone straight away) and bundle (AAB, for Google Play), both on the real API, kept 30 days with the R8 mapping file. Uploads the AAB to a Google Play track only when "Upload to Google Play" is ticked (off by default). |
| **Website** (`website.yml`) | Push or PR that touches `website/` | Code style, `composer audit`, tests. From `main` it then packs a release, which the hosting server fetches by itself ([below](#how-the-website-is-deployed)). |

The admin panel is deployed by Vercel itself, from `main`, not by a workflow here (set-up in
[admin/README.md](../admin/README.md#hosting-vercel)).

Dependabot opens one weekly PR that bumps the GitHub Actions above.

## Sleep mode

**Actions → Sleep mode → Run workflow**: `ON` and for how many hours. It ends by itself; run it with
`OFF` to end it sooner. The newest run on `main` is the switch (`.github/scripts/sleep-mode.sh` reads it).

While it is ON, Claude does the work the owner has listed in the chat, and nothing else:

- **Before every merge and every deploy** it runs `sleep-mode.sh`. OFF or unreadable means stop.
- **It merges** only its own PRs for the listed work, with the review done and every check green.
- **Database:** a PR with a migration is merged only if `python3 .github/scripts/check-additive.py <files>`
  passes: new tables, columns, functions, and nothing that changes or removes data. Then *Deploy
  database* with **Sleep mode** ticked, which checks the switch and the migrations again.
- **Website:** merging deploys it, its own migrations (`website/database/migrations`) included, and no
  script reads those. A PR with one that changes or drops existing data or columns waits for the owner.
- **If something breaks:** revert it by a PR, merge that, stop the rest and tell the owner. A migration
  cannot be reverted this way, so it stops and says so.
- **Left for the owner:** other people's PRs, migrations that fail the check, Google Play, secrets,
  payment and SMS settings, and the switch itself. Claude never turns it on.
- **At the end** it reports in the chat what was merged, deployed and left.

The switch is a rule Claude keeps, not a lock on GitHub: Claude works with the owner's GitHub access.
Only the database deploy is enforced by the workflow.

## Environments, variables and secrets

Create these environments in **Settings → Environments**: `production`, `website` for the
institute's website ([below](#website-the-institutes-website)) and, for Sleep mode, `production-sleep`. There is no staging project.
Give `production`:

- **Required reviewers** (yourself at least), so every production database deploy and every
  Play release waits for a click.
- **Deployment branches and tags → Selected branches → `main`**, so nothing from another branch
  can reach the production database or the signing key. This setting is what enforces it; the
  workflows only stop a run started from the wrong branch by mistake (a branch can edit its
  own copy of a workflow).

Secret values go only into these GitHub screens, never into chat, issues or files.

### `production` (the Supabase project)

| Kind | Name | Value |
|---|---|---|
| Variable | `SUPABASE_PROJECT_REF` | The project's reference id (the 20 letters in its dashboard URL) |
| Secret | `SUPABASE_ACCESS_TOKEN` | A personal access token from supabase.com → Account → Access Tokens. Also used to set the student app's Auth settings (phone sign-in, Send SMS hook and its secret, rate limits; see `supabase/README.md`) |
| Secret | `SUPABASE_DB_PASSWORD` | The project's database password |

If any of these is missing, the deploy fails and says what is missing.

### `production-sleep` (only for Sleep mode)

The same variable and two secrets as `production`, **without** required reviewers. Limit it to the
`main` branch, as above: here that rule is the only thing between another branch and the database.
Without this environment Sleep mode still merges, and database deploys wait for the owner.

### `backup` (the nightly backup)

Limited to the `main` branch, **without** required reviewers. What goes in it: [backup.md](backup.md).

### `website` (the institute's website)

Limit it to the `main` branch, as above. It holds one variable and no secret: `WEB_URL`, the site's
address with no `/` at the end, used only to see that a new release has come online.

#### How the website is deployed

The host's firewall does not let GitHub's machines in over SSH, so the server fetches releases itself.

**On GitHub** (`website.yml`), when a merge to `main` touches `website/`, or by **Actions → Website →
Run workflow**: the tests run, then the files with their packages are put in the release named
`website` (**Releases** on the repository's page; it makes a tag `website` and keeps the newest three
builds). It holds only this public code, no setting. The last job waits until the site shows the new release.

**On the server**, a cron job runs `website/deploy/update.sh` every five minutes. In cPanel → **Cron
Jobs** choose "Once Per Five Minutes" and this command, one line:

```sh
cd $HOME/ittc-web && { [ -f update.sh ] || { curl -fsSL -o update.new https://raw.githubusercontent.com/aamunim/my-ittc/main/website/deploy/update.sh && mv update.new update.sh; }; } && bash update.sh > /dev/null 2>&1
```

It fetches the script once; after that every release brings its own. When there is a new release it:

1. downloads it, checks its sha256, and checks PHP and `.env`, the database and the mailbox (`website/deploy/check.php`);
2. unpacks it in `releases/<commit>`; `.env` and `storage/` (uploads, logs) stay outside the releases;
3. makes `APP_KEY` if it is empty, migrates the database, puts the first texts in once, and opens the
   home and login pages there. If any of this fails, visitors keep the old release;
4. points `current` at it. `public_html/<last part of APP_URL>` is a link to its `public/`. A real
   folder of that name with files in it is never touched. For the domain itself see below;
5. opens the page from outside, and goes back to the release before if it shows an error;
6. copies the old website's files, each once (`php artisan site:import-old`);
7. keeps this release and the one before it. Each is some 7,000 files and 45 MB of the hosting plan's
   limits, so during a deploy there must be room for a third. If there is none, `status.txt` says so.

**What happened** is in `ittc-web/status.txt` (cPanel → File Manager), in Bangla; the details are in
`ittc-web/storage/logs/deploy.log`. A release that failed is tried again after 15 minutes, or at once
when `.env` changes. One that visitors saw broken is not: the next release replaces it. To try the
same one again, delete the file `ittc-web/failed`.

A changed `.env` is read within five minutes. It needs `SUPABASE_URL` and `SUPABASE_ANON_KEY`
(Supabase → Project Settings → API; the anon or publishable key, **never** the service_role or secret
key): without them the site works but nobody can enter Staff only.

The website's own PHP must be 8.3 or newer, in cPanel → Select PHP Version (or MultiPHP Manager).

**Moving to the domain's root**, in place of the old website. Nothing has to be deleted for it.

1. In cPanel take a full backup of the old website (its files and its database) and download it.
2. In `ittc-web/.env` make it `APP_URL=https://ittc.edu.bd` (no folder, no `/` at the end) and save.
3. Within five minutes `update.sh` puts `website/deploy/root.htaccess` in place of `public_html/.htaccess`
   (the one that was there is kept as `ittc-web/old-site.htaccess`), opens the home page and one more from
   outside, and only then lets the site use the address. If they do not open, everything is put back.
   `status.txt` says which.

From then on search engines are let in; `/ittc-web/…` leads to the same page at the root, but still
answers the installed app, which knows only that address; the old website's addresses lead to the pages
that have the same now (`website/config/old-site.php`); and none of the old website's PHP can be opened.
Its pictures and documents still open while `public_html/wp-content/uploads` is there.

To go back, give `APP_URL` its `/ittc-web` again: the old website returns within five minutes, as long
as its files and database are there.

Once all is well the old website can be deleted from `public_html`. **Keep `ittc-web`, `.htaccess`,
`.well-known` and `cgi-bin`** (the first two come back by themselves within five minutes if deleted).
`WEB_URL` may stay as it is: the check follows the redirect.

### `production` only (Android release)

| Secret | Value |
|---|---|
| `ANDROID_UPLOAD_KEYSTORE_BASE64` | The upload keystore (`.jks`) as one line of base64 (below) |
| `ANDROID_UPLOAD_STORE_PASSWORD` | Keystore password |
| `ANDROID_UPLOAD_KEY_ALIAS` | Key alias |
| `ANDROID_UPLOAD_KEY_PASSWORD` | Key password |
| `GOOGLE_SERVICES_JSON` | To wake the principal's phone at once when staff attendance has news: the whole `google-services.json` of Firebase's Android app `bd.edu.ittc.my`, pasted as is. Without it the release is built all the same, and that phone asks every 15 minutes. The server's half is the edge function secret `FIREBASE_SERVICE_ACCOUNT` ([supabase/README.md](../supabase/README.md)) |
| `PLAY_SERVICE_ACCOUNT_JSON` | The Play Console service account's JSON key, pasted as is (only needed to upload) |
| `APP_API_URL` | The student app's API: `https://<project-ref>.supabase.co/functions/v1/app-api` (or a domain of your own in front of it). The app gets no database address or key. |

Making the base64 line from the keystore, on your own computer:

```powershell
# Windows PowerShell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("upload.jks")) | Set-Clipboard
```

```sh
base64 -w0 upload.jks     # Linux
base64 -i upload.jks      # macOS
```

Keep the keystore and its passwords backed up outside GitHub as well (Play App Signing lets
Google reset a lost upload key, but it takes days).

## Building the app by hand

GitHub → **Actions** → **Android release** → **Run workflow**: branch `main`, a version name
such as `1.0.0`, and leave "Upload to Google Play" unticked to only build. When the run is green,
open it and download under **Artifacts**:
- `MY-ITTC-<version>-apk` (about 1.5 MB): the zip holds `MY-ITTC-<version>.apk`. Copy it to a
  phone and open it (allow installing from this source).
- `my-ittc-play-<version>` (larger): `app-release.aab` for Play Console (the first upload by hand,
  below) and `mapping.txt`, which turns crash reports back into readable code: keep it.

The `my-ittc-debug-apk` from the **Android** check is about 12 MB, because a debug build is not
shrunk: use it only for testing, never hand it to students.

Once the app is installed from Google Play (signed by Play App Signing), an APK from here cannot
be installed over it: remove one before installing the other.

## Google Play

- Turn on **Play App Signing**; the keystore above is the *upload* key.
- **The first upload must be done by hand** in Play Console (create the app, upload the first
  AAB from this workflow's download). Google's API cannot create an app.
- Create a service account in Google Cloud, invite its email in Play Console → Users and
  permissions with "Release to testing tracks" (and production when needed), and save its JSON
  key as `PLAY_SERVICE_ACCOUNT_JSON`.
- `versionCode` is 1000 + run number × 10 + attempt (attempts above 9 count as 9), so every run
  and its first eight re-runs get a larger one; after that, start a new run. Renaming the workflow file restarts the run number: don't.
- Uploads to `production` are created as **drafts**; send them for review in Play Console.
  While the app itself is still a draft in Play Console (never published), Play accepts only
  draft releases: upload to `internal` by hand from the console until the first review passes.

## Contracts the code must keep

**Android (`android/`, when it is written).** The workflows expect:

- `./gradlew` in `android/`, an `app` module, Java 17.
- Tasks `lint`, `testDebugUnitTest`, `assembleDebug`, `bundleRelease`.
- `app/google-services.json` read from the module folder when it is there (CI writes it; it is git-ignored), by `build.gradle.kts` itself, without Google's plugin.
- The release signing config reads environment variables `MY_ITTC_UPLOAD_STORE_FILE`,
  `MY_ITTC_UPLOAD_STORE_PASSWORD`, `MY_ITTC_UPLOAD_KEY_ALIAS`, `MY_ITTC_UPLOAD_KEY_PASSWORD`.
- Gradle properties `-PversionCode` and `-PversionName` set the version.
- `MY_ITTC_API_URL` (environment) goes into `BuildConfig` (`API_URL`); without it the build uses `my.ittc.api.url` from `local.properties`, else a placeholder. The app talks only to that API ([docs/app-api.md](app-api.md)); it has no Supabase URL or key.
- The app opens `myittc://payment?tran=…` (the pay page's way back after paying online).
- R8 on for release, so `app/build/outputs/mapping/release/mapping.txt` exists.

**Admin panel (`admin/`).** `package.json` scripts `lint`, `typecheck`,
`test` (each optional) and `build`; a committed `package-lock.json`; Supabase settings from
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. The service_role key, if the
server ever needs it, is a server-only variable without the `NEXT_PUBLIC_` prefix.

**Database.** Migrations are named `YYYYMMDDHHMMSS_name.sql` and never edited once on `main`
(see [supabase/README.md](../supabase/README.md)).

## Recommended branch protection for `main`

Settings → Branches (or Rulesets) → `main`:

- Require a pull request.
- Require the checks **Database tests**, **Migration guard** and **Secrets scan**. These
  run on every PR. Don't make **Admin panel / check** or **Android / check** required: they run
  only when their folder changes, and a required check that never runs blocks the merge.
- Require branches to be **up to date** before merging, so two PRs that each add a migration
  can't land in the wrong order.
