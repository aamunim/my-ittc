<?php

namespace Tests\Feature;

use App\Models\Album;
use App\Models\Item;
use App\Models\Link;
use App\Models\Message;
use App\Models\Page;
use App\Models\Person;
use App\Models\Setting;
use App\Support\Html;
use App\Support\Learn;
use App\Support\Local;
use App\Support\Site;
use App\Support\Video;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\TestCase;

class SiteTest extends TestCase
{
    use RefreshDatabase;

    protected $seed = true;

    private function item(array $with = []): Item
    {
        return Item::create($with + ['type' => 'notice', 'title' => 'নমুনা নোটিশ', 'body' => '<p>লেখা</p>', 'published_on' => today()]);
    }

    /** The server keeps them in one file, and a name given twice stops a release there. */
    public function test_every_name_of_an_address_is_its_own(): void
    {
        $names = collect(app('router')->getRoutes()->getRoutes())->map->getName()->reject(fn (?string $n) => ! $n || str_ends_with($n, '.')); // only the group's: it has none

        $this->assertSame([], $names->duplicates()->values()->all());
    }

    public function test_every_page_opens_in_every_design(): void
    {
        $this->item(['is_urgent' => true]);
        $this->item(['type' => 'video', 'body' => null, 'link' => 'https://youtu.be/AqpbHPyCmAA']);
        Person::create(['kind' => 'review', 'name' => 'নমুনা', 'rating' => 5]);
        Album::create(['title' => 'নমুনা'])->photos()->create(['path' => 'images/a.webp']);
        $paths = collect(['/', '/about', '/gallery', '/gallery/1', '/contact', '/notices/1', '/sitemap.xml', '/robots.txt'])
            ->concat(array_map(fn ($l) => '/'.$l['path'], [...array_values(config('site.lists')), ...array_values(config('site.people'))]))
            ->concat(Page::shown()->pluck('slug')->map(fn ($s) => "/$s"));
        foreach (array_keys(config('site.designs')) as $design) {
            app(Site::class)->save('design', $design);
            foreach ($paths as $path) {
                $this->app->forgetScopedInstances();
                $this->get($path)->assertOk();
                if (! str_contains($path, '.')) {
                    $this->get(rtrim("/bn$path", '/'))->assertOk()->assertSee('<html lang="bn"', false);
                }
            }
            $this->get('/')->assertSee('class="'.$design, false);
        }
    }

    public function test_no_english_page_says_anything_in_bangla_but_the_name_and_the_switch(): void
    {
        Album::create(['title' => 'x', 'title_en' => 'Sample'])->photos()->create(['path' => 'images/a.webp']);
        Item::create(['type' => 'question', 'title' => 'ক', 'title_en' => 'A', 'category' => 'খ', 'category_en' => 'B', 'published_on' => today()]);
        $paths = collect(['/', '/about', '/gallery', '/gallery/1', '/contact', '/nothing-here'])
            ->concat(array_map(fn ($l) => '/'.$l['path'], [...array_values(config('site.lists')), ...array_values(config('site.people'))]))
            ->concat(Page::shown()->pluck('slug')->map(fn ($s) => "/$s"));
        foreach (array_keys(config('site.designs')) as $design) {
            app(Site::class)->save('design', $design);
            $this->app->forgetScopedInstances();
            foreach ($paths as $path) {
                $html = str_replace([collect(config('site.settings'))->collapse()['name'][2], 'বাংলা'], '', $this->get($path)->getContent());
                $this->assertDoesNotMatchRegularExpression('/[\x{0980}-\x{09F1}]/u', $html, "$design $path");
            }
        }
    }

    public function test_every_page_has_the_quick_menu_and_the_helpline(): void
    {
        $this->get('/')->assertSee('class="ways4"', false)->assertSee('href="'.route('teachers.index').'"', false)->assertDontSee('href="'.route('list', 'faq').'"', false)
            ->assertSee('href="tel:+8801717754741"', false)->assertSee('https://wa.me/8801717754741', false);
        Item::create(['type' => 'faq', 'title' => 'প্রশ্ন', 'body' => 'উত্তর', 'published_on' => today()]);
        $this->app->forgetInstance(Site::class);
        $this->get('/faq')->assertSeeInOrder(['class="ways4"', 'href="'.route('list', 'faq').'"', 'aria-current="page"'], false);
        foreach (['/teachers/login', '/learn/login'] as $page) {
            $this->get($page)->assertSee('class="ways4"', false)->assertSee('class="helpline"', false);
        }
        Setting::create(['key' => 'helpline_rows', 'value' => '[{"name":"হিসাব শাখা","name_en":"Accounts","phone":"০১৭০০-০০০০০২","hours_en":"10 to 4"}]']);
        $this->app->forgetInstance(Site::class);
        $this->get('/notices')->assertSee('Accounts')->assertSee('10 to 4')->assertSee('tel:+8801700000002')->assertDontSee('WhatsApp Accounts');
        Setting::create(['key' => 'helpline_show', 'value' => '0']);
        $this->app->forgetInstance(Site::class);
        $this->get('/notices')->assertDontSee('class="helpline"', false)->assertSee('class="ways4"', false);
    }

    public function test_each_notice_has_a_page_and_the_list_can_be_narrowed(): void
    {
        $exam = $this->item(['title' => 'রুটিন', 'title_en' => 'Exam routine', 'body' => null, 'category' => 'পরীক্ষা', 'category_en' => 'Exam', 'memo' => 'ITTC/2026/114',
            'file' => 'files/'.str_repeat('a', 24).'.pdf', 'files' => [['path' => 'files/'.str_repeat('b', 24).'.pdf', 'name' => 'Seat plan.pdf']]]);
        $old = $this->item(['title' => 'ছুটি', 'title_en' => 'Holiday', 'category' => 'ছুটি', 'category_en' => 'Holiday', 'published_on' => today()->subYear()->subDay()]);
        $last = $this->item(['title_en' => 'Last', 'published_on' => today()->subYear()]);
        $page = "/notices/$exam->id";
        $this->get('/notices')->assertSee('href="'.url($page).'"', false)->assertSee('class="new"', false)->assertSeeInOrder(['Exam routine', 'Last', 'Holiday']);
        $this->get('/notices?category='.urlencode('পরীক্ষা'))->assertSee('Exam routine')->assertDontSee("/notices/$old->id", false);
        $this->get('/notices?year='.$old->published_on->year)->assertSee("/notices/$old->id", false)->assertDontSee(url($page).'"', false);
        $this->get('/notices?q=2026/114')->assertSee('Exam routine')->assertDontSee("/notices/$old->id", false);
        $this->get($page)->assertSee('ITTC/2026/114')->assertSee('data-pdf=', false)->assertSee('download="Seat plan.pdf"', false)->assertSee('target="_blank" rel="noopener"><svg', false)
            ->assertSee(url("/notices/$last->id"), false)->assertDontSee(url("/notices/$old->id"), false)->assertDontSee('class="next"', false);
        $this->get("/notices/$last->id")->assertSee('data-print', false)->assertSeeInOrder([url("/notices/$old->id"), 'class="next" href="'.url($page)], false);
        $this->get('/sitemap.xml')->assertSee(url($page));
        $this->item(['type' => 'news', 'title' => 'n', 'title_en' => 'Own news', 'body' => null]);
        app(Site::class)->save('design', 'ga');
        $this->app->forgetInstance(Site::class);
        $news = fn () => Str::betweenFirst($this->get('/')->getContent(), 'class="news"', '</ul>');
        $this->assertStringNotContainsString('Exam routine', $news());
        $exam->update(['in_news' => true]);
        $this->assertStringContainsString('Exam routine', $news());
        $this->assertStringContainsString('Own news', $news());
    }

    public function test_the_language_switch_keeps_the_page_and_links_keep_the_language(): void
    {
        $at = config('app.url');
        $this->get('/notices?q=a%26b')->assertSee('href="'.url('/bn/notices').'?q=a%26b" lang="bn"', false)
            ->assertSee('href="'.url('/history').'"', false);
        $bangla = $this->get('/bn/notices?q=a%26b')->getContent();
        $this->assertStringContainsString('href="'.$at.'/notices?q=a%26b" lang="en"', $bangla);
        $this->assertStringContainsString('href="'.$at.'/bn/history"', $bangla);
        $this->assertStringContainsString('href="'.$at.'/staff/login"', $bangla);
        $this->assertStringNotContainsString('/bn/css', $bangla);
        $this->get('/bn/nothing-here')->assertNotFound()->assertSee('পাতাটা পাওয়া যায়নি');
        $this->get('/nothing-here')->assertNotFound()->assertSee('Page not found');
        $this->get('/sitemap.xml')->assertSee('<loc>'.$at.'</loc>', false)->assertSee('<loc>'.$at.'/bn</loc>', false)
            ->assertSee('<loc>'.$at.'/bn/history</loc>', false);
        $this->post('/bn/contact', [])->assertSessionHasErrors(['name' => 'নাম দিন।']);
        $this->post('/contact', [])->assertSessionHasErrors(['name' => 'Please fill in: Name.']);
    }

    public function test_a_text_in_one_language_is_shown_in_both(): void
    {
        $at = config('app.url');
        $one = $this->item(['body' => '<p><a href="site:/faq">যান</a></p>']);
        $this->get("/notices/$one->id")->assertSee('নমুনা নোটিশ')->assertSee('href="'.$at.'/faq"', false);
        $this->get("/bn/notices/$one->id")->assertSee('href="'.$at.'/bn/faq"', false);
        $two = $this->item(['title' => '', 'title_en' => 'Only English', 'body' => null, 'body_en' => '<p>Text</p>']);
        $this->get('/bn/notices')->assertSee('Only English');
        $this->get("/bn/notices/$two->id")->assertSee('Text');
        $this->get('/notices?q=only')->assertSee('Only English')->assertDontSee('নমুনা নোটিশ');

        // Changed by staff before there was English: not the old English beside it.
        app(Site::class)->save('admission_title', 'ভর্তি শেষ');
        $this->app->forgetScopedInstances();
        $this->get('/admission')->assertSee('ভর্তি শেষ')->assertDontSee('2027 is open');
    }

    public function test_categories_are_one_in_both_languages(): void
    {
        $this->item(['type' => 'question', 'title' => 'এক', 'category' => 'বিজ্ঞান', 'category_en' => 'Science']);
        $this->item(['type' => 'question', 'title' => 'দুই', 'category' => 'বিজ্ঞান']);
        $this->item(['type' => 'question', 'title' => 'তিন', 'category_en' => 'Other']);
        $this->assertSame(['Science' => 2, 'Other' => 1], Item::categories('question')->sortByDesc('n')->pluck('n', 'label')->all());
        foreach (['', '/bn'] as $at) {
            $this->get("$at/question-bank?category=বিজ্ঞান")->assertSee('এক')->assertSee('দুই')->assertDontSee('তিন');
            $this->get("$at/question-bank?category=Other")->assertSee('তিন')->assertDontSee('দুই');
        }
    }

    public function test_public_pages_set_no_cookie_and_send_security_headers(): void
    {
        $this->get('/')->assertCookieMissing(config('session.cookie'))->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeader('X-Robots-Tag', 'noindex, nofollow');
        $policy = $this->get('/')->headers->get('Content-Security-Policy');
        $this->assertStringContainsString("default-src 'self'", $policy);
        $this->assertStringContainsString("Header set Content-Security-Policy \"$policy\"", file_get_contents(public_path('.htaccess')));
    }

    public function test_hidden_and_future_items_are_not_shown(): void
    {
        $hidden = $this->item(['title' => 'লুকানো', 'is_published' => false]);
        $future = $this->item(['title' => 'আগামীর', 'published_on' => today()->addDay()]);
        $blog = $this->item(['type' => 'blog', 'title' => 'ব্লগ']);
        $this->get('/notices')->assertDontSee('লুকানো')->assertDontSee('আগামীর');
        $this->get("/notices/$hidden->id")->assertNotFound();
        $this->get("/notices/$future->id")->assertNotFound();
        $this->get("/notices/$blog->id")->assertNotFound();
        Page::where('slug', 'history')->update(['is_published' => false]);
        $this->get('/history')->assertNotFound();
        $this->get('/')->assertDontSee('কলেজের ইতিহাস');
    }

    public function test_a_list_in_the_place_of_a_text_breaks_no_page(): void
    {
        Learn::save('state', 'on');
        $this->app->forgetScopedInstances();
        config(['site.supabase_url' => 'https://accounts.test', 'site.supabase_key' => 'anon']);
        Http::preventStrayRequests();
        foreach (['/search', '/bn/search', '/notices', '/faq'] as $page) {
            $this->get("$page?q[]=x&category[a][b]=y&page[]=2")->assertOk();
        }
        foreach (['/contact' => 'name', '/staff/login' => 'email', '/learn/login' => 'who', '/teachers/login' => 'phone'] as $page => $field) {
            $this->from($page)->post($page, [$field => ['x']])->assertRedirect($page)->assertSessionHasErrors();
            $this->get($page)->assertOk();
        }
    }

    public function test_search_treats_wildcards_as_letters(): void
    {
        $this->item();
        $this->get('/bn/notices?q=নমুনা')->assertSee('নমুনা নোটিশ');
        $this->get('/bn/notices?q=%25')->assertDontSee('নমুনা নোটিশ')->assertSee('কিছু পাওয়া যায়নি');
    }

    public function test_urgent_links_end_on_their_date(): void
    {
        Link::create(['label' => 'চলছে', 'url' => '/notices', 'is_urgent' => true, 'ends_on' => today()]);
        Link::create(['label' => 'শেষ', 'url' => '/notices', 'is_urgent' => true, 'ends_on' => today()->subDay()]);
        $this->get('/')->assertSee('চলছে <svg', false)->assertDontSee('>শেষ <svg', false);
    }

    public function test_home_sections_can_be_hidden(): void
    {
        app(Site::class)->save('sections', json_encode([['key' => 'notices', 'title' => 'ঘোষণা', 'show' => true], ['key' => 'principal', 'title' => 'x', 'show' => false]]));
        foreach (array_keys(config('site.designs')) as $design) {
            app(Site::class)->save('design', $design);
            $this->app->forgetScopedInstances();
            $this->get('/')->assertSee('ঘোষণা')->assertDontSee('nation-building');
        }
    }

    public function test_ga_home_shows_slides_numbers_and_answers_only_when_there_are_any(): void
    {
        app(Site::class)->save('design', 'ga');
        $this->app->forgetScopedInstances();
        $this->get('/bn')->assertSee('২০০২')->assertSee('৳৩৫,০০০')->assertDontSee('data-turn', false)->assertSee('যাঁরা পড়ান')->assertDontSee('রেটিং')->assertDontSee('সাধারণ জিজ্ঞাসা');

        $this->item(['type' => 'slide', 'title' => 'স্লাইড এক', 'link' => '/notices', 'image' => 'images/a.webp']);
        $this->item(['type' => 'slide', 'title' => 'স্লাইড দুই']);
        $this->item(['type' => 'slide', 'title' => 'আগামী স্লাইড', 'published_on' => today()->addDay()]);
        $this->item(['type' => 'faq', 'title' => 'প্রথম প্রশ্ন', 'published_on' => today()->subDay()]);
        $this->item(['type' => 'faq', 'title' => 'দ্বিতীয় প্রশ্ন']);
        $this->item(['type' => 'question', 'title' => 'x', 'category' => 'আবশ্যিক']);
        Person::create(['kind' => 'review', 'name' => 'নমুনা', 'rating' => 4]);
        app(Site::class)->save('stats_rows', '[{"number":"৯৯%","text":"পাস"},{"from":"rating"}]');
        $this->app->forgetScopedInstances();
        $this->get('/bn')->assertSee('data-turn', false)->assertSee('href="'.url('/bn/notices').'" class="foot"', false)->assertDontSee('আগামী স্লাইড')->assertDontSee('যাঁরা পড়ান')
            ->assertSeeInOrder(['৯৯%', '৪.০ রেটিং', 'সব ১টা প্রশ্ন', 'প্রথম প্রশ্ন', 'দ্বিতীয় প্রশ্ন']);
        $this->get('/faq')->assertSeeInOrder(['প্রথম প্রশ্ন', 'দ্বিতীয় প্রশ্ন']);
    }

    public function test_the_black_home_shows_what_the_site_has_and_its_menu_and_search_work_without_scripts(): void
    {
        app(Site::class)->save('design', 'gha');
        $this->app->forgetScopedInstances();
        $this->get('/')->assertOk()->assertSee('css/gha.css')->assertSeeInOrder(['class="new1"', 'B.Ed. admission 2027 is open', 'id="find"', 'id="all"', 'aria-controls="of-college"', 'College', 'Quick links', 'Staff only', 'class="stage s-middle mv-fade one"', '<h1>The college for', '2002'], false)
            ->assertDontSee('class="vd"', false)->assertDontSee('sand', false)->assertDontSee('question papers')->assertDontSee('data-photo', false);

        $this->item(['type' => 'news', 'title' => '', 'title_en' => 'First news', 'link' => '/faq', 'position' => 1]);
        $this->item(['type' => 'faq', 'title' => '', 'title_en' => 'Who can apply?', 'body_en' => '<p>Anyone with a degree</p>']);
        $this->item(['type' => 'question', 'title' => 'x', 'category' => 'আবশ্যিক']);
        $this->item(['type' => 'demo', 'title' => '', 'title_en' => 'No video of it']);
        $this->item(['type' => 'demo', 'title' => '', 'title_en' => 'A demo class', 'link' => 'https://youtu.be/AqpbHPyCmAA']);
        $this->item(['type' => 'block', 'layout' => 'words', 'title' => '', 'title_en' => 'Lab school', 'place' => 'phone']);
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('<a href="'.url('/faq').'" class="new1"><span>First news', false)->assertSeeInOrder(['A demo class', 'All 1 question papers', 'Who can apply?', 'only-phone', 'Lab school'])->assertDontSee('No video of it');
        $this->get('/bn')->assertOk()->assertSee('নিয়ম, ফি ও কিস্তি');

        $this->get('/search')->assertOk()->assertSee('noindex')->assertSee('class="groups"', false);
        $this->get('/search?q=degree')->assertSee('/faq#q-', false)->assertDontSee('A demo class');
        $this->get('/search?q=zzz')->assertSee('Nothing was found');
        $this->item(['type' => 'blog', 'title' => '', 'title_en' => 'Waiting post', 'published_on' => today()->addDay()]);
        $this->get('/bn/search?q=waiting')->assertSee('এই নামে কিছু পাওয়া যায়নি')->assertDontSee('Waiting post');
    }

    public function test_the_black_home_has_the_same_slides_with_its_words_in_the_middle(): void
    {
        $site = app(Site::class);
        foreach (['design' => 'gha', 'slider_design' => 'list', 'slider_move' => 'curtain', 'slider_height' => 'screen', 'slider_seconds' => '9'] as $key => $value) {
            $site->save($key, $value);
        }
        // Without slides, the newest photos stand behind the words of the settings.
        $album = Album::create(['title' => 'পিকনিক', 'title_en' => 'Picnic', 'held_on' => today()]);
        foreach (['a', 'b'] as $name) {
            $album->photos()->create(['path' => "images/$name.webp"]);
        }
        $this->app->forgetScopedInstances();
        $page = $this->get('/')->assertSee('class="stage s-middle mv-curtain"', false)->assertSee('--s:9s;--h:100svh', false)->assertSee('data-auto', false)->assertDontSee('class="thumbs"', false)->assertDontSee('class="foot"', false)->getContent();
        $this->assertSame([2, 1], [substr_count($page, 'frame at-middle'), substr_count($page, '<h1')]);
        $site->save('hero_image', 'images/own.webp');
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSeeInOrder(['class="stage', 'images/own.webp', 'images/a.webp', 'images/b.webp', 'class="sec"'], false);

        $this->item(['type' => 'slide', 'title' => '', 'title_en' => 'Second', 'heading_en' => 'Other words', 'position' => 2]);
        $this->item(['type' => 'slide', 'title' => '', 'title_en' => 'Slide name', 'position' => 1, 'heading_en' => 'Big words', 'side' => 'right', 'image' => 'images/s.webp', 'button_1_en' => 'Press me', 'button_1_url' => '/notices', 'button_2_en' => 'Red one', 'button_2_url' => '/faq', 'button_2_look' => 'red']);
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSeeInOrder(['images/s.webp', '<h1>Big words</h1>', 'class="to" href="'.url('/notices').'"><span>Press me', 'btn look-red', 'Red one', 'Slide name', '<h2>Other words</h2>'], false);

        // A long heading has smaller letters, and what counts is letters as they are seen: ট্রে is one.
        foreach (['Is this college affiliated with the National University?' => 'long', 'আইডিয়াল টিচার্স ট্রেনিং কলেজ কি জাতীয় বিশ্ববিদ্যালয় অধিভুক্ত?' => 'long bangla', 'ভর্তি চলছে' => 'bangla', str_repeat('Many words ', 8) => 'longer'] as $heading => $size) {
            Item::where('title_en', 'Slide name')->update(['heading_en' => trim($heading)]);
            $this->app->forgetScopedInstances();
            $this->get('/')->assertSee("<h1 class=\"$size\">".trim($heading), false);
        }
    }

    public function test_ga_news_strip_keeps_staff_order_and_last_days(): void
    {
        app(Site::class)->save('design', 'ga');
        $this->app->forgetScopedInstances();
        $this->item(['title' => 'একটা নোটিশ']);
        $this->get('/')->assertSee('class="news"', false)->assertDontSee('data-flip');

        $this->item(['type' => 'news', 'title' => 'পুরোনো খবর', 'published_on' => today()->subDays(3)]);
        $this->item(['type' => 'news', 'title' => 'নতুনতম খবর', 'link' => '/faq']);
        $this->item(['type' => 'news', 'title' => 'প্রথম খবর', 'position' => 1, 'published_on' => today()->subDays(9), 'ends_on' => today()]);
        $this->item(['type' => 'news', 'title' => 'শেষ হওয়া খবর', 'published_on' => today()->subDays(9), 'ends_on' => today()->subDay()]);
        $this->get('/bn')->assertSee('/ ৩')->assertSeeInOrder(['প্রথম খবর', 'নতুনতম খবর', 'পুরোনো খবর'])
            ->assertSee('<a href="'.url('/bn/faq').'"><time', false)->assertDontSee('শেষ হওয়া খবর');
    }

    public function test_ga_shows_gallery_pictures_until_there_are_slides(): void
    {
        app(Site::class)->save('design', 'ga');
        $this->app->forgetScopedInstances();
        $album = Album::create(['title' => 'নমুনা অ্যালবাম']);
        $album->photos()->create(['path' => 'images/a.webp']);
        $this->get('/')->assertSee('href="'.route('album', $album).'" class="foot"', false);
        $this->item(['type' => 'slide', 'title' => 'স্লাইড এক']);
        $this->get('/')->assertDontSee('href="'.route('album', $album).'" class="foot"', false)->assertSee('<div class="foot"', false);
    }

    public function test_a_slide_shows_what_is_switched_on_and_the_slider_its_settings(): void
    {
        $site = app(Site::class);
        $site->save('design', 'ga');
        $slide = $this->item(['type' => 'slide', 'title' => 'নাম', 'title_en' => 'Slide name', 'position' => 2, 'heading_en' => 'Big words', 'note_en' => 'Small words', 'side' => 'right', 'dark' => 40,
            'image' => 'images/a.webp', 'image_small' => 'images/b.webp', 'button_1_en' => 'Press me', 'button_1_url' => '/notices', 'button_1_look' => 'red', 'button_2_en' => 'Goes nowhere']);
        $this->item(['type' => 'slide', 'title' => '', 'title_en' => 'The first', 'position' => 1, 'show_title' => false]);
        $this->item(['type' => 'slide', 'title_en' => 'Over now', 'title' => '', 'published_on' => today()->subDays(3), 'ends_on' => today()->subDay()]);
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('class="stage s-full mv-fade', false)->assertSee('data-auto', false)->assertSee('data-pause', false)->assertSee('--dark:0.4', false)
            ->assertSeeInOrder(['bare', 'at-right', 'images/b.webp', 'images/a.webp', '<h1>Big words</h1>', 'Small words', 'btn look-red', 'Press me', 'Slide name'], false)
            ->assertDontSee('Goes nowhere')->assertDontSee('The first')->assertDontSee('Over now');

        $slide->update(['show_heading' => false, 'show_note' => false, 'show_buttons' => false, 'show_title' => false]);
        foreach (['slider_design' => 'list', 'slider_move' => 'off', 'slider_auto' => '0', 'slider_seconds' => '4', 'slider_arrows' => '0', 'slider_dots' => '0', 'slider_height' => 'high'] as $key => $value) {
            $site->save($key, $value);
        }
        $this->app->forgetScopedInstances();
        $page = $this->get('/')->assertSee('class="stage s-list mv-off"', false)->assertSee('--s:4s;--h:680px', false)->assertSee('class="thumbs"', false)
            ->assertDontSee('Big words')->assertDontSee('Small words')->assertDontSee('Press me')->assertDontSee('class="foot"', false)
            ->assertDontSee('data-auto', false)->assertDontSee('data-pause', false)->assertDontSee('data-turn', false)->assertDontSee('class="dots"', false)->getContent();
        $this->assertSame(1, substr_count($page, '<h1'));
    }

    public function test_a_poster_is_shown_whole_with_its_words_below(): void
    {
        app(Site::class)->save('design', 'ga');
        $slide = $this->item(['type' => 'slide', 'title' => '', 'title_en' => 'Poster', 'link' => '/notices', 'image' => 'images/a.webp', 'show_whole' => true, 'show_title' => false]);
        $see = function () {
            $this->app->forgetScopedInstances();

            return $this->get('/')->assertOk();
        };
        // Alone it is the link itself, and the slider is as high as it.
        $see()->assertSee('posters fits', false)->assertSee('/notices" class="poster"', false)->assertSee('alt="Poster"', false);

        $slide->update(['show_title' => true, 'heading_en' => 'Below it', 'show_heading' => true]);
        $see()->assertSee('<div class="poster"', false)->assertSeeInOrder(['class="poster"', 'Below it', 'class="foot"'], false);

        $this->item(['type' => 'slide', 'title' => '', 'title_en' => 'Cut to size', 'image' => 'images/b.webp']);
        $see()->assertSee(' posters"', false)->assertDontSee('fits', false);

        $slide->update(['image' => null]);
        $see()->assertDontSee('class="poster"', false);
    }

    public function test_the_first_slides_are_what_the_site_showed_before(): void
    {
        $migration = require database_path('migrations/2027_01_13_000000_add_looks_to_slides.php');
        $old = $this->item(['type' => 'slide', 'title' => 'পুরোনো স্লাইড', 'link' => '/faq']);
        $migration->down();
        foreach (['design' => 'ga', 'hero_title' => 'নিজের শিরোনাম', 'hero_title_en' => 'Our own title', 'hero_image' => 'images/a.webp', 'hero_button_2' => '', 'hero_button_2_en' => ''] as $key => $value) {
            app(Site::class)->save($key, $value);
        }
        $this->app->forgetScopedInstances();
        $migration->up();
        $this->app->forgetScopedInstances();
        $this->assertSame(['পুরোনো স্লাইড', '/faq', null], [$old->refresh()->title, $old->link, $old->category]);
        $page = $this->get('/bn')->assertSeeInOrder(['images/a.webp', '<h1>নিজের শিরোনাম</h1>', 'ভর্তির নিয়ম', '২৪তম ব্যাচ', '<h2>নিজের শিরোনাম</h2>', 'পুরোনো স্লাইড'], false)->assertDontSee('ই-প্রসপেক্টাস</a>', false)->getContent();
        $this->assertSame(2, substr_count($page, 'class="foot"'));
    }

    public function test_the_gold_menu_says_what_is_where(): void
    {
        app(Site::class)->save('design', 'ga');
        Page::create(['slug' => 'library', 'title' => 'পাঠাগার', 'title_en' => 'Library', 'menu' => 'college']);
        $this->app->forgetScopedInstances();
        $page = $this->get('/history')->assertOk()->assertSeeInOrder(['id="menu"', 'College', 'How the college began', 'Library', 'B.Ed. admission 2027 is open', 'Rules, fees and instalments', 'Staff only', 'WhatsApp'], false)
            ->assertSee('js/first.js')->assertDontSee('class="crest"><img', false)->getContent();
        $this->assertSame(1, substr_count($page, '<details name="menu" class="here"'));
        $this->get('/bn')->assertSee('কলেজ শুরুর কথা')->assertDontSee('How the college began');
        // Every id of the drawn logos is there once, or one would be cut by another's curve.
        preg_match_all('/ id="([^"]+)"/', $page, $ids);
        $this->assertSame($ids[1], array_unique($ids[1]));

        // Whatever is in the menu has its look, and nothing else of the site gets the new menu.
        $names = [...array_keys(config('site.menu')), ...collect(config('site.menu'))->pluck('items')->flatten()];
        $this->assertSame([], array_diff($names, array_keys(config('site.menu_looks'))));
        app(Site::class)->save('design', 'ko');
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('id="nav"', false)->assertDontSee('id="menu"', false)->assertDontSee('js/first.js');
    }

    public function test_contact_message_is_kept_and_mailed(): void
    {
        app(Site::class)->save('email', 'office@example.com');
        $form = ['name' => 'নমুনা', 'contact' => '01700000000', 'body' => 'জানতে চাই'];
        $this->post('/contact', $form)->assertRedirect('/contact');
        $this->post('/contact', $form + ['website' => 'spam'])->assertRedirect('/contact');
        $this->post('/contact', ['name' => ''])->assertSessionHasErrors(['name', 'contact', 'body']);
        $this->assertSame(1, Message::count());
        $mails = Mail::mailer('array')->getSymfonyTransport()->messages();
        $this->assertCount(1, $mails);
        $this->assertStringContainsString('01700000000', $mails[0]->getOriginalMessage()->getTextBody());
    }

    public function test_staff_html_is_cleaned_and_moves_with_the_site(): void
    {
        $url = config('app.url').'/storage/images/a.webp';
        $clean = Html::clean('<p onclick="x()">এক<br><br>দুই<br></p><script>alert(1)</script><a href="javascript:x()">y</a><img src="'.$url.'">');
        $this->assertStringContainsString('<p>এক</p><p>দুই</p>', $clean);
        $this->assertStringNotContainsString('script', $clean);
        $this->assertStringNotContainsString('onclick', $clean);
        $this->assertStringContainsString('site:/storage/images/a.webp', $clean);
        config(['app.url' => 'https://example.com']);
        $this->assertStringContainsString('src="https://example.com/storage/images/a.webp"', Html::show($clean));
        $this->assertNull(Html::clean('<p><br></p>'));
    }

    public function test_bangla_numbers_dates_and_phones(): void
    {
        app()->setLocale('bn');
        $this->assertSame('৳৫,০০০', Local::money(5000));
        $this->assertSame('৳১,৫০,০০০', Local::money(150000));
        $this->assertSame('৳১,২৩,৪৫,৬৭৮', Local::money(12345678));
        $this->assertSame('৳৫০০', Local::money(500));
        $this->assertSame('২২ নভেম্বর ২০২৬', Local::date(now()->setDate(2026, 11, 22)));
        app()->setLocale('en');
        $this->assertSame('৳1,50,000', Local::money(150000));
        $this->assertSame('22 November 2026', Local::date(now()->setDate(2026, 11, 22)));
        $this->assertSame('6534', Local::digits('৬৫৩৪'));
        $this->assertSame('8801717754741', Site::dial('০১৭১৭-৭৫৪৭৪১'));
        $this->assertSame('8801717754741', Site::dial('+880 1717-754741'));
    }

    public function test_video_links(): void
    {
        foreach (['https://youtu.be/AqpbHPyCmAA?t=5', 'https://www.youtube.com/watch?app=x&v=AqpbHPyCmAA', 'https://youtube.com/shorts/AqpbHPyCmAA'] as $url) {
            $this->assertSame('AqpbHPyCmAA', Video::id($url));
        }
        $this->assertNull(Video::id('https://evil.example/watch?v=AqpbHPyCmAA'));
        $this->assertNull(Video::id(null));
    }

    public function test_reviews_are_sorted_out_and_twelve_are_on_the_home_page(): void
    {
        foreach (range(1, 14) as $n) {
            Person::create(['kind' => 'review', 'name_en' => "Person $n.", 'name' => '', 'rating' => $n === 1 ? 3 : 5, 'session' => $n < 3 ? '2025' : '2026',
                'link' => $n % 2 ? 'https://youtu.be/AqpbHPyCmAA' : null, 'note_en' => $n % 2 ? null : 'Some words', 'is_pinned' => $n === 2]);
        }
        Person::create(['kind' => 'review', 'name' => '', 'name_en' => 'Unrated person', 'link' => 'https://youtu.be/AqpbHPyCmAA']);
        Person::create(['kind' => 'review', 'name' => '', 'name_en' => 'Waiting person', 'is_published' => false]);
        foreach (array_keys(config('site.designs')) as $design) {
            app(Site::class)->save('design', $design);
            $this->app->forgetScopedInstances();
            $home = $this->get('/')->assertOk()->assertSeeInOrder(['4.9', 'Person 2.', 'Unrated person', 'Person 14.', 'Person 5.'])->assertDontSee('Person 4.')->assertDontSee('Waiting');
            $this->assertSame(12, substr_count($home->getContent(), '<article class="review">'));
        }
        $this->get('/reviews')->assertOk()->assertSee('Play all')->assertSeeInOrder(['Person 2.', 'Unrated person', 'Person 1.'])->assertDontSee('Waiting');
        $this->get('/reviews?type=video')->assertSee('Person 3.')->assertSee('Unrated')->assertDontSee('Person 2.');
        $this->get('/reviews?type=written&session=2025')->assertSee('Person 2.')->assertDontSee('Person 1.')->assertDontSee('Person 4.');
        $this->get('/reviews?q=Person+14')->assertSee('Person 14.')->assertDontSee('Person 13.');
        $this->get('/bn/reviews?q=zzz')->assertSee('এমন কোনো রিভিউ পাওয়া যায়নি')->assertSee('৪.৯');
    }

    public function test_the_home_page_takes_pictures_from_several_albums(): void
    {
        foreach (['Old day' => 9, 'New day' => 20] as $title => $n) {
            $album = Album::create(['title' => '', 'title_en' => $title, 'held_on' => $title === 'Old day' ? '2025-01-01' : '2026-01-01']);
            foreach (range(1, $n) as $i) {
                $album->photos()->create(['path' => 'images/'.strtolower($title[0]).$i.'.webp', 'is_pinned' => $title === 'Old day' && $i === 9]);
            }
        }
        $hidden = Album::create(['title' => 'x', 'is_published' => false]);
        $hidden->photos()->create(['path' => 'images/h1.webp', 'is_pinned' => true]);
        $names = Album::pictures(12)->map(fn ($p) => basename($p->path, '.webp'))->all();
        $this->assertSame(['o9', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'o1', 'o2', 'o3', 'o4', 'o5'], $names);
        foreach (array_keys(config('site.designs')) as $design) {
            app(Site::class)->save('design', $design);
            $this->app->forgetScopedInstances();
            $home = $this->get('/')->assertOk()->assertSeeInOrder(['o9.webp', 'Old day', 'n1.webp', 'New day']);
            $this->assertSame(12, substr_count($home->getContent(), 'data-photo>'));
            $this->assertSame(1, substr_count($home->getContent(), '<dialog class="viewer"'));
        }
        $this->get('/gallery/'.$album->id)->assertOk()->assertSee('data-reel', false)->assertSee('<span class="who"> </span>', false);
    }

    public function test_questions_stand_in_their_sections(): void
    {
        $this->get('/faq')->assertOk()->assertSee('Nothing has been added');
        $this->get('/')->assertDontSee(url('/faq'));
        $this->item(['type' => 'faq', 'title' => 'খরচ কত?', 'title_en' => 'What does it cost?', 'category' => 'ফি', 'category_en' => 'Fees', 'body' => '<p>৩৬,০০০ টাকা</p>', 'body_en' => '<p>Tk 36,000 </p></script>']);
        $this->item(['type' => 'faq', 'title' => 'কোথায়?', 'body' => '<p>উত্তরায়</p>']);
        $last = $this->item(['type' => 'faq', 'title' => 'কিস্তি হয়?', 'category' => 'ফি', 'body' => '<p>জি</p>']);
        $page = $this->get('/faq')->assertOk()->assertSeeInOrder(['Fees', 'What does it cost?', 'কিস্তি হয়?', 'Other questions', 'কোথায়?'])->assertSee("id=\"q-$last->id\"", false);
        preg_match('~<script type="application/ld\+json">(.*?)</script>~s', $page->getContent(), $m);
        $this->assertSame(['What does it cost?', 'Tk 36,000'], [json_decode($m[1])->mainEntity[0]->name, trim(str_replace('</script>', '', json_decode($m[1])->mainEntity[0]->acceptedAnswer->text))]);
        // The answers are looked through too.
        $this->get('/bn/faq?q=উত্তরায়')->assertSee('কোথায়?')->assertDontSee('খরচ কত?');
        $this->get('/faq?q=zzz')->assertSee('No question was found')->assertSee('See all questions');
        $this->app->forgetInstance(Site::class);
        $this->get('/')->assertSee(url('/faq'));
    }
}
