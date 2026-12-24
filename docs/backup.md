# রাতের encrypted backup

প্রতি রাতে সব তথ্যের একটা এনক্রিপ্ট করা কপি কলেজের নিজের আলাদা storage-এ যায়।

| কী যায় | কে পাঠায় | কখন |
|---|---|---|
| প্যানেল ও অ্যাপের ডাটাবেস (ছাত্র, ফি, রসিদ, স্টাফ, লগইন অ্যাকাউন্ট) আর ছাত্রদের ছবি | GitHub Actions → **Backup** | রাত ২:১৭ |
| ওয়েবসাইট, LMS আর Teachers' repository-র ডাটাবেস, আপলোড করা সব ফাইল, `.env` | ওয়েবসাইটের সার্ভার নিজে (`update.sh`) | দিনে একবার |

- **কত দিন থাকে:** গত ৩৫ দিনের প্রতিটা রাত, আর প্রতি মাসের ১ তারিখেরটা ১৩ মাস। আপলোড করা ফাইল একবারই যায়, আর মোছা হয় না।
- **পরীক্ষা:** প্যানেলের কপিটা পাঠানোর আগে একটা ফাঁকা ডাটাবেসে বসিয়ে দেখা হয়। সব টেবিল না এলে পাঠানো হয় না।
- **কে খুলতে পারে:** শুধু যার কাছে গোপন চাবির ফাইল আছে। GitHub, সার্ভার আর storage কোম্পানির কাছে শুধু পাবলিক চাবি, যা দিয়ে বন্ধ করা যায়, খোলা যায় না।
- **ব্যর্থ হলে:** GitHub-এরটা ব্যর্থ হলে GitHub ইমেইল দেয়। ওয়েবসাইটেরটা ব্যর্থ হলে সার্ভার ইমেইল দেয় (দিনে একবার)। দুটো একে অন্যকেও দেখে: একটা দুই দিনের বেশি বন্ধ থাকলে অন্যটা জানায়।
- **যা যায় না:** পেমেন্ট gateway আর SMS-এর গোপন key (Supabase Vault)। ফিরিয়ে আনার পর সেটিংস থেকে আবার বসাতে হবে।

## চালু করা (একবার)

### ১. চাবি বানানো
[`docs/backup/make-key.html`](backup/make-key.html) ফাইলটা কম্পিউটারে নামিয়ে Chrome বা Edge দিয়ে খুলুন, **চাবি বানান** চাপুন।
- **গোপন চাবির ফাইল** (`ittc-backup-key.txt`) দুটো পেনড্রাইভে, দুই জায়গায় রাখুন। **এটা হারালে কোনো backup আর খোলা যাবে না।** কাউকে, কোনো চ্যাটে বা GitHub-এ দেবেন না।
- **পাবলিক চাবি** (`age1…`) নিচের দুই জায়গায় বসবে।

### ২. Storage
**Cloudflare R2** (১০ GB পর্যন্ত ফ্রি, চালু করতে কার্ড লাগে):
1. dash.cloudflare.com → **R2** → **Create bucket**। নাম যেমন `ittc-backup`। Public access বন্ধই থাকবে।
2. bucket → **Settings → Bucket lock rules → Add rule**: ৩০ দিন। তাতে key চুরি হলেও ৩০ দিনের ভেতরের backup কেউ মুছতে পারবে না।
3. **R2 → Manage API tokens → Create API token**: **Object Read & Write**, শুধু এই bucket। দুবার করুন, একটা GitHub-এর জন্য, একটা সার্ভারের জন্য। প্রতিবার যা দেখাবে: Access Key ID, Secret Access Key আর endpoint (`https://….r2.cloudflarestorage.com`)।

কার্ড না থাকলে **Backblaze B2** (১০ GB ফ্রি): private bucket, bucket-এর **Lifecycle → Keep only the last version**, আর শুধু ওই bucket-এর Application Key। endpoint `https://s3.….backblazeb2.com`।

### ৩. GitHub
Repo → **Settings → Environments → New environment**: নাম `backup`। **Required reviewers দেবেন না** (রাতে কেউ approve করার নেই)। **Deployment branches → Selected branches → `main`**।

| ধরন | নাম | কী বসবে |
|---|---|---|
| Variable | `BACKUP_S3_ENDPOINT` | storage-এর endpoint, শেষে bucket-এর নাম ছাড়া |
| Variable | `BACKUP_S3_BUCKET` | bucket-এর নাম |
| Variable | `BACKUP_PUBLIC_KEY` | পাবলিক চাবি, `age1…` |
| Secret | `BACKUP_S3_KEY` | Access Key ID |
| Secret | `BACKUP_S3_SECRET` | Secret Access Key |
| Secret | `BACKUP_DB_URL` | Supabase → **Connect → Session pooler**-এর ঠিকানা, যেমন দেখায় তেমনই (`[YOUR-PASSWORD]` বদলাতে হবে না)। Direct connection নয়। |
| Secret | `SUPABASE_DB_PASSWORD` | ডাটাবেসের password, `production`-এ যেটা আছে |
| Secret | `BACKUP_PHOTOS_KEY`, `BACKUP_PHOTOS_SECRET` | ছাত্রদের ছবির জন্য: Supabase → **Storage → S3** → New access key |

তারপর **Actions → Backup → Run workflow**। সব ✅ হলে হয়ে গেছে।

### ৪. ওয়েবসাইট
cPanel → File Manager → `ittc-web/.env`-এর শেষে:

```
BACKUP_S3_ENDPOINT=
BACKUP_S3_BUCKET=
BACKUP_S3_KEY=
BACKUP_S3_SECRET=
BACKUP_PUBLIC_KEY=
BACKUP_ALERT_TO=
```

key আর secret হবে সার্ভারের জন্য বানানো দ্বিতীয় token-এর। `BACKUP_ALERT_TO`-তে যে ইমেইলে খবর যাবে; খালি রাখলে সাইটের Settings-এর ইমেইলে যাবে।
পাঁচ-দশ মিনিট পরে `ittc-web/backup.txt` খুলুন: ✅ থাকলে হয়ে গেছে। ⏳ থাকলে ফাইল এখনো যাচ্ছে।

## মাঝে মাঝে দেখা
তিন মাসে একবার একটা backup সত্যিই খোলা যায় কি না দেখুন: storage থেকে নতুন একটা `….age` ফাইল নামিয়ে, চাবির ফাইল দিয়ে
`age -d -i ittc-backup-key.txt -o out.dump <file>.age` ([age](https://github.com/FiloSottile/age/releases))।

## ফিরিয়ে আনা (ডেভেলপারের জন্য)

Work on an offline-safe computer with the key file, `age`, the AWS CLI, `jq` and PostgreSQL 17.

### Panel and app (Supabase)
1. Create a new Supabase project, put its reference and password in `production`, run **Deploy database**.
   This makes the tables, rules, nightly jobs, functions and the photos' bucket. The backup must be of the same
   migrations: if newer ones exist, deploy from the commit of that night first, then the rest after step 2.
2. Download `supabase/<night>/<time>-db.dump.age`, set `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE`, `PGPASSWORD` to the new
   project's **session pooler** and run `bash docs/backup/restore-db.sh <key file> <file>`. It goes in whole or not at all,
   and refuses a project that already has students or accounts.
3. Open `<time>-photos.tar.age` (`age -d -i <key file> … | tar -x`) and upload what is inside to the `student-photos` bucket with the same folders
   (`aws s3 sync` to the project's S3 address, or the dashboard).
4. Point Vercel, the app's secrets and the website's `.env` at the new project (URL and anon key); type the gateway
   and SMS keys in again in Settings; look at the dashboard's totals and a few students.

Everyone signs in again; their passwords and 2FA are the same.

### Website, LMS and repository
1. `website/<night>/env.age` is the old `.env`. Keep its `APP_KEY`: without it some fields cannot be read.
2. `age -d -i <key file> db.sql.gz.age | gunzip > db.sql`, import it in an empty MySQL database (phpMyAdmin or `mysql`).
3. `bash docs/backup/restore-files.sh <key file> <night> files`, then upload what is in `files/` to `ittc-web/storage/app/`.
4. Set the site up as in [ci-cd.md](ci-cd.md#how-the-website-is-deployed); it finds its data there.
