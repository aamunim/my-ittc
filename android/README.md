# MY ITTC student app (Android)

Kotlin and Jetpack Compose. Students sign in with their own mobile number and an SMS code, and
the app opens on their fees. The app talks only to the MY ITTC API
([docs/app-api.md](../docs/app-api.md)); it holds no database address or key.

## Build

Needs JDK 17 or newer and the Android SDK (platform 36).

```sh
./gradlew lint testDebugUnitTest assembleDebug
```

The API address comes from `MY_ITTC_API_URL` in the environment (CI), or from
`my.ittc.api.url=https://<project-ref>.supabase.co/functions/v1/app-api` in `local.properties`
(git-ignored). Without either, the app is built against a placeholder that answers nothing.
Release signing and versions: see [docs/ci-cd.md](../docs/ci-cd.md).

## Layout

| Path | What |
|---|---|
| `app/src/main/java/bd/edu/ittc/my/api/` | The API client and its answers |
| `.../session/` | The session: encrypted with a key in the Android Keystore; refreshed before it runs out |
| `.../sms/` | Fills in the code from the SMS with the student's consent (no SMS permission) |
| `.../AppViewModel.kt` | The flow: start, number, code, (pick a student), fees |
| `.../ui/` | The screens |
| `.../util/Bangla.kt` | Bangla digits, taka, dates; reading phone numbers and codes |

- Nothing is backed up: on a new phone the student signs in again.
- HTTPS only.
- `myittc://payment?tran=…` brings the student back from the pay page after paying online.
