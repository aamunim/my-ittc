# MY ITTC: নতুন এজেন্টের জন্য হ্যান্ডঅফ

শেষ হালনাগাদ: ২০২৬-১২-১৭ (PR #61 পর্যন্ত)। অ্যাডমিন প্যানেল আর ছাত্র অ্যাপের পরিকল্পিত কাজ শেষ। বাকি কাজের পুরো তালিকা আছে **§৭**-এ। এই ফাইলটা পুরো পড়ে কাজ শুরু করুন। তারপর পড়ুন:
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
| `android/` | Native Kotlin ছাত্র অ্যাপ, package `bd.edu.ittc.my` | তৈরি: লগইন (OTP বা রোল+পাসওয়ার্ড), Dashboard, ফি, অনলাইন পেমেন্ট, রসিদ ও PDF ডাউনলোড। APK বানায় Android release workflow |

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
- রসিদের নকশা: receipt_templates, receipt_template_versions। নতুন রসিদে তখন চালু সংস্করণ বসে (`template_version_id`, trigger দিয়ে)। কোর্সের নিজস্ব নকশা আগে, না থাকলে ডিফল্ট।
- ইমপোর্ট: import_batches, import_rows
- অনলাইন পেমেন্ট: pay_links, online_payments
- বিলম্ব ফি: late_fee_charges (প্রতি কিস্তিতে একবারই)
- আইডি কার্ড: id_card_design (একটাই সারি: config jsonb + সইয়ের ছবি)
- ছাত্রের ছবি: Storage-এর গোপন বাকেট `student-photos`, ফাইল `<student id>/<uuid>.jpg`, `students.photo_path`

**View:** student_balances, installment_balances, fee_plan_summary, audit_entries (লোগো আর সইয়ের ছবি বাদ দিয়ে audit_log)

**প্রধান RPC**
- **পেমেন্ট:** `record_payment(p_student_id, p_amount, p_method, p_reference, p_note, p_installment_id, p_client_request_id)`
  - ফেরত দেয় `{receipt_id, receipt_no, replayed, cancelled}`।
  - error code: `amount_exceeds_due` (detail-এ `due=`), `installment_not_due`, `invalid_method`। `online` পদ্ধতি এখানে চলে না।
- **ছাড়, বাতিল, ফেরত, অনুমোদন:** `give_discount`, `request_receipt_cancel`, `request_refund`, `decide_approval`, `withdraw_approval`
- **ফি দেওয়া:** `assign_fee_plan`, `assign_fee_plan_batch`, `add_charge`, `add_batch_charge`, `save_fee_plan`
- **ড্যাশবোর্ড:** `staff_dashboard`, `staff_batch_dues`
- **রসিদ যাচাই:** `verify_receipt(p_token)`। লগইন ছাড়াই (anon) চলে, নাম সংক্ষেপে দেখায়।
- **ছাত্রের অ্যাপের জন্য:** `my_student_ids()`, `normalize_bd_phone`
- **অনলাইন পেমেন্ট:** `staff_pay_link`, `pay_link_info`, `pay_link_result` (anon), `online_payment_start`, `online_payment_finish`, `gateway_config` (শুধু service_role, edge function থেকে), `save_gateway_settings`, `gateway_settings_status`
- **অন্যান্য:** `apply_late_fees()` (service_role; pg_cron রাত ১টায় চালায়), `save_receipt_template`, `institution_profile`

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
- রসিদ আঁকে `components/receipt-view.tsx`, রসিদ ডিজাইনারের নকশা অনুযায়ী (A4 দুই কপি, A5, ৮০ মিমি থার্মাল)। QR `/verify/{token}`-এ নিয়ে যায়।
- আইডি কার্ড আঁকে `components/id-card-view.tsx`, মিলিমিটারে; বারকোড `lib/code128.ts`।

**এখনকার পাতা**
- ড্যাশবোর্ড
- স্টুডেন্ট: তালিকা (ছোট ছবি, "ছবি নেই" ফিল্টার), নতুন, এডিট, বিস্তারিত (ছবি দেওয়া, পেমেন্ট লিংক), প্ল্যান, চার্জ, ছাড়; একসাথে ছবি আপলোড (`/students/photos`)
- কোর্স ও ব্যাচ, ফি (খাত, প্ল্যান)
- কাউন্টার, রসিদ (বাতিল বা ফেরতের অনুরোধ), অনুমোদন
- রিপোর্ট (জমা, বকেয়া), অডিট লগ
- রিসিট ডিজাইনার, আইডি কার্ড (নকশা আর প্রিন্ট)
- ছাত্র ইমপোর্ট, স্টাফ, সেটিং (প্রতিষ্ঠান, সাধারণ, বিলম্ব ফি, অনলাইন পেমেন্ট ও গেটওয়ে চার্জ)
- লগইন ছাড়া: `/verify`, `/pay/{token}` (ছাত্রের পেমেন্ট পাতা)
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
| #7 | এই হ্যান্ডঅফ নোট |
| #8, #9 | ছাড় ও অনুমোদনের পাতা; রসিদ বাতিল আর ফেরতের অনুরোধ |
| #10 | স্টাফ পাতা (invite, ভূমিকা, বন্ধ, 2FA রিসেট) |
| #11 | Tracker থেকে ছাত্র ইমপোর্ট |
| #12 | রিপোর্ট: জমা আর বকেয়া |
| #13 | রসিদে প্রতিষ্ঠানের নাম, ঠিকানা, লোগো |
| #14, #15 | অনলাইন পেমেন্ট (SSLCommerz): DB, edge function, পেমেন্ট পাতা, সেটিং |
| #16 | সাধারণ সেটিং: ছাড়ের সীমা, অনলাইনে আংশিক পেমেন্ট, রসিদের prefix |
| #17 | অডিট লগ পাতা |
| #18 | বিলম্ব ফি (প্রতি কিস্তিতে একবার) |
| #19 | রিসিট ডিজাইনার (সংস্করণসহ) |
| #20 | ছাত্রের ছবি |
| #21 | আইডি কার্ড |
| #22 | গেটওয়ে চার্জ ছাত্র দেবে (ঐচ্ছিক সেটিং), রক্তের গ্রুপ |
| #24–#44 | প্যানেলের নতুন নকশা: ড্যাশবোর্ড, কাউন্টার ও ক্যাশ মেলানো, স্টুডেন্ট, অনুমোদন, ফি সেট-আপ, স্ক্যানার, রিপোর্ট, রসিদ খোঁজা, হিসাব বিবরণী, ব্যাংকে জমা, বকেয়ার SMS, নিজস্ব SMTP |
| #45–#47 | নিরাপত্তা: স্ক্রিন লক, IP তালিকা, CSP, অনুমোদিত সেশন, দৈনিক সীমা, লাল দাগ, রাতের যাচাই |
| #49, #50 | রসিদ নম্বরের সিরিজ, রেজিস্টার, সংশোধন; রসিদের নতুন ডিজাইন |
| #51 | Moneybag: দ্বিতীয় অনলাইন গেটওয়ে (সেটিং-এ যেকোনো একটা চালু) |
| #52–#57 | ছাত্র অ্যাপের API (`app-api`), Android কাঠামো, রোল+পাসওয়ার্ড লগইন, APK/AAB workflow |
| #58–#61 | অ্যাপ: ছোট APK, পুরো ইংরেজি, Dashboard, অনলাইন পেমেন্ট, রসিদ PDF, লগইনে প্রতিষ্ঠানের লোগো ও নাম |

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

ব্যবহারকারী বলেছেন এগুলো পরে ধরবেন। শুরুর আগে আগের মতো idea, plan আর mockup দেখাতে হবে।

### ক. ব্যবহারকারীর দিক থেকে (অ্যাপ ছাড়ার আগে)
- নতুন APK আসল ফোনে পরীক্ষা করা:
  - লগইনে লোগো আর নাম আসে কিনা। প্যানেলে লোগো **PNG বা JPG** হতে হবে; SVG হলে অ্যাপে শুধু "ITTC" দেখায়।
  - রসিদের PDF `Downloads/MY ITTC`-তে সেভ হয়ে খোলে কিনা, বাংলা নাম ঠিক দেখায় কিনা।
- Moneybag sandbox-এ অ্যাপ আর প্যানেল থেকে পুরো পেমেন্ট পরীক্ষা করা, তারপর live।
- SSLCommerz: ওদের দিকের সমস্যায় অ্যাকাউন্ট এখনো হয়নি। কোড আছে, সেটিং-এ বন্ধ।
- OTP লগইনের জন্য বাংলাদেশি SMS প্রোভাইডার (Supabase-এর Send SMS hook দিয়ে)। শুধু পাসওয়ার্ড লগইনে লাগে না। বকেয়ার SMS-এর জন্যও একই প্রোভাইডার।
- Google Play: Play Console অ্যাকাউন্ট (প্রতিষ্ঠানের হলে ১২ টেস্টারের শর্ত নেই), প্রথম AAB হাতে আপলোড, তারপর `PLAY_SERVICE_ACCOUNT_JSON` secret।
- প্রতিটা migration-এর PR merge-এর পরে Deploy database চালানো।
- ছবি আপলোড আর আইডি কার্ড আসল প্রিন্টারে একবার পরীক্ষা করা (প্রিন্টে "১০০%" মাপ)।

### খ. অ্যাপ: কোডের কাজ
1. **Privacy Policy পাতা** (Play Store-এ জমার জন্য বাধ্যতামূলক): ওয়েবসাইটে পাতা, অ্যাপে লিংক, আর Data safety ফর্মের নোট।
2. **প্রোফাইল স্ক্রিন:** নাম, রোল, কোর্স, ব্যাচ, ফোন; পাসওয়ার্ড বদলানো আর লগআউট এক জায়গায়।
3. **বকেয়ার রিমাইন্ডার:** কিস্তির তারিখ কাছে এলে Dashboard-এ সতর্কবার্তা।
4. **Push notification:** Firebase লাগবে (`GOOGLE_SERVICES_JSON` secret)।
5. পরে: একাডেমিক module (আলাদা প্যানেল আর ডাটাবেস, অ্যাপ ডাকবে `/v1/academic/...`), দরকার হলে অ্যাপে বাংলা ভাষা।

### গ. নিরাপত্তা (নম্বর = নিরাপত্তা পরিকল্পনার Word ফাইলের ক্রমিক)
৪৮টির মধ্যে ৩১টি চালু (১–১৮, ২৩–৩৪, ৩৮)। বাকি:
- **কোডের কাজ, কোনো সিদ্ধান্তের অপেক্ষা নেই** (একসাথে এক PR-এ করার পরামর্শ):
  - **১৯** সময়-সীমিত বাইরের অনুমতি: দুইজনের সম্মতিতে ২ ঘণ্টার জন্য কলেজের বাইরে থেকে শুধু দেখা।
  - **২১** অনুমোদিত কম্পিউটার বা ফোন: নতুন ডিভাইসে প্রথম লগইনে সুপার অ্যাডমিনের অনুমোদন।
  - **৩৯** এক্সপোর্টে ফোন নম্বর আংশিক ঢাকা (০১৭•••••২৩৪), কে কী নামালেন তা লগে।
  - **৩৬** ৯০ দিন লগইন না করলে অ্যাকাউন্ট নিজে থেকে বন্ধ।
- **ব্যবহারকারীর সিদ্ধান্তের পরে:**
  - **৩৫** লাল দাগ বা রাতের যাচাইয়ে গরমিলে ইমেইল (নিজস্ব SMTP লাগবে)।
  - **২২** লগইনে CAPTCHA (যেমন Cloudflare Turnstile-এর key)।
  - **৩৭** এনক্রিপ্ট করা দৈনিক ব্যাকআপ: আলাদা স্টোরেজ লাগবে (Cloudflare R2 বা Google Drive)। GitHub-এ কখনো নয়।
- **ব্যবহারকারীর নিজের কাজ (সফটওয়্যারের বাইরে):**
  - **৪০** ISP থেকে কলেজের স্থায়ী IP।
  - **৪১** স্টাফদের জানানো: প্যানেল শুধু কলেজের Wi-Fi/LAN থেকে।
  - **৪২** Supabase, Vercel, GitHub-এ 2FA।
  - **৪৩** Supabase Auth: নতুন sign-up বন্ধ, ফাঁস হওয়া পাসওয়ার্ড আটকানো, redirect শুধু নিজের ডোমেইন।
  - **৪৪** Point-in-Time Recovery (paid plan)।
  - **৪৫–৪৮** অভ্যাস: আলাদা অ্যাকাউন্ট, গোপন তথ্য শেয়ার নয়, কম্পিউটার আপডেট, 2FA ফোন হারালে জানানো।
  - **২০** VPN: ঐচ্ছিক।

### ঘ. অবকাঠামো (পরে)
- staging environment
- Vercel-এ preview deployment বন্ধ করা
- Vercel Hobby প্ল্যান অবাণিজ্যিক ব্যবহারের জন্য; প্রয়োজনে Pro।

### তথ্যের জন্য
- অনলাইন পেমেন্টের গোপন তথ্য (SSLCommerz বা Moneybag) সুপার অ্যাডমিন সেটিং পাতায় দেন। এগুলো এনক্রিপ্ট হয়ে Supabase Vault-এ থাকে; শুধু edge function পড়তে পারে।
- অ্যাপ সরাসরি ডাটাবেসে যায় না, শুধু `app-api` ডাকে। নিয়ম: [docs/app-api.md](app-api.md)। কোন ছাত্র কোন ডেটা দেখবে তা ঠিক হয় `my_student_ids()` আর RLS দিয়ে।
- workflow যা ধরে নেয় তা `docs/ci-cd.md`-এর "Contracts" অংশে।

## ৮. জানা সমস্যা ও টিপস
- SQL আবার চালানোর পর PostgREST পুরনো schema মনে রাখে। ঠিক করতে চালান: `notify pgrst, 'reload schema'`।
- Supabase CLI 3.x-এ hosted প্রজেক্টে কিছু বদলাতে গেলে `--yes` লাগে।
- Supabase-এর নিজের ইমেইল সার্ভিস ঘণ্টায় ২-৩টা ইমেইল পাঠায়। স্টাফ বাড়লে নিজস্ব SMTP লাগবে।
- A1-এর e2e টেস্টে ড্যাশবোর্ডের "আজকের জমা" চেকটা তারিখ আর আগে নেওয়া টেস্ট পেমেন্টের ওপর নির্ভর করে, তাই মাঝে মাঝে ফেল করে। এটা নতুন কোনো সমস্যা নয়।
- Next.js 16-এর API আগের সংস্করণ থেকে আলাদা। কোড লেখার আগে `admin/AGENTS.md` পড়ুন।
- নতুন RPC বানালে `supabase/tests/01_fees.sql`-এর allow-list-এ (authenticated বা anon কোন কোন function ডাকতে পারে) যোগ করতে হয়, নইলে DB টেস্ট ফেল করে।
- DB টেস্টের shim (`supabase/tests/supabase_shim.sql`) Vault আর Storage-এর নকল বানায়। নতুন Supabase অংশ ব্যবহার করলে সেখানে যোগ করুন।
- edge function-এর টেস্ট: `supabase/functions` ফোল্ডারে `deno test _shared/`।
