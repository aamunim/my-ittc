# MY ITTC student app (Android)

Kotlin and Jetpack Compose, in English. Students sign in with their roll number and password, or
with their mobile number and an SMS code (whichever the office turned on in the panel), and the app
opens on a dashboard with a tile for each module (fees for now). The app talks only to the MY ITTC API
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
| `app/src/main/java/bd/edu/ittc/my/api/` | The API client, its answers, and the English text for its error codes |
| `.../session/` | The session: encrypted with a key in the Android Keystore; refreshed before it runs out |
| `.../sms/` | Fills in the code from the SMS with the student's consent (no SMS permission) |
| `.../AppViewModel.kt` | The flow: start, sign in, (a new password), (pick a student), dashboard, fees, pay, receipts |
| `.../session/SnapshotStore.kt` | The last dashboard and ID card, encrypted the same way: shown at once on the next start, also without a network |
| `.../brand/` | The institute's name, logo and address (from `/v1/institution`), kept on the phone |
| `.../receipt/` | Receipts as PDF (A5, with a QR code to the receipt check page) and saving them to Downloads |
| `.../PayOptions.kt` | The pay screen's choices, a typed amount, and the gateway charge as the server works it out |
| `.../ui/` | The screens: `SignIn.kt`, `Home.kt` (dashboard and fees), `Pay.kt` (pay, result, receipts), `Kit.kt` (shared pieces), `Theme.kt` |
| `.../util/Format.kt` | Taka, dates; reading roll numbers, phone numbers and codes (Bangla digits too); password rules |

- Nothing is backed up: on a new phone the student signs in again.
- The kept copy is removed on sign-out. Nothing is paid from it: paying opens only after the server
  has answered.
- HTTPS only.
- Paying online: the payment page opens in a Custom Tab (never a WebView). `myittc://payment?tran=…`
  brings the student back from it; closing the tab works too. The app then asks the API about that
  payment every 3 seconds for about two minutes. Only the server, told by the gateway, decides
  that a payment went through.
