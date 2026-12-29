# The institute's website

Laravel 13 and MySQL, on the college's shared hosting. Plain CSS and JavaScript in `public/`: there
is no Node build. The database holds everything visitors read; staff change it from **Staff only**
(`/staff`), where they sign in with their MY ITTC account and its 2FA code.

- `config/site.php`: the menu, the lists (notices, blog, question bank...), the settings and their
  defaults. A new list or setting is a line here.
- Four designs, `ko`, `kho`, `ga` and `gha`, switched in Staff only → Design. They share every page; only
  `resources/views/home/<design>.blade.php` and the `.ko` / `.kho` rules of `public/css/site.css` differ; `ga` and `gha` each have their own `public/css/<design>.css`, loaded after it,
  and its own header. In `parts/ga-top` the top part scrolls away and the menu stays; `parts/gha-top` leaves on the way down and
  comes back on the way up, and its menu covers the page. Both show the slides staff make (`parts/slider`), the Black one with its words always in the middle.
- English at `/`, Bangla at `/bn`: `PageLanguage` picks the language from the address and puts `/bn` in
  every link of a Bangla page. In views, `__('English')` with its Bangla in `lang/bn.json`; numbers and
  dates by `App\Support\Local`; texts from the database by `$record->t('title')`, kept in `title` (Bangla)
  and `title_en`, and `$site->get('key')` for settings. When one language is empty, the other shows.
  Staff only opens in English too; its language button keeps the choice in the `staff_language` cookie.
  Its scripts speak through `ittcText()`, with the Bangla in `public/js/staff-bn.js`. Labels that are kept in
  Bangla (constants, `config/site.php`) have their English in `lang/en.json` and are shown with `__()`; what
  staff did (`Activity::log`) is kept in English. `StaffLanguageTest` opens every page and looks for left-over Bangla.
- The home page is arranged and written in Staff only → Home page. `sections` in `config/site.php` names its
  parts and `home` lists what can be written in each; both are read like the settings, by `$site->get()`.
  `<x-to name="...">` is a link staff can rename or, by emptying it, remove. A preview sends the unsaved
  form to `/staff/home/.../preview`, which shows it and saves nothing.
- `[data-reel]` in a page makes its videos and pictures open in the full-screen viewer (`parts/viewer`,
  `site.js`); `<x-slider>` is such a row of cards on the home page.
- Reviews: staff bring them from YouTube at `/staff/reviews/import`: `App\Support\YouTube` reads the
  playlist's public feed (15 videos at most, no key) or, for videos' own links, oEmbed. With "daily" on,
  `deploy/update.sh` runs `php artisan site:fetch-reviews` once a day; what it adds stays hidden until
  staff turn it on.
- What staff delete is soft-deleted and listed in Staff only → Trash (`App\Support\Trash`). Its files stay
  until it is deleted for good: by staff, or after 30 days by `php artisan site:empty-trash`, once a day.
- Forms save themselves as a draft while staff write (`Draft`, one per person and form, gone when saved or after
  30 days). The texts from before each change are kept (`Version`, the last 20 of each record or settings form).
- One uploaded file may be used in many places (Staff only → File library). `App\Support\Library` finds where, by
  the file's random name; `Media::delete` leaves a file that is still used. A new table or column that may name a file
  goes in `Library::PLACES` and `Library::uses()`.
- **Excel থেকে আনা:** প্রশিক্ষণার্থী আর প্রাক্তনদের তালিকায়। `.xlsx`, CSV বা কপি করা ঘর (`app/Support/Sheet.php`)। কোন কলামে কী আছে স্টাফ মিলিয়ে নেন, একই সেশনে একই নাম দ্বিতীয়বার ঢোকে না। `.xlsx`-এর জন্য সার্ভারে PHP-র `zip` লাগে, না থাকলে কপি করে বসানো যায়।
- **ভিজিটর:** `CountVisit` পাতা পাঠানোর পরে গোনে। cookie, IP বা ব্রাউজারের নাম রাখা হয় না; আজকের কে কে এসেছেন তার উল্টে পড়া যায় না এমন কোড থাকে, পরদিন মুছে যায় (`app/Support/Visits.php`)।
- **ক্যালেন্ডার ও সাইটের স্বাস্থ্য:** `php artisan site:check-links` রোজ একবার `update.sh` থেকে চলে, মরা লিংক আর হারানো ফাইল প্যানেলে দেখায়।
- `php artisan site:import-old` copies the old website's pictures, question papers, prospectus,
  videos and reviews. The deploy runs it; each thing comes once.
- Text staff write is cleaned by `App\Support\Html` and stored with `site:/` for the site's address, so
  it keeps working when the site moves to another one.

## On your computer

PHP 8.3 with `gd`, `pdo_sqlite`, and Composer.

```sh
composer install
cp .env.example .env && php artisan key:generate
touch database/database.sqlite && php artisan migrate --seed && php artisan storage:link
php artisan serve
php artisan test && vendor/bin/pint --test
```

## On the server

A merge to `main` is tested and packed by `.github/workflows/website.yml`; a cron job on the server
fetches it and puts it online (`deploy/update.sh`). See `docs/ci-cd.md`.
