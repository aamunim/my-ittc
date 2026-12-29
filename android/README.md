# MY ITTC student app (Android)

Kotlin and Jetpack Compose, in English with a Bangla switch: texts are written `say("English")`, with the Bangla in `util/Tongue.kt` (`TongueTest` finds a missing one). Receipts, statements and the ID card stay in English. Students sign in with their roll number and password, or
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
The college's website, whose LMS the app shows, is `https://ittc.edu.bd`; `MY_ITTC_SITE_URL`
(or `my.ittc.site.url`) names another. **Change the default in `app/build.gradle.kts` if the website moves.**
Release signing and versions: see [docs/ci-cd.md](../docs/ci-cd.md).

## Layout

| Path | What |
|---|---|
| `app/src/main/java/bd/edu/ittc/my/api/` | The API client, its answers, and the English text for its error codes |
| `.../session/` | The session: encrypted with a key in the Android Keystore; refreshed before it runs out |
| `.../session/EntryStore.kt` | What the sign-in screen starts with: whose tab (Student, Teacher or Staff), the last name written there (never a password) and the ways in, encrypted the same way. So the screen opens and its tabs change without asking the server |
| `.../sms/` | Fills in the code from the SMS with the student's consent (no SMS permission) |
| `.../AppViewModel.kt` | The flow: start, sign in, (a new password), (pick a student), dashboard, fees, pay, receipts |
| `.../session/SnapshotStore.kt` | The last dashboard and ID card, encrypted the same way: shown at once on the next start, also without a network |
| `.../brand/` | The institute's name, logo and address (from `/v1/institution`), kept on the phone |
| `.../receipt/` | Receipts as PDF (A5, with a QR code to the receipt check page) and saving them to Downloads; the practice teaching portfolio as PDF (A4) |
| `.../learn/`, `.../ui/Learn.kt` | The LMS of students and teachers, drawn by the app from the website's JSON (`docs/app-api.md`); a page the app does not know opens in a WebView (`ui/Learn.kt`); files kept on the phone. A student is signed in with the app's sign-in (`POST /learn/app`), a teacher with the LMS's own (`/learn/login`), kept in the phone's cookies |
| `.../head/`, `.../ui/Attendance.kt`, `.../ui/Leave.kt`, `.../ui/Mine.kt`, `.../ui/Tasks.kt`, `.../ui/HeadDoor.kt` | Staff attendance, for the principal, and for staff the principal gave a sign-in (`Mine.kt`: only their own days, leave and tasks; `HeadDesk.mine`): a sign-in of its own under the sign-in screen, kept apart from a student's (`session/`), pages from `/v1/attendance/*`, the month as PDF and Excel. It opens with the phone's own lock, again after 3 minutes away. Nothing of it is kept on the phone but the office hours |
| `.../PayOptions.kt` | The pay screen's choices, a typed amount, and the gateway charge as the server works it out |
| `.../ui/` | The screens: `SignIn.kt`, `Home.kt` (dashboard and fees), `Pay.kt` (pay, result, receipts), `Frame.kt` (the bar, tabs and menu that stay while pages change), `Kit.kt` (shared pieces), `Theme.kt` |
| `.../util/Format.kt` | Taka, dates; reading roll numbers, phone numbers and codes (Bangla digits too); password rules |

- Nothing is backed up: on a new phone the student signs in again.
- The roll number, mobile number or email of the last sign-in stays on the phone after signing out, until "Not you?" is pressed.
- The kept copy is removed on sign-out. Nothing is paid from it: paying opens only after the server
  has answered.
- HTTPS only.
- News of the LMS: no push service. While the LMS is open to this student or teacher, `learn/News.kt` asks
  the website about every half hour (not from 10 pm to 7 am) and shows what is new. Android may delay it.
- Fees: `DueWatch.kt` asks the API a few times a day and tells, by a notification, three days before a fee is due,
  on its day, and once a week while something is overdue.
- Staff attendance: `head/HeadWatch.kt` asks the API every 15 minutes, only on working days and in office hours, and tells the
  principal once a day who is not there and who had no time of leaving the day before, and once each: someone out too
  long, someone who left early, the device cut off. What was told today is kept by id until sign-out. After the office
  has ended it tells the day in short. With `app/google-services.json` in the build, Firebase wakes the phone when there is
  news (`head/HeadPush.kt`): only after the principal has signed in, and the message names nobody.
- Crashes: `Crash.kt` writes down where the app crashed (kinds of errors and lines, never their messages, no name) and
  tells `POST /count/crash` of the website at the next start. The office sees them in Staff only → Site health. The
  release keeps the names of the code (`-dontobfuscate`), so the lines can be read.
- The oldest version that still works is set in the panel (Settings → The students' app). Its number is the version
  code, in brackets on the Profile page.
- Points a teacher gives to a class without internet are kept encrypted on the phone and sent when it is back.
- The LMS's WebView shows only `/learn` pages of the college's website. Everything else opens in the
  browser, and paying is always the app's own fees page. Signing out removes its cookies and files.
- Paying online: the payment page opens in a Custom Tab (never a WebView). `myittc://payment?tran=…`
  brings the student back from it; closing the tab works too. The app then asks the API about that
  payment every 3 seconds for about two minutes. Only the server, told by the gateway, decides
  that a payment went through.
