# Google Meet: লিংক ও হাজিরা

শিক্ষক তাঁর নিজের Google অ্যাকাউন্ট একবার যুক্ত করলে ক্লাসের Meet লিংক LMS নিজেই তৈরি করে, আর ক্লাস শেষ হলে হাজিরা নিজে থেকে বসে। ফ্রি Gmail-এ চলে। প্রত্যেক শিক্ষকের লিংক তাঁর নিজের অ্যাকাউন্টে, তাই একই সময়ে কয়েকজনের ক্লাস চলতে পারে।

নিচের দুটো মান `.env`-এ না বসানো পর্যন্ত এর কিছুই কোথাও দেখা যায় না।

## একবারের সেটআপ

Google Cloud-এ কলেজের একটি অ্যাকাউন্ট দিয়ে ([console.cloud.google.com](https://console.cloud.google.com)):

1. নতুন project বানান, নাম যেমন `ITTC LMS`।
2. **APIs & Services → Library** থেকে **Google Meet REST API** খুলে **Enable** চাপুন।
3. **Google Auth Platform** (OAuth consent screen) খুলে:
   - **Branding:** অ্যাপের নাম `ITTC Learn`, কলেজের ইমেইল, হোম পেজ `https://ittc.edu.bd`, Privacy Policy-র ঠিকানা, Authorized domain `ittc.edu.bd`।
   - **Audience:** User type **External**। তারপর **Publish app** চেপে **In production** করুন। Testing-এ রাখলে সংযোগ ৭ দিন পর পর কেটে যায়।
   - **Data Access:** `openid`, `.../auth/userinfo.profile` আর `https://www.googleapis.com/auth/meetings.space.created`।
4. **Clients → Create client → Web application**। **Authorized redirect URIs**-এ হুবহু এটা দিন:

   ```text
   https://ittc.edu.bd/learn/google
   ```

5. যে Client ID আর Client secret পাবেন, cPanel → File Manager → `ittc-web/.env` ফাইলে বসান। মান দুটো আর কোথাও (চ্যাট, GitHub) দেবেন না।

   ```text
   GOOGLE_CLIENT_ID=
   GOOGLE_CLIENT_SECRET=
   ```

৫ মিনিটের মধ্যে চালু হবে। Staff only → LMS → Settings-এ তখন **Online classes** পাতা দেখা যাবে।

**শিক্ষক যুক্ত করার সময়** Google "Google hasn't verified this app" দেখাতে পারে। **Advanced → Go to ITTC Learn** চেপে এগোতে হয়, আর Meet-এর ঘরে টিক দিতে হয়। Google যাচাই না করা পর্যন্ত এই অনুমতি সর্বোচ্চ ১০০ জন নিতে পারেন, শিক্ষকদের জন্য যথেষ্ট। ছাত্রদের থেকে শুধু নাম ও আইডি নেওয়া হয়।

## কীভাবে গোনে

- ক্লাসের সময় ধরা হয় শিক্ষক ঢোকা থেকে বের হওয়া পর্যন্ত, রুটিনের সময়ের ভেতরে। রুটিনের অন্য সময়ে নিলে পুরো মিটিংটা ধরা হয়, মিটিং শেষ হওয়ার পরে।
- সেই সময়ের অন্তত ৭৫% থাকলে উপস্থিত, শুরুর ১০ মিনিটের বেশি পরে এলে দেরিতে, বাকিরা অনুপস্থিত। দুটো সংখ্যাই Settings-এ বদলানো যায়; আগের হাজিরা তাতে বদলায় না।
- কয়েকবার ঢুকলে বা দুই ফোন থেকে ঢুকলে সময় যোগ হয়, একই মিনিট দুবার গোনা হয় না।
- যিনি Google যুক্ত করেননি তাঁকে শিক্ষক হাজিরার পাতায় একবার চিনিয়ে দেন; Google অ্যাকাউন্টে ঢুকে থাকলে পরের বার থেকে নিজেই চেনা যায়।
- শিক্ষক বা অফিস হাতে যা দিয়েছেন তা কখনো বদলায় না। ক্লাসে একজনকেও চেনা না গেলে হাজিরা বসে না, শিক্ষককে জানানো হয়।
- কাজটা করে `php artisan learn:read-meets`; `deploy/update.sh` প্রতি ৫ মিনিটে চালায়।

## সীমা

- ফ্রি Gmail-এ এক মিটিং ১ ঘণ্টা আর ১০০ জন। ১ ঘণ্টা পরে একই লিংকে আবার ঢুকলে দুই অংশই গোনা হয়।
- Google মিটিংয়ের তথ্য প্রায় ৩০ দিন রাখে; আমরা ক্লাসের দিন বা পরের দিনই পড়ে নিই।
- শুধু এখানে তৈরি লিংকের ক্লাস দেখা যায়। নিজের লিংক দিলে আগের মতো হাতে হাজিরা নিতে হয়।
- রেকর্ডিং ফ্রি Gmail-এ হয় না।

## রেকর্ডিং

ক্লাসের লিংকের ফর্মে "Record it by itself and give the recording to the trainees" টিক দিলে Meet-কে নিজে থেকে রেকর্ড করতে বলা হয়, আর ক্লাসের পরে রেকর্ডিং LMS-এ চলে আসে, ছাত্ররা নোটিশ পান।

1. শিক্ষকের যুক্ত করা অ্যাকাউন্টে রেকর্ডিং থাকতে হবে (Google One বা Workspace-এর যে প্ল্যানে Meet রেকর্ডিং আছে)।
2. রেকর্ডিং থাকে সেই শিক্ষকের Google Drive-এর **Meet Recordings** ফোল্ডারে। প্রথম রেকর্ডিংয়ের পরে ফোল্ডারটা একবার শেয়ার করতে হয়: **Anyone with the link → Viewer**। এরপর নতুন সব রেকর্ডিং ফোল্ডারের অনুমতি পায়। লিংক যাঁর কাছে যাবে তিনিই দেখতে পারবেন, YouTube-এর Unlisted-এর মতো।
3. শেয়ার না থাকলে রেকর্ডিং ছাত্রদের দেওয়া হয় না, শিক্ষককে একবার জানানো হয়; শেয়ার করলে এক ঘণ্টার মধ্যে চলে আসে। ক্লাসের দিন সহ ৩ দিন খোঁজা হয়, তার পরে লিংক হাতে দিতে হয়।
4. Google নিজে থেকে শুরু করতে না দিলে শিক্ষক Meet-এ **Record** চাপবেন, বাকিটা একই।
5. এক ক্লাসে কয়েকটা রেকর্ডিং হলে সবচেয়ে লম্বাটা আসে।

যাচাই বাকি: Google One-এর অ্যাকাউন্টে রেকর্ডিং নিজে থেকে শুরু হয় কি না, আসল ক্লাসে দেখতে হবে। ভিডিও অ্যাপের ভেতরে দেখতে ৬.১১.০ বা নতুন অ্যাপ লাগে।

কোড: `app/Support/Google.php` (Google), `app/Support/MeetRoll.php` (হাজিরা), `app/Support/MeetFilm.php` (রেকর্ডিং), `app/Http/Controllers/Learn/MeetController.php` (পাতা), টেবিল `learn_google_accounts`, `learn_meets`, `learn_meet_days`, `learn_meet_guests`।
