# MY ITTC app API (v1)

The student app talks only to this API. It never connects to a database and holds no database
address or key. Today the API is the `app-api` Supabase Edge Function of the accounts project:

```
https://<project-ref>.supabase.co/functions/v1/app-api
```

A domain of our own can be put in front of it later without changing the app's paths.

## Modules

| Path | Module | Backend |
|---|---|---|
| `/v1/auth/...`, `/v1/me`, `/v1/config` | Sign-in and who you are | Accounts (this repository) |
| `/v1/students/<id>/...`, `/v1/payments/...` | Fees and payments; the profile, ID card and statement | Accounts (this repository) |
| `/v1/academic/...` | Academic | Later, a separate system with its own admin panel |

## Conventions

- JSON in and out, UTF-8. Every answer has `Cache-Control: no-store`.
- Signed-in routes need `Authorization: Bearer <access_token>`.
- Errors look like this, with a fitting HTTP status:

  ```json
  { "error": { "code": "too_many_requests", "message": "<Bangla text for the screen>", "retry_after": 60 } }
  ```

- Error codes:

  | Code | Status |
  |---|---|
  | `invalid_request` | 400 |
  | `invalid_phone` | 400 |
  | `invalid_code` | 400 |
  | `too_many_requests` | 429, with a `Retry-After` header |
  | `not_registered` | 403 |
  | `unauthorized` | 401 |
  | `not_found` | 404 |
  | `method_not_allowed` | 405 |
  | `unavailable` | 503 |
  | `failed` | 500 |
  | `online_disabled` | 409: online paying is off; pay at the office |
  | `invalid_amount` | 400 |
  | `amount_exceeds_due` | 409 |
  | `installment_not_due` | 409 |
  | `partial_not_allowed` | 409: pay a whole installment or the whole due |
  | `amount_too_small`, `amount_too_large` | 409: the gateway's limits |
  | `too_many_attempts` | 429: twenty payment attempts an hour per student |
  | `gateway_error` | 502: the gateway would not open a page |

  Show `message` as it is. Act on `code`. On `unauthorized`, refresh the session once; if that fails, go back to sign-in.
- Breaking changes get a new version prefix (`/v2`). New fields may appear at any time, so the app must ignore fields it does not know.

## Routes

### `GET /v1/health`
Answers `{ "ok": true, "api_version": 1 }`.

### `GET /v1/config`
Answers:

```json
{
  "api_version": 1,
  "min_version": 1,
  "institution": { "name_bn": "...", "name_en": "...", "profile_hash": "<md5>" },
  "modules": { "fees": true, "academic": false },
  "login": { "password": false, "otp": true }
}
```

If the app's own version code is below `min_version`, it asks the student, teacher or staff member to update.
The super admin sets `min_version` in the panel: Settings → The students' app.

`login` says which ways in are open; the office sets them on the panel (Settings → App):
- `password`: the roll number and a password. Off by default.
- `otp`: the SMS code. Always on while `password` is off. While `password` is on, the office chooses whether the SMS code stays as a second way in ("forgot password").

Turning a way off also ends what the sessions made through it can see: their `/v1/me` answers `not_registered`, and the app goes back to its sign-in screen.

`institution.profile_hash` changes whenever the office changes the institute's profile (Settings → Institution: names, address, phone, web, receipt footer, logo). Keep the profile from `/v1/institution` and fetch it again only when the hash changes.

### `GET /v1/home?student=<id>` (signed in)
What the app shows on opening, in one request:

```json
{ "config": { ... }, "students": [ { ... } ], "student_id": "...", "fees": { ... }, "profile": { ... }, "card": { ... }, "helplines": [ ... ], "exams": [ ... ] }
```

`config` is as `/v1/config`, `students` as `/v1/me`, `fees` as the fees route, `profile` and `card` as theirs (without the outer key). `student` is optional. The answer is for that student if the signed-in person may see them, else for their only student; with several and none asked for, `student_id` and all after it are null. `exams` is as the exams route (without the outer key). `profile`, `card` or `exams` may be null if it could not be read. Errors are as for `/v1/me`; this route never answers `not_found`, so an app can take `not_found` to mean a server that does not have it yet and use the single routes.

### `GET /v1/helplines` (signed in)
The numbers the office set on the panel (Settings → App), in its order. Also in `/v1/home` as `helplines` (null if they could not be read).

```json
{ "helplines": [ { "title": "Principal", "name": "...", "phone": "01XXXXXXXXX" } ] }
```

### `GET /v1/institution`
The institute's profile, public (the same as on printed receipts and the receipt check page):

```json
{ "institution": { "name_bn": "...", "name_en": "...", "address": "...", "phone": "...", "web": "...", "receipt_footer": "...", "logo": "data:image/png;base64,..." } }
```

`logo` is a data: URL (PNG, JPEG or SVG, up to about 200 KB), or null. Any field but `name_bn` may be null.

### `POST /v1/auth/otp/request`
- Body: `{ "phone": "01XXXXXXXXX" }`. Any common form works, including `+880` and Bangla digits.
- Answer: `{ "sent": true, "retry_after": 60 }`.
- `otp_login_off` when the SMS code is not a way in now (see `/v1/config`). Also from `verify`.
- The app is for students. Only a student's own number on file gets an SMS; a guardian's number does not. An unknown number gets the same answer, so the app cannot be used to find out whose number is on file.
- Limits:
  - One code a minute and five an hour per number.
  - Twenty asks an hour per IP.

### `POST /v1/auth/otp/verify`
- Body: `{ "phone": "01XXXXXXXXX", "code": "123456" }`.
- Answer:

  ```json
  {
    "session": { "access_token": "...", "refresh_token": "...", "expires_in": 3600, "expires_at": 1767000000, "token_type": "bearer" },
    "students": [ { "id": "...", "student_code": "ST-0001", "full_name": "...", "course": "...", "batch": "...", "status": "active" } ]
  }
  ```

- Usually one student. Several students can share one number (e.g. siblings with the family phone); the app then asks which one.
- At most eight tries per number in 15 minutes.
- If the number has no student, the answer is `not_registered`.
- Keep the tokens in encrypted storage (Android Keystore).

### `POST /v1/auth/password/login`
- Body: `{ "roll": "ITTC-25-0042", "password": "..." }`. The roll number is the student's code, any case.
- Answer: `{ "session": { ... }, "must_change_password": false, "students": [ { ... } ] }`, one student.
- The office sets the first password on the panel. With it, `must_change_password` is `true` and `students` is empty: the app asks for a new password at once (`/v1/auth/password/change`). Until then every other signed-in route answers as if there were no student, and `/v1/me` answers `password_change_required`.
- A wrong roll number and a wrong password get the same answer, `invalid_login`.
- Limits:
  - Five wrong passwords in a row lock that roll number for 15 minutes: `account_locked`, with `retry_after`.
  - Thirty failed tries an hour per IP: `too_many_requests`.
- `password_login_off` when the office has it off.
- The password lives only in Supabase Auth, hashed. The account behind it has a random address nobody reads (`<random>@students.invalid`; random, so nobody can ask Auth directly and skip the limits); the student never sees it.

### `POST /v1/auth/password/change` (signed in)
- Body: `{ "current_password": "...", "new_password": "..." }`.
- Answer: `{ "session": { ... }, "students": [ { ... } ] }`. A new session: keep it, the old one is ended.
- The new password: 8 to 72 bytes, not the roll number, not one character over and over (`weak_password`), not the current one (`same_password`).
- A wrong current password is `wrong_password` and counts toward the lock.
- Only for a student signed in with a password; others get `not_found`.

### `POST /v1/auth/refresh`
- Body: `{ "refresh_token": "..." }`.
- Answer: `{ "session": { ... } }`. A refresh token works once; keep the new one.
- `unauthorized`: the sign-in is over. `unavailable`: Supabase Auth is busy or down; keep the session and try again.

### `POST /v1/auth/logout` (signed in)
Ends this session only; the person's other phones and browsers stay signed in. Answers `{}`.

### `GET /v1/me` (signed in)
Answers `{ "students": [ ... ] }`, the same shape as in `verify`.

### Fees and payments (signed in)

`<id>` is a student's `id` from `/v1/me`. Any other student answers `not_found`. Amounts are taka, as JSON numbers.

#### `GET /v1/students/<id>/fees`

```json
{
  "student": { "id": "...", "student_code": "ST-0001", "full_name": "...", "course": "...", "batch": "...", "status": "active" },
  "totals": { "charged": 5000, "discounted": 0, "paid": 3000, "balance": 2000, "payable": 2000 },
  "installments": [
    { "id": "...", "label": "কিস্তি ১", "due_on": "2027-01-10", "charged": 3000, "discounted": 0, "paid": 3000, "balance": 0, "status": "paid" }
  ],
  "due_now": [ { "id": "...", "label": "কিস্তি ২", "due_on": "2027-02-10", "due": 2000 } ],
  "online": { "enabled": true, "partial_allowed": false, "charge_percent": 0, "gateway": "moneybag", "test_mode": false },
  "today": "2027-01-10",
  "hide_fees": true,
  "late_fees": [ { "installment_id": "...", "amount": 200, "from": "2027-02-16" } ]
}
```

- `hide_fees`: the office's rule that the amounts are covered (panel: Settings → The students' app; on from the start). The app then shows no total, covers the amount to pay now until the phone's own lock is opened, and blocks screenshots there. An app that knows how sends the header `X-Covers-Fees: 1` with every request, and while the rule is on it gets less:
  - `totals` holds only `payable`, the sum of what is to be paid now;
  - `due_now` holds the installments due by today or, with none, the next one;
  - `installments` have no amounts, only `id`, `label`, `due_on` and `status`.

  Without the header the answer is always the whole one (an older app, and the website's LMS, which needs to know what is overdue).
- `status` of an installment: `paid`, `overdue`, `partly_paid` or `due`. Cancelled installments are left out.
- `payable` is the most that can be paid now. `due_now` lists what each installment needs now; these are the choices on the pay screen.
- `partial_allowed`: the office has let this student pay another amount (for one payment, or until turned off). False for everybody else: offer only the installments and the whole due. Without it `partial_not_allowed` answers any other amount; the sum of the first whole installments, oldest first, is accepted.
- `online.enabled` false: show "pay at the office" and no pay button.
- `charge_percent` above 0: the gateway's charge is added on top of the amount, and the student pays it. Show the total before paying.
- `test_mode`: the gateway is in its test mode and takes no real money. Show a warning.
- `today` is the date in Bangladesh by the server's clock: count the days left from it, not from the phone's clock.
- `late_fees`: for each installment still owing, the next late fee the office's nightly run would add, and the first day it would (`from`). The same rules as the run: the late fee setting, its grace days and second step, and the exemptions. Empty when late fees are off. A `from` on or before `today` means it is added at the next run unless the installment is paid first.

#### `GET /v1/students/<id>/receipts`

```json
{ "receipts": [ {
  "id": "...", "receipt_no": "...", "kind": "payment", "purpose": "fee", "amount": 3000, "method": "online",
  "received_at": "2027-01-05T10:00:00+06:00", "cancelled": false,
  "verify_url": "https://<panel>/verify/<token>",
  "lines": [ { "label": "কিস্তি ১", "fee_head": "টিউশন ফি", "amount": 3000 } ]
} ] }
```

- `purpose`: `fee`, `service` (a testimonial, a certificate …) or `old_due`. Only `fee` is part of the fee account; the lines of the others name the service. Their `label` and `fee_head` are in English, with the Bangla name in `fee_head_bn`.

Newest first. `kind` is `payment` or `refund`. Show a cancelled receipt struck through. `verify_url` is the public check page the QR on the printed receipt opens; it is null until the panel's address is set.

#### `GET /v1/students/<id>/payments`
`{ "payments": [ { "tran_id", "amount", "charge", "status", "source", "created_at", "finished_at", "receipt_id", "receipt_no" } ] }`: online attempts of the last 90 days, at most 50, newest first. `status` is `started`, `paid`, `failed` or `cancelled`.

#### `POST /v1/students/<id>/pay`
- Body: `{ "amount": 2000, "installment_id": "..." }`. `installment_id` is optional: it is the installment paid first.
- Answer: `{ "checkout_url": "https://...", "tran_id": "ITTC..." }`.
- Steps for the app:
  1. Open `checkout_url` in a Custom Tab (the browser), never in a WebView. The student pays on the gateway's own page.
  2. The gateway brings the student back to the panel's pay page. It shows the result and a button **MY ITTC অ্যাপে ফিরে যান**, which opens `myittc://payment?tran=<tran_id>`. The app registers the `myittc` scheme, host `payment`.
  3. Whether the student comes back by that link or closes the tab, the app asks `GET /v1/payments/<tran_id>`.
- The payment counts only when the gateway confirms it to our server; the app never decides it. A receipt is made at that moment.

#### `GET /v1/students/<id>/profile`
`{ "profile": { "id", "student_code", "full_name", "phone", "guardian_name", "guardian_phone", "blood_group", "admitted_on", "status", "course", "batch", "session", "campus", "photo" } }`. Read only: the office changes the details. `photo` is null when there is no photo, else a tag that changes when the photo does; keep the photo and fetch it again only when the tag changes.

#### `GET /v1/students/<id>/photo`
The photo itself (`image/jpeg`, about 300 x 360), or `not_found` when there is none. Read from the private photo store with the student's own sign-in.

#### `GET /v1/students/<id>/id-card`
`{ "card": { "status", "serial", "issued_on", "verify_url", "color", "valid_until" } }`.
- `status`: `none` (the office has not printed a card yet), `valid`, `inactive` (the student is not studying now) or `revoked` (the last card was cancelled and no new one yet). Show anything but `valid` as not valid.
- `verify_url` is the printed card's QR, its public check page (`<panel>/c/<token>`); null for a cancelled card or before the panel's address is set.
- `color` (`#RRGGBB`) and `valid_until` come from the card design on the panel; either may be null.

#### `GET /v1/students/<id>/statement`
`{ "totals": { "charged", "discounted", "paid", "balance" }, "lines": [ { "date", "kind", "reversal", "installments", "heads", "receipt_no", "method", "debit", "credit", "balance" } ] }`: the same account statement the panel prints, oldest first. Entries written together are one line (a payment by its receipt). `kind` is `charge`, `late_fee`, `discount`, `payment` or `refund`; `debit` adds to what is owed, `credit` takes off it, `balance` runs after each line. `paid` is net of refunds. `hide_fees` is here too: while it is on, an app that sends `X-Covers-Fees` gets `totals` null and only the `payment` and `refund` lines, without `balance`.

#### `GET /v1/students/<id>/exams`
`{ "exams": [ { "id", "name", "starts_on", "subjects", "routine_url", "may_sit", "attendance", "opens_on", "state", "allowed", "installment_id", "fee", "fee_due_on", "need_fee", "fee_left", "need_dues", "dues_left", "dues_since", "need_photo", "has_photo" } ] }`: the exams the office finished the list of and decided this student on, the next one first, until the office closes the exam (at most 60 days after its first day).
- `state` is the first thing in the way of the admit card: `not_allowed`, `inactive` (not studying), `fee`, `dues`, `photo`, `waiting` (all done; opens on `opens_on`) or `open`.
- `dues_left` is what is left of other installments due on or before the first exam day, the oldest due on `dues_since`. `installment_id` is the exam fee's installment, for paying it.
- `allowed`: the principal gave special permission; money and photo do not stop the card, but are still owed.

#### `GET /v1/students/<id>/exam-card?exam=<exam id>`
`{ "card": { "exam", "subjects", "card_no", "name", "student_code", "course", "batch", "session", "verify_url", "signature" } }`: what is printed on the admit card. `not_found` unless the exam's `state` is `open`. `verify_url` is its QR, the public check page (`<panel>/e/<token>`), which says at any time whether the card is still good. The first call is noted, so the office sees who took theirs.

#### `GET /v1/payments/<tran_id>`
`{ "payment": { "tran_id", "student_id", "amount", "charge", "status", "created_at", "finished_at", "receipt_id", "receipt_no" } }`.
- `started`: not confirmed yet. Ask again after a few seconds, for up to about two minutes; then say it may take a few minutes and to check the receipts later.
- `paid`: show the receipt number.
- `failed` or `cancelled`: no money was taken.

### `POST /v1/learn/wake`

Called by the website, not by the app: `{ "phones": [<Firebase token>] }`, at most 400. Each is sent a message with nothing in it but "ask for the news". Answers `{ "gone": [...] }`, the tokens that are no longer in use. It needs no secret: whoever holds a token can do no more than wake that phone.

### Staff attendance (the principal, and the staff's own)

Not for students or teachers, nor for the panel's staff sign-in: every route but `login` answers `not_principal` to anyone else. The principal has all but the `my-` routes; one of the staff, with the sign-in the principal gave, only the `my-` ones, which are always about themselves. It has nothing to do with the website or the LMS. All are `POST` with a JSON body; times are `HH:MM` and days `YYYY-MM-DD`, by the clock in Dhaka.

- `/v1/attendance/login` `{ "email", "password" }` gives `{ "session", "name", "must_change_password", "kind", "web" }`. `email` is the principal's email, the mobile number of one of the staff, or the email of their staff sign-in to the website when the principal linked it (`save-web`): then `password` is the website's, `web` is that email, and the session is the one of their attendance. The principal's own email may be a staff sign-in to the website as well: then either password opens attendance, once they have chosen their own in place of the office's, and `web` is that email. It is no sign-in to the website, which asks for its own code. `kind` is `principal` or `staff`. With `must_change_password`, nothing else works until `/v1/attendance/password` `{ "current_password", "new_password" }`, which gives a new session. Five wrong passwords lock it for 15 minutes. `/v1/auth/refresh` and `/v1/auth/logout` are the same as a student's.
- `me` answers who is signed in: `name`, `email` (the principal's email, or the mobile number of one of the staff), `must_change`, `kind`, and for the staff `web`, the email of the website linked to them. The college's website asks it to open the teacher's part of staff who teach too (`POST /learn/app/teacher` there, with the same token).
- The rest answer `{ "data" }`:

| Route | Body | Data |
|---|---|---|
| `day` | `day` (today when left out) | `day`, `today`, `off_why`, `hours`, `device`, `tell`, `now`, `no_out` (who had no time of leaving on the last day before today), `people` with `status`, `came`, `went`, `late_min`, `corrected`, `why`, `until`, `marked`, `inside_min`, `outside_min`, `outs`, `early_min`, `state`, `out_since`, `no_out`, `leave_kind`, `phone`, `usual` (of those not seen today: when they come as a rule, in minutes after midnight, by at least five days of the last thirty; else null) |
| `month` | `month` (any day in it) | each person's `days`, `on_time`, `late`, `absent`, `leave`, `duty`, `late_min`, `inside_min`, `outside_min`, `outs`, `early`, `no_out`, up to today, and `line`: a letter for each day from the first on (`o` on time, `l` late, `a` absent, `v` leave, `d` duty, `w` not come yet, `-` a holiday or not on the list). And `self`: what the principal set for themselves, `name`, `from`, `to`, `what` (`leave`, `duty`, `present`, `time` or `not_out`), `leave_kind`, `at`, `button`, `why` |
| `insight` | `month` | the month against the one before (`now`, `before`), `weekdays`, and `people` with `finds`: what stands out ([kinds in the migration](../supabase/migrations/20270208090000_attendance_insight.sql)) |
| `trend` | `person`, `month` | the last six months of one person: `days`, `on_time`, `late`, `absent`, `came` (minutes after midnight), `inside`, `outside` (minutes a day), `whole` (the days those are of) |
| `times` | `month` | every time in and out of everyone, with `name` and `day` |
| `person` | `person`, `month` | the person, and `days` as in `day`, each with its `times`: `at`, `kind`, `button`, `made`, `why`, `added` |
| `add-time` | `person`, `day`, `at`, `button` (`in`, `out`, `break_out`, `break_in`), `why` | a missed time, or what the record of that minute was |
| `remove-time` | `id` (a time's `added`) | |
| `mark` | `person`, `from`, `to`, `kind`, `came`, `went`, `why`, `leave_kind` | `kind`: `present`, `leave`, `duty`, or `device` to take a correction back; `leave_kind`: `casual` (when left out) or `medical` |
| `leave` | `year` | `casual`, `medical`: the days a year for everyone (null: not said); `people`, each with `casual` and `medical`: `due`, `own` (their own number, or null), `before` (taken before the app was in use), `taken` (with `before`) |
| `leave-person` | `person`, `year` | the same of one person; `absent` and `leave`: days until today without leave and with it; `leaves`: `from`, `to`, `days`, `kind`, `why` |
| `leave-count` | `person`, `from`, `to`, `leave_kind` | what the days would use up: `days` (the working ones), `off`, and `years`: `year`, `due`, `taken`, `days` |
| `save-leave` | `year`, `casual`, `medical` | counts from that year on |
| `save-leave-person` | `person`, `year`, `casual`, `medical` (null: as everyone), `before_casual`, `before_medical` | |
| `answer-leave` | `id`, `allow`, `why` | allowed, it is a leave as `mark` gives; the person's phone is woken |
| `save-leave-ask` | `on` | whether the staff may ask in the app |
| `give-sign-in` | `person` | `login` (their mobile number) and a first `password`, told once; the one before stops at once. `phone_needed`, `phone_taken` |
| `take-sign-in` | `person` | |
| `save-web` | `person`, `email` (empty: taken off) | links the email of their staff sign-in to the website, which then opens their attendance too. `web_unknown`: no active staff account has it; `web_taken` |
| `save-me` | `person` | the principal says who of `people` they are. Then the `my-…` of going out, the day, the month and the leave answer for them too; until then `not_found`. What they set for themselves is marked `by_self` |
| `tasks` | | `today`, `people` (`signs_in`: has a sign-in), `tasks`: those not finished, and those finished in the last 30 days: `id`, `person`, `name`, `title`, `due`, `state` (`open`, `sent`, `back`: sent back, `done`), `things`, `ticked`, `photos`, `photo` (needed), `weekly`, `late` (days), `backs`, `sent_at`, `has_comment` |
| `task` | `id` | the same with `list` (`id`, `text`, `done`), `pictures`, `comment`, `answer` |
| `give-task` | `people`, `title`, `things` (up to 20), `due`, `photo`, `weekly` | each of them gets one; their phones are woken |
| `answer-task` | `id`, `ok`, `why` | approves it, or sends it back |
| `end-weekly`, `remove-task` | `id` | it does not come again; or it goes with its photos |
| `task-month` | `month` | of the tasks due in it, for each person: `given`, `on_time`, `late` (finished), `not_yet` |
| `settings` | | `hours`, `holidays`, `people`, `tell`, `device`, and `unknown`: numbers the device sent that are nobody's |
| `save-hours` | `starts`, `late_after`, `ends`, `weekly_off` (0 Sunday to 6 Saturday) | counts from today; the days before keep theirs |
| `save-week` | `starts`, `ends` (seven each, Sunday first), `late_after`, `weekly_off` | the office time of every day of the week, as `hours.days` gives it; counts from today. `hours.starts` and `hours.ends` are those of the day asked for. `save-hours` sets one time for all days |
| `save-own-hours` | `person`, `starts`, `ends` (seven each, Sunday first), `weekly_off` | the office time of one of the staff alone, from today on; the three null: as the office again. `late_after` and the holidays stay everybody's |
| `save-tell` | `absent_at`, `cut_off`, `out_min` (0: off), `early`, `no_out`, `summary` | the last four stay as they are when left out |
| `save-phone` | `token` | Firebase's address of this phone, to be woken when there is news |
| `test-push` | `token` | wakes this phone now; `push_off` when the server has no Firebase key or Firebase refused |
| `save-looks` | `once_min`, `guess` | |
| `save-outs` | `ask`, `late_ask`, `grace` (minutes), `tell`, `reasons` (1 to 12) | the rules for going out |
| `out-month` | `month` | `reasons` (`reason`: null for none, `times`, `min`), `people` (`times`, `min`, `late`, `none`) and `outings`, every one |
| `answer-out` | `id`, `ok` | "I did not go out": yes leaves that look at the device out of the day; their phone is woken |
| `save-holiday` | `from`, `to`, `title` (left out: the holiday is taken away) | |
| `save-person` | `id` (left out: a new one), `name`, `post`, `phone`, `device_no` | |
| `remove-person` | `id` | the days until now stay in the reports |

The staff's own (`day`, `month`… without the `my-` are the principal's):

| Route | Body | Data |
|---|---|---|
| `my-day` | | `today`, `now`, `person`, `hours`, `off_why`, `day` (as a day of `person`, its `times` too, or null), `leave` (`casual`, `medical`), `tasks` (not finished, or approved in the last three days), `answers`: leave answered in the last week |
| `my-month` | `month` | as `person` |
| `my-leave` | `year` | as `leave-person`, with `open` (may they ask) and `asks`: the last twenty, `answer`: null, `allowed` or `refused` |
| `my-count` | `from`, `to`, `leave_kind` | as `leave-count` |
| `my-ask` | `from`, `to`, `leave_kind`, `why` | the principal's phone is woken. `already_asked`, `asks_closed`, `no_working_day` |
| `my-out` | `out` (the time the device has), `reason`, `note`, `until`, `not_back` | why they went out and until when; sent again it changes that, a later `until` is counted in `more`. `reason_needed`, `until_needed`, `until_passed`, `out_late` (the time and the minutes allowed are over) |
| `my-out-late` | `out`, `reason`, `note` | why it took longer |
| `my-not-out` | `out`, `why` | says they did not go out; the principal's phone is woken. From the principal it counts at once, and `why` is needed (`reason_needed`) |
| `my-ask-back` | `id` | takes back what is not answered yet |
| `my-phone` | `token` | as `save-phone` |
| `my-tasks`, `my-task` | , `id` | as `tasks` and `task` |
| `my-tick` | `id` (of a thing), `on` | |
| `my-send-task` | `id`, `comment` | `not_ticked`, `photo_needed`; the principal's phone is woken |
| `my-remove-photo` | `photo` | |

- `POST /v1/attendance/my-photo?task=<id>` takes a JPEG of up to 1 MB as the body, five for a task; `GET /v1/attendance/photo/<id>` gives it, to the principal and the one whose task it is.
- `POST /v1/attendance/new-voice` (the principal) takes a recording, MP4 (AAC) of up to 4 MB, as the body. It is kept, written down word for word, and answered as `voice`: `id`, `made_at`, `seconds`, `heard`, `own`, with `problem`: null, or why it could not be written down (`voice_off`: the key is not set or not accepted, `voice_busy`, `unavailable`); the recording is kept all the same. It can take two minutes.
  - `heard`: `[{ "t", "s", "e", "sure" }]`, a word with the space after it, when it begins and ends in seconds, and false when it was not heard clearly. Null: not written down yet. It is never changed; `own` is the principal's own version beside it.
  - `voice-again` `{ id }` tries again; `voice` `{ id }` reads one; `save-voice` `{ id, own }` keeps their own version (empty: back to what was heard); `remove-voice` `{ id }`. `GET /v1/attendance/voice/<id>` gives the sound.
  - `voice-tasks` `{ id }` has tasks proposed out of the words: `tasks`: `[{ title, people, who, due, at, photo, weekly, things, said }]` and `rest`, the words that ask for work but fit no task. `people` empty: nobody on the list was meant for sure (`who`: as it was said); `due` empty: no day was said. Nobody is told of them. Errors: `nothing_said`, `ai_off` (the key or the model is not set or not accepted), `ai_busy`, `ai_failed`. `voice` then has them as `drafts` until the words are changed, and `given`.
  - `give-tasks` `{ tasks, voice, hear }` gives up to 30 tasks, all of them or none, and wakes the phones of those who get one. A task is as proposed, with everything filled in (`at` and `things` can be empty). `voice`: what they were made of, or null; it can be given once (`already_given`). `hear`: they may hear the recording.
  - `voices` `{}`: what was said and not given yet. `ahead` `{}`: for the next 60 days, `off` (closed days) and `away` (who is on leave or duty when).
  - `task` and the tasks in lists have `at`, the hour a task is due by, or null; `task` has `said`, the principal's words it was made of.
  - Recordings go after 30 days, or when the last task they belong to is finished. One sign-in may have 200 written down a day (`too_many_requests`).
- `POST /v1/attendance/my-voice?task=<id>` takes the same recording from the one whose task it is, as their answer (one for a task, a new one takes its place): `id`, `problem`. `my-remove-voice` `{ id }` (the task's) takes it away. `task` and `my-task` have `voice` (the principal's recording, `{ id, seconds }`, when they may hear it) and `reply` (`{ id, seconds, text }`).
- `my-more-time` `{ id, due, why }` asks for a later day (`time_asked`: asked already, `week_over`: a weekly task has to be done before the next one); the principal's phone is woken. `answer-time` `{ id, ok, why }` answers it; yes moves the task. Tasks have it as `more`: `{ state, due, why, answer, at }`, `state` `asked`, `given` or `refused`, or null. `times` in `day`: the tasks it waits for.
- `POST /v1/attendance/ask` (the principal) `{ q }`, at most 500 letters, is answered out of the records (`attendance_facts`: today, this month and the last, the last two weeks day by day, days of leave left, tasks): `answer`, and `people`, whom it speaks of: `[{ id, name, month }]` with the counts of this month as the database has them. Errors: `ask_off`, `ai_busy`, `ask_failed`, `too_many_requests`. Nothing of it is kept.
- `POST /v1/attendance/dictate` (the principal, the staff) takes a recording like `new-voice` and gives its words back as `text`; the recording is not kept. Errors: `voice_off`, `voice_busy`, `unavailable`, `too_many_requests`.
- `profile` `{}` (the principal, the staff) is one's own: `kind` (`principal` or `staff`), `name`, `login`, `hours`, `last_login_at`, `password_set_at`; for the staff `id`, `post`, `phone`, `device_no`, `from_day` and `month` (counts until today) too, for the principal `people`, how many are on the list.
- A weekly task's next one is made when somebody looks after the last was due. `late` goes by the day it was first sent, so waiting for the principal makes nobody late.

- `tasks` in `day`: those that wait to be checked. `asks` in `day` and `leave`: what waits for the principal's answer: `id`, `person`, `name`, `post`, `kind`, `from`, `to`, `days` (the working ones), `why`, `left` (days left of that leave before it, or null) and `others` (who else is away on one of the days). `phone` in `day`'s `people`: the number to call, or null. `sign_in` in `settings`' `people`: `must_change`, `last_login_at`, or null.
- `status`: `on_time`, `late`, `duty` (outside work), `leave`, `absent`, `off` (a holiday), `waiting` (today, not seen yet), `ahead` (still to come).
- `kind` of a time: `came`, `out`, `back`, `left`, or `seen` (no button, with guessing off). `made`: `button`, `guess` (no button was pressed: taken as the other of the one before) or `principal`. The device's own record is never changed.
- `inside_min` and `outside_min` are null when a day has no time of coming or leaving; today they count until now. `state`, today only: `in`, `out` or `left`.
- The last time out is the leaving when Check Out was pressed, or the office has ended, or (without a button) the day is over.
- `outings` in `day`, `my-day` and the days of `person`: each going out in office hours, `out`, `back`, `gone` (left for the day), `min`, `reason`, `note`, `until`, `not_back`, `more`, `late_min`, `late_reason`, `late_note`, `denied` (`asked`, `yes` or `no`), `denied_why`, and `needs`: what they still have to write, `why` or `late` (today only). `out_rules`: `ask`, `late_ask`, `grace`, `tell`, `reasons`.
- `me` in `day` and `settings`: who of `people` the principal is, or null. Their own going out is asked about as anyone's (`needs`, and the wake `mine` on their phones), but no news tells them of themselves. `by_self` on a day of `person` and on each of its `times`: the correction is the principal's own, about themselves.
- An office time of one's own: `hours` of each in `people` of `settings` (null: as the office), `starts` and `ends` on everybody's days, and `hours` in `my-day` and `profile` is the staff's own. `reach` in `day` and `settings`: as `hours`, from the first who starts to the last who ends, closed only when nobody works. `off_why` of `day` is the weekly holiday only when nobody is due.
- `early_min`: left before the end by more than the minutes allowed for being late.
- News at once: `attendance-in` wakes the phones with a data message, `about`: `attendance` (ask for `day` and tell what is new), `mine` (who went out: one of the staff asks for `my-day`, the principal for `day`) or `test`. It names nobody. `tell.push` says whether the last one went through; the app asks every 15 minutes besides.
- `device.state`: `ok`, `cut_off`, `quiet` (it sends only when someone comes, so silence says nothing) or `none`.

## The LMS's pages as data

The LMS is on the college's website (`<site>/learn`, Bangla under `<site>/bn/learn`). The app draws the pages itself, from the same addresses. A trainee's:

1. `POST <site>/learn/app` with `Authorization: Bearer <access_token>` and `{ "student", "after", "bangla" }` gives `start`, an address that works once, within two minutes.
2. `GET start` with a cookie jar and a `User-Agent` holding `MyIttcApp/<version>` signs in: a session cookie.
3. Any page with `Accept: application/json` answers with what it would show (`website/app/Support/LearnJson.php`), and always with `page`, `csrf`, `unread` and `fee`. Words, numbers and days are ready in the page's language.
4. A form is sent to the page's own address with `Accept: application/json` and `X-CSRF-TOKEN`. It answers `{ "ok", "notice", "to" }`: words to show, and the page it leads to. What is not right answers 422 with `errors`.

- `page: "closed"` or `shut: true`: closed until the fee is paid.
- 401: sign in again from step 1.
- A quiz under way (`page: "answer"`) does not say which option is right.
- `page: "blocks"` (classes on Google Meet, [google-meet.md](google-meet.md)) is drawn as it comes: `blocks` of the kinds `say`, `sum`, `counts`, `rows` and `press`; `again`: ask once more after so many seconds. A `say` may have `choices`: each `pick` is one press, sent to its `to`. `POST learn/online` answers `{ "open" }`, Google's own page, which goes to the phone's browser and never to a WebView.
- `page: "move"` (`learn/move/<class>/<day>`, a teacher): one class of one day is moved. Times of day are minutes after midnight; `busy` is what is in the way. `POST` to `send`: `to` (day), `at` (`HH:MM`), or `none: 1` when the new day is not decided; `why`; `sure: 1` after a warning. `DELETE` puts it back. `page: "held"`: which class it was that was held on another day, answered with `pick`.
- The header `X-Phone` on `POST learn/app` and `GET learn/app/news` is this phone's Firebase token. When a class is moved the website wakes those phones, and the app asks for the news itself.
- New fields may be added at any time. A field is not taken away or given another meaning while an app that reads it is in use.

A teacher has no sign-in to the app, only to the LMS:

1. `GET <site>/learn/login` gives `csrf` and `open`. `POST` there with `{ "who": <mobile number>, "password" }`. Only teachers: a trainee's roll is answered as wrong.
2. `to: "learn/login/password"`: the password is the office's. `GET` that page for a new `csrf`, then `POST` `{ "current", "new", "new_confirmation" }`.
3. The session cookie is good for 30 days. `POST <site>/learn/logout` ends it.
4. The pages are read and filled in as a trainee's (`website/app/Support/LearnTeacherJson.php`). What is made or changed (an assignment, a quiz, a question of the bank, a lesson, a material) comes as a form: `send`, `press`, `fields` and `drop`. The app draws whatever fields there are.
5. The teachers' repository (`<site>/teachers`) opens with the same session (`website/app/Support/RepoJson.php`). `teachers/<id>` has all classes of a subject with their files; `?ahead=1` brings it without marking its notice as read. The forms are at `teachers/edit/class/<id>`, `teachers/edit/files/<id>` and `teachers/edit/item/<id>`. With `each: true` the files go in one request each, and `count` says how many there are.

## For the academic system

The access token is a Supabase Auth JWT of the accounts project. It can be checked without
calling us, against the project's signing keys at `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json`.

This works only once the project uses asymmetric JWT signing keys (Supabase → Project Settings → JWT Keys). With the legacy shared secret, the academic system must ask `GET /v1/me` with the token instead.

- `sub`: the person.
- `phone`: their confirmed number.

Students are the same in both systems by **`student_code`**. The accounts system stays the
master record for students (name, phone, course). The academic system reads them through a
server-to-server API (to be designed with the academic module).
