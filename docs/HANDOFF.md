# MY ITTC: নতুন এজেন্টের জন্য হ্যান্ডঅফ

শেষ হালনাগাদ: ২০২৬-১২-১৫। এই ফাইলটা পুরো পড়ে কাজ শুরু করুন। তারপর পড়ুন:
- [README.md](../README.md)
- [admin/README.md](../admin/README.md)
- [supabase/README.md](../supabase/README.md)
- [docs/ci-cd.md](ci-cd.md)

## ১. প্রকল্প এক নজরে

ITTC (একটা প্রশিক্ষণ প্রতিষ্ঠান) ছাত্রদের ফি আর পেমেন্টের জন্য নিজস্ব সিস্টেম বানাচ্ছে। এটা পুরনো "ITTC Tracker" থেকে আলাদা। ছাত্রদের তথ্য Tracker থেকে Excel হয়ে আসবে।

| অংশ | প্রযুক্তি | অবস্থা |
|---|---|---|
| `supabase/` | Postgres migrations, RLS, pgTAP টেস্ট | production-এ deploy হয়েছে |
| `admin/` | Next.js 16 (App Router, React 19, Tailwind), Supabase SSR | Vercel-এ লাইভ |
| `android/` | Native Kotlin ছাত্র অ্যাপ, package `bd.edu.ittc.my` | **শুরু হয়নি** |

**হোস্টিং আর deploy**
- **Admin:** Vercel-এর "my-ittc" প্রজেক্ট, root directory `admin`। `main`-এ merge হলে নিজে থেকেই deploy হয়।
- **ডাটাবেস:** নিজস্ব Supabase প্রজেক্ট "myittc production"।
  - deploy হয় GitHub Actions-এর **Deploy database** workflow দিয়ে।
  - production-এ চালাতে হয় হাতে, required reviewer-এর অনুমোদন লাগে।
  - staging environment এখনো বানানো হয়নি। workflow সেটা সতর্কবার্তা দিয়ে বাদ দেয়।

## ২. কাজের নিয়ম (ব্যবহারকারীর পছন্দ)

**কথাবার্তা**
- ব্যবহারকারীর সাথে **বাংলায়** কথা বলুন।
- বড় কাজের আগে আগে idea, plan আর ছোট HTML mockup দেখান। অনুমোদন পেলে তবেই কোড লিখুন।

**কাজের ধাপ**
- কাজ ছোট ছোট PR-এ ভাগ করুন।
- প্রতিটা অংশ এই ক্রমে: build → এক রাউন্ড review → fix → checks → PR।
- ব্যবহারকারীর লিমিট সীমিত। তাই review একবার, mockup ছোট।

**Git আর PR**
- কাজ হবে ফিচার ব্রাঞ্চে। ব্যবহারকারী নিজে PR merge করেন।
- PR merge হলে ব্রাঞ্চটা `origin/main`-এ reset করে নিন।
- commit, PR বা কোডে কোনো model-এর নাম লিখবেন না।

**Checks (`admin/` ফোল্ডারে):**
```
npm run typecheck   # next typegen && tsc --noEmit
npm run lint
npm test            # vitest
```
DB টেস্ট চলে `supabase/tests`-এ (pgTAP), CI-র "Database tests" job-এ।

## ৩. নিরাপত্তার কঠোর নিয়ম (কখনো ভাঙবেন না)

**কখনো commit, চ্যাট বা লগে দেবেন না:**
- Firebase key, `google-services.json`, `.env`
- keystore (`.jks`), client secret
- `EXPO_TOKEN`, `PLAY_SERVICE_ACCOUNT_JSON`
- Supabase service_role key, DB password
- FTP বা Windows password, SSLCommerz store ID বা password

**secret কোথায় থাকবে:**
- এই মানগুলো থাকবে GitHub environment secret, Vercel env বা Supabase secret-এ।
- ব্যবহারকারীর কাছে কখনো token বা password চাইবেন না। শুধু বলে দিন কোথায় বসাতে হবে।
- Supabase-এর URL আর anon key আসবে শুধু secret বা env থেকে।
- **service_role key কখনো ব্রাউজার বা অ্যাপে যাবে না।** শুধু সার্ভারে (server action বা edge function) থাকবে।
- keystore নিজে বানাবেন না। ব্যবহারকারী নিজের কম্পিউটারে বানিয়ে secret হিসেবে বসিয়েছেন।

**ডেটা আর গোপনীয়তা:**
- আসল ছাত্র বা লিডের নাম, ফোন নম্বর কোথাও প্রকাশ করবেন না। টেস্ট আর ডকে placeholder ব্যবহার করুন।
- ডাটাবেস backup কখনো GitHub-এ রাখবেন না।
- ব্যবহারকারীর ইমেইল গোপন তথ্য।

**Git-এর সীমা:**
- force-push নিষেধ।
- tag push বা delete নিষেধ।
- অনুমতি ছাড়া অন্য ব্রাঞ্চে push নিষেধ।

## ৪. ডাটাবেসের মূল নকশা (`supabase/migrations`)

**টাকার নিয়ম**
- `ledger_entries` **append-only**। এন্ট্রি বদলানো বা মোছা যায় না, শুধু বিপরীত এন্ট্রি (`reverse_entry`) দেওয়া যায়।
- টাকা নড়ে **শুধু RPC দিয়ে**। টেবিলে সরাসরি লেখা বন্ধ।
- বড় কাজে **maker-checker** নিয়ম চলে:
  - কাজগুলো `approvals` টেবিলে যায়।
  - যিনি অনুরোধ করেছেন তিনি নিজে অনুমোদন দিতে পারেন না।
  - `app_settings.discount_approval_threshold`-এর ডিফল্ট মান ২০০০ টাকা। এর বেশি ছাড় অনুমোদনে যায়।
- একই অনুরোধ দুবার এলে একবারই কাজ হয় (idempotency): `rpc_requests` আর `p_client_request_id`। admin-এ `newRequestId()` ফর্ম বদলালে নতুন id বানায়।

**মূল টেবিল**
- প্রতিষ্ঠান আর কোর্স: campuses, academic_sessions, courses, batches, students, staff
- ফি সেটআপ: fee_heads, fee_plans (+items, installments), student_installments
- টাকার হিসাব: ledger_entries, receipts, receipt_counters, approvals, audit_log, app_settings
- রসিদের নকশা: receipt_templates, receipt_template_versions
- ইমপোর্ট: import_batches, import_rows। ইমপোর্টের টেবিল আছে, কিন্তু UI এখনো বানানো হয়নি।

**View:** student_balances, installment_balances, fee_plan_summary

**প্রধান RPC**
- **পেমেন্ট:** `record_payment(p_student_id, p_amount, p_method, p_reference, p_note, p_installment_id, p_client_request_id)`
  - ফেরত দেয় `{receipt_id, receipt_no, replayed, cancelled}`।
  - error code: `amount_exceeds_due` (detail-এ `due=`), `installment_not_due`, `invalid_method`। `online` পদ্ধতি এখানে চলে না।
- **ছাড়, বাতিল, ফেরত, অনুমোদন:** `give_discount`, `request_receipt_cancel`, `request_refund`, `decide_approval`, `withdraw_approval`
- **ফি দেওয়া:** `assign_fee_plan`, `assign_fee_plan_batch`, `add_charge`, `add_batch_charge`, `save_fee_plan`
- **ড্যাশবোর্ড:** `staff_dashboard`, `staff_batch_dues`
- **রসিদ যাচাই:** `verify_receipt(p_token)`। লগইন ছাড়াই (anon) চলে, নাম সংক্ষেপে দেখায়।
- **ছাত্রের অ্যাপের জন্য:** `my_student_ids()`, `normalize_bd_phone`

**ভূমিকা (role):** `super_admin`, `accounts`, `cashier`, `viewer`। সব staff-এর 2FA (TOTP) লাগে, `app_settings.require_staff_mfa` চালু থাকলে।

## ৫. Admin প্যানেলের নকশা (`admin/src`)

**প্রবেশ আর অনুমতি**
- `proxy.ts`: সেশন রিফ্রেশ করে। `PUBLIC_PATHS`-এ আছে `/login`, `/verify` ইত্যাদি।
- `lib/auth.ts`:
  - `requireStaff()` আর `requireRole(CAN.x)`।
  - **প্রতিটা page আর action-এ এগুলো ডাকতে হয়।**
- `lib/roles.ts`: `CAN` ম্যাপে লেখা কোন ভূমিকা কী করতে পারে।

**ফর্ম আর এরর**
- `lib/use-safe-action.ts`:
  - `useSafeAction`: নেটওয়ার্কে উত্তর হারালেও ফর্মের মান রাখে।
  - `newRequestId()`
- `lib/fee-errors.ts`: DB-র error code থেকে বাংলা বার্তা বানায়।

**অন্যান্য**
- `lib/env.ts`: `publicSiteUrl()`। production-এ `PUBLIC_SITE_URL` না থাকলে error দেয়।
- রসিদের পাতা A5 মাপে প্রিন্ট হয়। তাতে `qrcode` দিয়ে বানানো QR থাকে, যা `/verify/{token}`-এ নিয়ে যায়।

**এখনকার পাতা**
- ড্যাশবোর্ড
- স্টুডেন্ট: তালিকা, নতুন, এডিট, বিস্তারিত, প্ল্যান দেওয়া, চার্জ যোগ
- কোর্স ও ব্যাচ: ব্যাচে প্ল্যান বা চার্জ দেওয়া যায়
- ফি: খাত, প্ল্যান
- কাউন্টার (টাকা নেওয়া), রসিদ, `/verify` (লগইন ছাড়া)
- লগইন, 2FA, পাসওয়ার্ড ভুলে যাওয়া বা বদলানো, no-access

**লগইন:**
- Supabase-এর ইমেইল টেমপ্লেটের লিংক যায় `/auth/confirm?token_hash=…&type=invite|recovery`-তে।
- সেখান থেকে 2FA, তারপর পাসওয়ার্ড বসানোর পাতা।

## ৬. যা শেষ হয়েছে (সব `main`-এ merge হয়েছে)

| PR | কাজ |
|---|---|
| #2 | CI/CD workflows: database, admin, android, android-release, deploy-database, secrets-scan |
| #3 | **A1:** ভিত্তি। DB schema আর RLS, লগইন + 2FA, ড্যাশবোর্ড, ছাত্র যোগ ও সম্পাদনা, কোর্স ও ব্যাচ |
| #4 | **A2:** ফি খাত, ফি প্ল্যান, ছাত্র বা পুরো ব্যাচে প্ল্যান ও চার্জ দেওয়া |
| #5 | **A3 অংশ ১:** কাউন্টার মোড (খোঁজা, টাকা নেওয়া), A5 রসিদ + QR, `/verify` পাতা, Vercel হোস্টিংয়ের ডক |
| #6 | Deploy database workflow-এ `--yes` (Supabase CLI 3.x-এর জন্য দরকার) |

**ব্যবহারকারী নিজে যা করেছেন**
- production DB deploy করেছেন।
- Vercel-এ import করেছেন।
- Supabase-এর auth সেটিংস (Site URL, ইমেইল টেমপ্লেট, MFA) করেছেন।
- নিজেকে `super_admin` বানিয়েছেন। প্যানেলে লগইন কাজ করছে।

**GitHub `production` environment-এ যা আছে**
- `ANDROID_UPLOAD_*` (৪টা)
- `SUPABASE_ACCESS_TOKEN`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_PASSWORD`, `SUPABASE_URL`
- variable `SUPABASE_PROJECT_REF`

## ৭. বাকি কাজ (অগ্রাধিকার অনুযায়ী)

### লাইভ চালুর আগে (Admin)
1. **ছাড় ও অনুমোদনের পাতা:**
   - ছাত্রের পাতা থেকে ছাড় দেওয়া যাবে (`give_discount`)।
   - `/approvals` পাতায় অপেক্ষমাণ অনুরোধের তালিকা থাকবে, সাথে অনুমোদন বা বাতিলের বোতাম (`decide_approval`)।
   - অনুরোধকারী নিজের অনুরোধ তুলে নিতে পারবেন (`withdraw_approval`)।
   - রসিদ বাতিলের অনুরোধ (`request_receipt_cancel`) আর ফেরতের অনুরোধ (`request_refund`)-ও এই পাতায় আনা ভালো। এখন প্যানেলে রসিদ বাতিলের কোনো বোতাম নেই।
   - DB function আগে থেকেই তৈরি আছে, শুধু UI বানাতে হবে। শুরুর আগে mockup দেখান।
2. **স্টাফ পাতা** (শুধু super_admin):
   - ইমেইল আর ভূমিকা দিয়ে invite পাঠানো যাবে।
   - কারো ভূমিকা বদলানো বা তাকে বন্ধ করা যাবে।
   - কারো 2FA factor রিসেট করা যাবে।
   - invite পাঠাতে service_role key লাগবে। key থাকবে **শুধু সার্ভারে**: Vercel-এর server-only env (যেমন `SUPABASE_SERVICE_ROLE_KEY`, কোনো `NEXT_PUBLIC_` ছাড়া) অথবা একটা Supabase Edge Function। ব্যবহারকারীকে শুধু বলে দেবেন key কোথায় বসাতে হবে।
   - ব্যবহারকারী স্টাফ যোগ করতে চান প্যানেল থেকেই, SQL দিয়ে নয়।
3. **২২০ জন ছাত্র ইমপোর্ট:**
   - Tracker-এর Excel ফাইল আপলোড হবে, তারপর preview আর যাচাই, তারপর একবারে সব commit।
   - সাথে ছাত্রদের পুরনো জমা বা বাকি টাকাও আনতে হবে।
   - `import_batches` আর `import_rows` টেবিল তৈরি আছে।
   - ব্যবহারকারীর কাছে **শুধু কলামের নাম** চাইবেন, আসল ডেটা নয়।
4. ছোট কাজগুলো:
   - রসিদের ডিজাইনে প্রতিষ্ঠানের পুরো নাম, ঠিকানা আর লোগো বসাতে হবে। এখন শুধু "ITTC" লেখা আছে, পুরো নাম ব্যবহারকারীর কাছ থেকে জেনে নিতে হবে।
   - পরে রিপোর্টের পাতা (দৈনিক বা মাসিক জমা, বকেয়ার তালিকা) লাগবে।

### Android ছাত্র অ্যাপ (MVP)
- `android/` ফোল্ডারে Kotlin, Jetpack Compose আর supabase-kt দিয়ে লিখতে হবে।
- workflow আর release যা ধরে নেয়, তা মেনে লিখতে হবে। এগুলো `docs/ci-cd.md`-এর "Contracts" অংশে আছে, যেমন `android/gradlew` আর AAB-এর ঠিকানা।
- MVP-তে থাকবে:
  - ফোন নম্বর আর OTP দিয়ে লগইন।
  - নিজের বকেয়া আর কিস্তির তারিখ দেখা।
  - সব রসিদ দেখা, QR সহ।
  - বাংলা ইন্টারফেস।
- **কোন ছাত্র কোন ডেটা দেখবে:** `my_student_ids()` আর RLS-এর ওপর ভিত্তি করে। ফোন নম্বর মেলানো হয় `normalize_bd_phone` দিয়ে।
- **ব্যবহারকারীর দিক থেকে লাগবে:**
  - Google Play Console অ্যাকাউন্ট। প্রতিষ্ঠানের (organization) অ্যাকাউন্ট ভালো, কারণ তাতে ১২ টেস্টারের শর্ত নেই।
  - বাংলাদেশি SMS প্রোভাইডার। Supabase-এর Send SMS hook দিয়ে জুড়তে হবে।
  - প্রথম AAB হাতে আপলোড করতে হবে।
  - এরপর `PLAY_SERVICE_ACCOUNT_JSON` secret বসাতে হবে।
  - `GOOGLE_SERVICES_JSON` লাগবে শুধু push notification-এর সময়।

### পরে
- অনলাইনে পেমেন্ট (SSLCommerz):
  - store ID আর password সুপার অ্যাডমিন প্যানেলের সেটিং পাতায় দেন (ব্যবহারকারীর সিদ্ধান্ত)। এগুলো এনক্রিপ্ট হয়ে Supabase Vault-এ থাকে। প্যানেল বা অ্যাপ কখনো এগুলো আবার পড়তে পারে না, শুধু edge function পারে।
  - টাকা জমা হবে IPN আর validation edge function দিয়ে।
- push notification
- staging environment
- Vercel-এ preview deployment বন্ধ করা
- Vercel Hobby প্ল্যান অবাণিজ্যিক ব্যবহারের জন্য। প্রয়োজনে Pro নিতে হতে পারে।

## ৮. জানা সমস্যা ও টিপস
- SQL আবার চালানোর পর PostgREST পুরনো schema মনে রাখে। ঠিক করতে চালান: `notify pgrst, 'reload schema'`।
- Supabase CLI 3.x-এ hosted প্রজেক্টে কিছু বদলাতে গেলে `--yes` লাগে।
- Supabase-এর নিজের ইমেইল সার্ভিস ঘণ্টায় ২-৩টা ইমেইল পাঠায়। স্টাফ বাড়লে নিজস্ব SMTP লাগবে।
- A1-এর e2e টেস্টে ড্যাশবোর্ডের "আজকের জমা" চেকটা তারিখ আর আগে নেওয়া টেস্ট পেমেন্টের ওপর নির্ভর করে, তাই মাঝে মাঝে ফেল করে। এটা নতুন কোনো সমস্যা নয়।
- Next.js 16-এর API আগের সংস্করণ থেকে আলাদা। কোড লেখার আগে `admin/AGENTS.md` পড়ুন।
