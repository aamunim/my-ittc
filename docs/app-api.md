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
| `/v1/fees/...` | Fees and payments | Accounts (next PR) |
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
  "institution": { "name_bn": "...", "name_en": "..." },
  "modules": { "fees": true, "academic": false }
}
```

If the app's own version code is below `min_version`, it asks the student to update.

### `POST /v1/auth/otp/request`
- Body: `{ "phone": "01XXXXXXXXX" }`. Any common form works, including `+880` and Bangla digits.
- Answer: `{ "sent": true, "retry_after": 60 }`.
- Only a student's or guardian's number on file gets an SMS. An unknown number gets the same answer, so the app cannot be used to find out whose number is on file.
- Limits:
  - One code a minute and five an hour per number.
  - Twenty asks an hour per IP.

### `POST /v1/auth/otp/verify`
- Body: `{ "phone": "01XXXXXXXXX", "code": "123456" }`.
- Answer:

  ```json
  {
    "session": { "access_token": "...", "refresh_token": "...", "expires_in": 3600, "expires_at": 1767000000, "token_type": "bearer" },
    "students": [ { "id": "...", "student_code": "ST-0001", "full_name": "...", "course": "...", "batch": "...", "status": "active", "relation": "self" } ]
  }
  ```

- `relation` is `self` or `guardian`. One guardian number can have several students.
- At most eight tries per number in 15 minutes.
- If the number has no student, the answer is `not_registered`.
- Keep the tokens in encrypted storage (Android Keystore).

### `POST /v1/auth/refresh`
- Body: `{ "refresh_token": "..." }`.
- Answer: `{ "session": { ... } }`. A refresh token works once; keep the new one.

### `POST /v1/auth/logout` (signed in)
Ends the session. Answers `{}`.

### `GET /v1/me` (signed in)
Answers `{ "students": [ ... ] }`, the same shape as in `verify`.

## For the academic system

The access token is a Supabase Auth JWT of the accounts project. It can be checked without
calling us, against the project's signing keys at `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json`.

This works only once the project uses asymmetric JWT signing keys (Supabase → Project Settings → JWT Keys). With the legacy shared secret, the academic system must ask `GET /v1/me` with the token instead.

- `sub`: the person.
- `phone`: their confirmed number.

Students are the same in both systems by **`student_code`**. The accounts system stays the
master record for students (name, phone, course). The academic system reads them through a
server-to-server API (to be designed with the academic module).
