<?php

namespace Tests\Feature;

use App\Models\Album;
use App\Models\Item;
use App\Models\Link;
use App\Models\Message;
use App\Models\Page;
use App\Models\Person;
use App\Support\Bn;
use App\Support\Html;
use App\Support\Site;
use App\Support\Video;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class SiteTest extends TestCase
{
    use RefreshDatabase;

    protected $seed = true;

    private function item(array $with = []): Item
    {
        return Item::create($with + ['type' => 'notice', 'title' => 'নমুনা নোটিশ', 'body' => '<p>লেখা</p>', 'published_on' => today()]);
    }

    public function test_every_page_opens_in_every_design(): void
    {
        $this->item(['is_urgent' => true]);
        $this->item(['type' => 'video', 'body' => null, 'link' => 'https://youtu.be/AqpbHPyCmAA']);
        Person::create(['kind' => 'review', 'name' => 'নমুনা', 'rating' => 5]);
        Album::create(['title' => 'নমুনা'])->photos()->create(['path' => 'images/a.webp']);
        $paths = collect(['/', '/about', '/gallery', '/gallery/1', '/contact', '/notices/1', '/sitemap.xml', '/robots.txt'])
            ->concat(array_map(fn ($l) => '/'.$l['path'], [...array_values(config('site.lists')), ...array_values(config('site.people'))]))
            ->concat(Page::pluck('slug')->map(fn ($s) => "/$s"));
        foreach (array_keys(config('site.designs')) as $design) {
            app(Site::class)->save('design', $design);
            foreach ($paths as $path) {
                $this->app->forgetScopedInstances();
                $this->get($path)->assertOk();
            }
            $this->get('/')->assertSee('class="'.$design, false);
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

    public function test_search_treats_wildcards_as_letters(): void
    {
        $this->item();
        $this->get('/notices?q=নমুনা')->assertSee('নমুনা নোটিশ');
        $this->get('/notices?q=%25')->assertDontSee('নমুনা নোটিশ')->assertSee('কিছু পাওয়া যায়নি');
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
        $this->get('/')->assertSee('২০০২')->assertSee('৳৩৫,০০০')->assertDontSee('data-turn')->assertDontSee('রেটিং')->assertDontSee('সাধারণ জিজ্ঞাসা');

        $this->item(['type' => 'slide', 'title' => 'স্লাইড এক', 'link' => '/notices', 'image' => 'images/a.webp']);
        $this->item(['type' => 'slide', 'title' => 'স্লাইড দুই']);
        $this->item(['type' => 'slide', 'title' => 'আগামী স্লাইড', 'published_on' => today()->addDay()]);
        $this->item(['type' => 'faq', 'title' => 'প্রথম প্রশ্ন', 'published_on' => today()->subDay()]);
        $this->item(['type' => 'faq', 'title' => 'দ্বিতীয় প্রশ্ন']);
        $this->item(['type' => 'question', 'title' => 'x', 'category' => 'আবশ্যিক']);
        Person::create(['kind' => 'review', 'name' => 'নমুনা', 'rating' => 4]);
        app(Site::class)->save('stat_2', '৯৯%');
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('data-turn', false)->assertSee('href="'.url('/notices').'" class="card" hidden', false)->assertDontSee('আগামী স্লাইড')
            ->assertSeeInOrder(['৯৯%', '৪.০ রেটিং', 'সব ১টা প্রশ্ন', 'প্রথম প্রশ্ন', 'দ্বিতীয় প্রশ্ন']);
        $this->get('/faq')->assertSeeInOrder(['প্রথম প্রশ্ন', 'দ্বিতীয় প্রশ্ন']);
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
        $this->get('/')->assertSee('/ ৩')->assertSeeInOrder(['প্রথম খবর', 'নতুনতম খবর', 'পুরোনো খবর'])
            ->assertSee('<a href="'.url('/faq').'"><time', false)->assertDontSee('শেষ হওয়া খবর');
    }

    public function test_ga_shows_gallery_pictures_until_there_are_slides(): void
    {
        app(Site::class)->save('design', 'ga');
        $this->app->forgetScopedInstances();
        $album = Album::create(['title' => 'নমুনা অ্যালবাম']);
        $album->photos()->create(['path' => 'images/a.webp']);
        $this->get('/')->assertSee('href="'.route('album', $album).'" class="card" hidden', false);
        $this->item(['type' => 'slide', 'title' => 'স্লাইড এক']);
        $this->get('/')->assertDontSee('href="'.route('album', $album).'" class="card"', false)->assertSee('<div class="card" hidden', false);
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
        $this->assertSame('৳৫,০০০', Bn::money(5000));
        $this->assertSame('৳১,৫০,০০০', Bn::money(150000));
        $this->assertSame('৳১,২৩,৪৫,৬৭৮', Bn::money(12345678));
        $this->assertSame('৳৫০০', Bn::money(500));
        $this->assertSame('২২ নভেম্বর ২০২৬', Bn::date(now()->setDate(2026, 11, 22)));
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
}
