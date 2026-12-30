<?php

namespace Tests\Feature;

use App\Models\Activity;
use App\Models\Album;
use App\Models\AppCrash;
use App\Models\Draft;
use App\Models\Item;
use App\Models\Learn\Student;
use App\Models\Link;
use App\Models\Message;
use App\Models\Page;
use App\Models\Person;
use App\Models\Photo;
use App\Models\Setting;
use App\Models\Version;
use App\Support\LinkCheck;
use App\Support\Media;
use App\Support\Rows;
use App\Support\Site;
use App\Support\Usage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class StaffTest extends TestCase
{
    use RefreshDatabase;

    protected $seed = true;

    private const ID = '11111111-1111-4111-8111-111111111111';

    protected function setUp(): void
    {
        parent::setUp();
        config(['site.supabase_url' => 'https://supabase.test', 'site.supabase_key' => 'anon']);
        Http::preventStrayRequests();
        Storage::fake('public');
    }

    /** @param array<string, mixed> $with */
    private function signedIn(array $with = []): static
    {
        return $this->withSession(['staff' => $with + [
            'id' => self::ID, 'name' => 'নমুনা স্টাফ', 'access_token' => 'a', 'refresh_token' => 'r',
            'expires_at' => time() + 3600, 'checked_at' => time(),
        ]]);
    }

    private function supabase(array $user = [], string $state = 'ok', string $goodCode = '123456'): void
    {
        $user += ['id' => self::ID, 'email' => 'staff@example.com', 'app_metadata' => [], 'factors' => [['id' => 'f1', 'factor_type' => 'totp', 'status' => 'verified']]];
        Http::fake([
            '*/token?grant_type=password' => fn ($r) => $r['password'] === 'good'
                ? Http::response(['access_token' => 'a1', 'refresh_token' => 'r1', 'expires_in' => 3600, 'user' => $user])
                : Http::response(['error_code' => 'invalid_credentials'], 400),
            '*/challenge' => Http::response(['id' => 'c1']),
            '*/verify' => fn ($r) => $r['code'] === $goodCode
                ? Http::response(['access_token' => 'a2', 'refresh_token' => 'r2', 'expires_in' => 3600])
                : Http::response([], 422),
            '*/staff_session_check' => Http::response(['state' => $state]),
            '*/rest/v1/staff*' => Http::response([['full_name' => 'নমুনা স্টাফ']]),
            '*/logout*' => Http::response([], 204),
        ]);
    }

    public function test_every_staff_page_needs_a_login(): void
    {
        foreach (app('router')->getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'staff') || str_contains($route->uri(), 'login') || str_contains($route->uri(), 'logout') || in_array($route->uri(), ['staff/language', 'staff/app/door'])) {
                continue;
            }
            $this->assertContains('staff', $route->gatherMiddleware(), $route->uri());
        }
        $this->get('/staff')->assertRedirect('/staff/login');
        $this->postJson('/staff/upload')->assertUnauthorized();
    }

    public function test_password_then_code(): void
    {
        $this->supabase();
        $this->post('/staff/login', ['email' => 'staff@example.com', 'password' => 'bad'])->assertSessionHasErrors('email');
        $this->post('/staff/login', ['email' => 'staff@example.com', 'password' => 'good'])->assertRedirect('/staff/login/code');
        // The password alone opens nothing.
        $this->get('/staff')->assertRedirect('/staff/login');
        $this->get('/staff/login/code')->assertOk();
        $this->post('/staff/login/code', ['code' => '000000'])->assertSessionHasErrors('code');
        $this->post('/staff/login/code', ['code' => '১২৩ ৪৫৬'])->assertRedirect('/staff');
        $this->get('/staff')->assertOk()->assertSee('নমুনা স্টাফ');
        $this->assertSame(1, Activity::count());
    }

    public function test_wrong_tries_are_limited(): void
    {
        $this->supabase();
        foreach (range(1, 5) as $_) {
            $this->post('/staff/login', ['email' => 'staff@example.com', 'password' => 'bad']);
        }
        $this->post('/staff/login', ['email' => 'STAFF@example.com', 'password' => 'good'])->assertSessionHasErrors('email')->assertSessionMissing('login');
    }

    public function test_wrong_codes_are_limited_across_logins(): void
    {
        $this->supabase();
        foreach (range(1, 5) as $_) {
            $this->post('/staff/login', ['email' => 'staff@example.com', 'password' => 'good']);
            $this->post('/staff/login/code', ['code' => '000000']);
        }
        $this->post('/staff/login/code', ['code' => '123456'])->assertSessionHasErrors('code')->assertSessionMissing('staff');
    }

    public function test_accounts_that_may_not_enter(): void
    {
        $login = ['email' => 'staff@example.com', 'password' => 'good'];
        $this->supabase(['factors' => []]);
        $this->post('/staff/login', $login)->assertSessionHasErrors('email')->assertSessionMissing('login');
    }

    public function test_a_temporary_password_does_not_enter(): void
    {
        $this->supabase(['app_metadata' => ['must_change_password' => true]]);
        $this->post('/staff/login', ['email' => 'staff@example.com', 'password' => 'good'])->assertSessionHasErrors('email')->assertSessionMissing('login');
    }

    public function test_someone_who_is_not_staff_does_not_enter(): void
    {
        $this->supabase(state: 'not_staff');
        $this->post('/staff/login', ['email' => 'student@example.com', 'password' => 'good']);
        $this->post('/staff/login/code', ['code' => '123456'])->assertRedirect('/staff/login')->assertSessionMissing('staff');
    }

    public function test_access_ends_when_my_ittc_says_so(): void
    {
        Http::fake(['*/staff_session_check' => Http::sequence()->push(['state' => 'ok'])->push(['state' => 'signed_out'])]);
        $this->signedIn(['checked_at' => time() - 61])->get('/staff')->assertOk();
        $this->signedIn(['checked_at' => time() - 61])->get('/staff')->assertRedirect('/staff/login')->assertSessionMissing('staff');
    }

    public function test_session_is_renewed_and_an_outage_is_bridged_briefly(): void
    {
        Http::fake(['*/token?grant_type=refresh_token' => Http::response(['access_token' => 'a9', 'refresh_token' => 'r9', 'expires_in' => 3600]), '*/staff_session_check' => Http::response([], 500)]);
        $this->signedIn(['checked_at' => time() - 100, 'expires_at' => time() + 10])->get('/staff')->assertOk()->assertSessionHas('staff.refresh_token', 'r9');
        $this->signedIn(['checked_at' => time() - 400])->get('/staff')->assertServiceUnavailable();
    }

    public function test_every_kind_can_be_added_changed_and_deleted(): void
    {
        $this->signedIn();
        foreach ([...array_keys(config('site.lists')), ...array_keys(config('site.people')), 'album', 'link', 'page', 'slide', 'block', 'news'] as $kind) {
            $data = ['title' => 'এক', 'name' => 'এক', 'label' => 'এক', 'slug' => 'new-page', 'menu' => 'college', 'url' => '/notices', 'body' => '<p>লেখা</p>',
                'published_on' => '2026-12-01', 'is_published' => 1, 'layout' => 'words'];
            $this->get("/staff/content/$kind/new")->assertOk();
            $this->post("/staff/content/$kind", $data)->assertSessionHasNoErrors()->assertRedirect();
            $this->get("/staff/content/$kind")->assertOk()->assertSee('এক');
            $id = match (true) {
                $kind === 'album' => Album::max('id'),
                $kind === 'link' => Link::max('id'),
                $kind === 'page' => Page::max('id'),
                in_array($kind, ['slide', 'block', 'news']), isset(config('site.lists')[$kind]) => Item::max('id'),
                default => Person::max('id'),
            };
            $this->get("/staff/content/$kind/$id")->assertOk();
            $this->put("/staff/content/$kind/$id", array_replace($data, ['title' => 'দুই', 'name' => 'দুই', 'label' => 'দুই']))->assertSessionHasNoErrors();
            $this->get("/staff/content/$kind")->assertSee('দুই');
            $this->delete("/staff/content/$kind/$id")->assertRedirect("/staff/content/$kind");
            $this->get("/staff/content/$kind/$id")->assertNotFound();
        }
        $this->get('/staff/content/nothing')->assertNotFound();
    }

    public function test_a_page_cannot_take_an_address_in_use_and_built_in_pages_stay(): void
    {
        $this->signedIn();
        foreach (['staff', 'notices', 'history', 'storage', 'contact', 'Bad Name'] as $slug) {
            $this->post('/staff/content/page', ['title' => 'x', 'slug' => $slug])->assertSessionHasErrors('slug');
        }
        $page = Page::firstWhere('slug', 'history');
        $this->put("/staff/content/page/$page->id", ['title' => 'নতুন নাম', 'slug' => 'moved', 'is_published' => 1])->assertSessionHasNoErrors();
        $this->assertSame(['history', 'নতুন নাম'], [$page->refresh()->slug, $page->title]);
        $this->delete("/staff/content/page/$page->id")->assertForbidden();
    }

    public function test_a_slide_is_seen_on_the_home_page_before_it_is_saved(): void
    {
        $this->signedIn();
        $this->get('/staff/content/slide/new')->assertOk()->assertSee('name="side" value="left" checked', false)->assertSee('name="button_2_look" value="clear" checked', false);
        $data = ['title_en' => 'Lab school', 'heading_en' => 'A school of our own', 'show_heading' => 1, 'show_title' => 0, 'show_buttons' => 1, 'button_1_en' => 'Visit', 'button_1_url' => '/faq', 'side' => 'middle', 'dark' => 55,
            'published_on' => today()->toDateString(), 'is_published' => 1];
        $this->post('/staff/content/slide/preview', $data)->assertOk()->assertSee('<h1>A school of our own</h1>', false)->assertSee('at-middle', false)->assertSee('Visit');
        $this->assertSame(0, Item::count());

        foreach ([['button_1_url' => ''], ['button_1_url' => 'javascript:x'], ['side' => 'up'], ['dark' => 101], ['button_1_look' => 'x']] as $wrong) {
            $this->post('/staff/content/slide', $wrong + $data)->assertSessionHasErrors(array_key_first($wrong));
        }
        $this->post('/staff/content/slide', $data)->assertSessionHasNoErrors();
        $slide = Item::sole();
        $this->assertSame(['middle', 55, true, false, false], [$slide->side, $slide->dark, $slide->show_heading, $slide->show_title, $slide->show_note]);

        // The Black design shows it too, when that is the one in use.
        app(Site::class)->save('design', 'gha');
        $this->app->forgetScopedInstances();
        $this->post('/staff/content/slide/preview', $data)->assertOk()->assertSee('css/gha.css')->assertSee('<h1>A school of our own</h1>', false);
        app(Site::class)->save('design', 'ga');
        $this->app->forgetScopedInstances();

        // One already saved is seen once, first, as the form has it.
        $page = $this->put("/staff/content/slide/preview?id=$slide->id", ['heading_en' => 'New words'] + $data)->assertOk()->assertSee('New words')->assertDontSee('A school of our own')->getContent();
        $this->assertSame(1, preg_match_all('/class="frame /', $page));
        $this->assertSame(1, substr_count($this->get('/staff/home/slider')->getContent(), 'aria-current="page"'));
        $this->assertSame(1, substr_count($this->get('/staff/home/helpline')->getContent(), 'aria-current="page"'));
        foreach (['[{"name":"x"}]', '[{"name":"x","phone":"abc"}]', '[{"name":"x","phone":"01700000002","whatsapp":"wa"}]'] as $rows) {
            $this->put('/staff/home/helpline', ['helpline_rows' => $rows])->assertSessionHasErrors('helpline_rows');
        }
        $this->put('/staff/home/helpline', ['helpline_show' => '1', 'helpline_rows' => '[{"name_en":"Accounts","phone":"01700000002"}]'])->assertSessionHasNoErrors();
        $this->assertSame('01700000002', app(Site::class)->helpline()[0]['phone']);
        foreach (['slider_design' => 'other', 'slider_seconds' => 1] as $key => $value) {
            $this->put('/staff/home/slider', [$key => $value])->assertSessionHasErrors($key);
        }
    }

    public function test_a_section_of_ones_own_is_made_seen_and_put_in_its_place(): void
    {
        $this->signedIn();
        app(Site::class)->save('design', 'ga');
        $this->app->forgetScopedInstances();
        $this->get('/staff/content/block/new')->assertOk()->assertSee('name="layout" value="words" checked', false)->assertSee('data-for="cards"', false);
        $data = ['layout' => 'cards', 'title_en' => 'Why here', 'show_title' => 1, 'cards' => '[{"title_en":"Lab school","url":"/faq","icon":"star"}]', 'ground' => 'navy', 'gap' => 'low', 'place' => 'phone',
            'published_on' => today()->addDay()->toDateString(), 'is_published' => 1];
        // Seen before it is saved, whatever its dates say.
        $this->post('/staff/content/block/preview', $data)->assertOk()->assertSee('data-part="block-new"', false)->assertSee('Lab school')->assertSee('g-navy gap-low only-phone', false);
        $this->assertSame(0, Item::count());
        foreach (['layout' => 'x', 'ground' => 'x', 'cards' => '[{"title":"a","url":"//evil.example"}]', 'title_en' => ''] as $key => $value) {
            $this->post('/staff/content/block', [$key => $value] + $data)->assertSessionHasErrors(Str::chopEnd($key, '_en'));
        }
        $this->post('/staff/content/block', $data)->assertSessionHasNoErrors()->assertRedirect('/staff/home');
        $block = Item::sole();
        $this->app->forgetScopedInstances();
        $this->get('/')->assertDontSee('Lab school');
        $block->update(['published_on' => today()]);
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSeeInOrder(['Course Fees', 'Why here', 'Lab school']);

        // Among the others it has a place and a switch; a preview saves neither.
        $order = fn (int $show) => ['sections' => ["block-$block->id" => ['position' => 1, 'show' => $show], 'fees' => ['position' => 2, 'show' => 1]]];
        $this->put('/staff/home/preview', $order(0))->assertOk()->assertDontSee('Lab school');
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('Lab school');
        $this->put('/staff/home', $order(1))->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSeeInOrder(['Lab school', 'Course Fees']);
        $this->put('/staff/home', $order(0));
        $this->assertFalse($block->fresh()->is_published);
        foreach (['ko', 'kho', 'gha'] as $design) {
            $this->app->forgetScopedInstances();
            $this->get("/staff/preview/$design")->assertOk();
        }
        foreach (['words', 'video', 'banner'] as $layout) {
            $this->post('/staff/content/block/preview', ['layout' => $layout, 'title_en' => 'Kind', 'note_en' => 'Below', 'link' => 'https://youtu.be/abcdefghijk', 'button_1_en' => 'Go', 'button_1_url' => '/faq', 'ground' => null, 'show_title' => 0] + $data)
                ->assertOk()->assertSee('Below')->assertDontSee('<h2>Kind', false)->assertSee('Go</a>', false);
            $this->app->forgetScopedInstances();
        }
    }

    public function test_a_list_is_no_longer_than_its_place_and_earlier_texts_are_told_from_lists(): void
    {
        $this->signedIn();
        $form = fn (int $letters) => ['layout' => 'cards', 'title' => 'x', 'published_on' => '2026-12-01',
            'cards' => json_encode(array_fill(0, 24, ['text' => str_repeat('ক', $letters)]), JSON_UNESCAPED_UNICODE)];
        $this->post('/staff/content/block', $form(700))->assertSessionHasNoErrors();
        $this->post('/staff/content/block', $form(900))->assertSessionHasErrors('cards');
        $this->assertSame('[জরুরি] ক্লাস বন্ধ', Rows::said('[জরুরি] ক্লাস বন্ধ'));
        $this->assertSame(['[1]', ''], [Rows::said('[1]'), Rows::said('[]')]);
        $this->assertSame('ভর্তি, 5000', Rows::said('[{"text":"ভর্তি","amount":"5000","icon":"star"}]'));
    }

    public function test_a_section_looks_as_staff_choose_and_shows_what_they_pick(): void
    {
        $this->signedIn();
        app(Site::class)->save('design', 'ga');
        $faqs = collect(['One', 'Two', 'Three'])->map(fn ($t) => Item::create(['type' => 'faq', 'title' => '', 'title_en' => $t, 'published_on' => today()])->id);
        $this->app->forgetScopedInstances();
        $this->get('/staff/home/faq')->assertOk()->assertSee("data-id=\"$faqs[0]\"", false);
        $look = ['faq_look' => 'two', 'faq_head' => 0, 'faq_ground' => 'sky', 'faq_gap' => 'high', 'faq_place' => 'computer', 'faq_count' => 6, 'faq_pick' => "$faqs[2],$faqs[0]"];
        foreach (['faq_look' => 'x', 'faq_ground' => 'x', 'faq_pick' => '1;2'] as $key => $value) {
            $this->put('/staff/home/faq', [$key => $value] + $look)->assertSessionHasErrors($key);
        }
        $this->put('/staff/home/faq', $look)->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('g-sky gap-high only-computer', false)->assertSee('v-two nohead', false)->assertSeeInOrder(['Three', 'One'])->assertDontSee('Two');
        // Those chosen are gone: the newest again.
        Item::whereKey($faqs->only(0, 2))->delete();
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('Two');
        // Fees and classroom help stand side by side only when they look alike.
        $this->get('/')->assertSee('class="wrap duo', false);
        $this->put('/staff/home/fees', ['fees_ground' => 'navy']);
        $this->app->forgetScopedInstances();
        $this->get('/')->assertDontSee('class="wrap duo', false);
        Item::create(['type' => 'faq', 'title' => 'x', 'published_on' => today()]);
        Person::create(['kind' => 'review', 'name' => 'x', 'rating' => 5]);
        Album::create(['title' => 'x'])->photos()->create(['path' => 'images/a.webp']);
        foreach (config('site.sections') as $section => $names) {
            foreach (array_keys(config("site.home.$section.{$section}_look.of")) as $layout) {
                Route::getRoutes()->getByName('staff.section.preview')->flushController();
                $this->put("/staff/home/$section/preview", ["{$section}_look" => $layout, 'notices_count' => 4, 'gallery_count' => 4, 'reviews_count' => 4, 'faq_count' => 4])->assertOk()->assertSee("v-$layout", false);
                $this->app->forgetScopedInstances();
            }
        }
    }

    public function test_the_lists_that_came_with_the_site_are_as_they_would_be_saved(): void
    {
        foreach (collect(config('site.home'))->collapse()->where(1, 'rows') as $key => $f) {
            $this->assertSame($f[2], Rows::clean($f['of'], $f[2]), $key);
        }
    }

    public function test_changed_numbers_links_and_fees_become_lists(): void
    {
        $migration = require database_path('migrations/2027_01_14_000000_add_own_sections.php');
        $migration->down();
        $site = app(Site::class);
        foreach (['stat_1' => '২০০২', 'stat_2' => '৯৯%', 'stat_2_text' => 'পাস', 'resource_2' => '', 'resource_3' => 'ভিডিও', 'fee_semester' => '20000'] as $key => $value) {
            $site->save($key, $value);
        }
        $migration->up();
        $this->app->forgetScopedInstances();
        $site = app(Site::class);
        $this->assertSame([['২০০২', '2002'], ['৯৯%', null], [null, null], [null, null]], array_map(fn ($r) => [$r['number'] ?? null, $r['number_en'] ?? null], Rows::read($site->own('stats_rows'))));
        $this->assertSame(['fee', 'rating'], array_column(Rows::read($site->own('stats_rows')), 'from'));
        $this->assertSame([['page', 'Model lesson plans'], ['film', null], ['open', 'Question bank']], array_map(fn ($r) => [$r['icon'], $r['text_en'] ?? null], Rows::read($site->own('resources_rows'))));
        $this->assertSame(45000, $site->fees()->sum('amount'));
        $this->assertSame('ভিডিও', Rows::read($site->own('resources_rows'))[1]['text']);
    }

    public function test_links_must_be_safe(): void
    {
        $this->signedIn();
        foreach (['javascript:alert(1)', '//evil.example', 'http://a.example'] as $url) {
            $this->post('/staff/content/link', ['label' => 'x', 'url' => $url])->assertSessionHasErrors('url');
            $this->post('/staff/content/slide', ['title' => 'x', 'published_on' => '2026-12-01', 'link' => $url])->assertSessionHasErrors('link');
            $this->post('/staff/content/news', ['title' => 'x', 'published_on' => '2026-12-01', 'link' => $url])->assertSessionHasErrors('link');
        }
        $this->post('/staff/content/video', ['title' => 'x', 'published_on' => '2026-12-01', 'link' => 'javascript:x'])->assertSessionHasErrors('link');
    }

    public function test_files_are_checked_replaced_and_removed(): void
    {
        $this->signedIn();
        $data = ['title' => 'x', 'published_on' => '2026-12-01'];
        $php = UploadedFile::fake()->createWithContent('a.pdf', '<?php echo 1;');
        $this->post('/staff/content/notice', $data + ['file' => $php])->assertSessionHasErrors('file');
        $this->post('/staff/content/blog', $data + ['image' => $php])->assertSessionHasErrors('image');
        $this->assertSame([], Storage::disk('public')->allFiles());

        $pdf = fn () => UploadedFile::fake()->createWithContent('a.pdf', "%PDF-1.4\n%%EOF");
        $this->post('/staff/content/notice', $data + ['file' => $pdf()])->assertSessionHasNoErrors();
        $notice = Item::latest('id')->first();
        $old = $notice->file;
        Storage::disk('public')->assertExists($old);
        $this->put("/staff/content/notice/$notice->id", $data + ['file' => $pdf()]);
        Storage::disk('public')->assertMissing($old)->assertExists($notice->refresh()->file);
        $this->put("/staff/content/notice/$notice->id", $data);
        $this->assertNotNull($notice->refresh()->file);
        // More PDFs, their names, what it is about, and what the list says of it.
        $all = $data + ['category' => 'পরীক্ষা', 'memo' => 'M-1', 'in_news' => '1', 'is_published' => '1', 'ends_on' => today()->addDay()->toDateString()];
        $this->put("/staff/content/notice/$notice->id", $all + ['files' => [$pdf(), $php]])->assertSessionHasErrors('files');
        $this->put("/staff/content/notice/$notice->id", $all + ['files' => [$pdf(), $pdf()]])->assertSessionHasNoErrors();
        [$one, $two] = $notice->refresh()->files;
        $this->assertSame(['Exam', 'M-1', true], [$notice->category_en, $notice->memo, $notice->in_news]);
        $this->get("/staff/content/notice/$notice->id")->assertSee('files_was['.basename($one['path'], '.pdf').'][name]', false);
        $this->put("/staff/content/notice/$notice->id", ['category' => 'made up', 'files_was' => [basename($one['path'], '.pdf') => ['name' => 'Seats'], basename($two['path'], '.pdf') => ['drop' => '1'], 'x' => ['name' => 'y']]] + $all);
        $this->assertSame([['path' => $one['path'], 'name' => 'Seats']], $notice->refresh()->files);
        $this->assertNull($notice->category);
        Storage::disk('public')->assertExists($one['path'])->assertMissing($two['path']);
        $this->get("/notices/$notice->id")->assertOk();
        $this->get('/staff/content/notice?show=live')->assertSee('১ বার পড়া হয়েছে')->assertSee('class="live"', false);
        $this->get('/staff/content/notice?show=ended')->assertDontSee('১ বার পড়া হয়েছে');
        $this->put("/staff/content/notice/$notice->id", ['ends_on' => '2020-01-01'] + $all)->assertSessionHasErrors('ends_on');
        $this->put("/staff/content/notice/$notice->id", $data + ['file_remove' => 1, 'files_was' => [basename($one['path'], '.pdf') => ['drop' => '1']]]);
        $this->assertNull($notice->refresh()->file);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_album_pictures(): void
    {
        $this->signedIn();
        $album = Album::create(['title' => 'নমুনা']);
        $this->postJson("/staff/album/$album->id/photos", ['file' => UploadedFile::fake()->image('a.jpg', 3000, 1000), 'last' => 1])->assertOk();
        $photo = $album->photos()->first();
        [$w, $h] = getimagesizefromstring(Storage::disk('public')->get($photo->path));
        $this->assertSame([2000, 667], [$w, $h]);
        $this->put("/staff/photos/$photo->id", ['caption' => 'লেখা']);
        $this->get("/gallery/$album->id")->assertSee('লেখা');
        $this->delete("/staff/content/album/$album->id");
        $this->get("/gallery/$album->id")->assertNotFound();
        $this->delete('/staff/trash', ['names' => ["album-$album->id"]]);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_design_home_and_settings(): void
    {
        $this->signedIn();
        foreach (['/staff/design', '/staff/home', '/staff/settings', '/staff/messages', '/staff/activity'] as $path) {
            $this->get($path)->assertOk();
        }
        $this->get('/staff/preview/kho')->assertOk()->assertSee('class="kho', false);
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('class="ko', false);
        $this->put('/staff/design', ['design' => 'other'])->assertSessionHasErrors('design');
        $this->put('/staff/design', ['design' => 'kho'])->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('class="kho', false);

        $sections = collect(config('site.sections'))->keys()->mapWithKeys(fn ($k, $i) => [$k => ['position' => 20 - $i, 'show' => 1]])->all();
        $this->put('/staff/home', ['sections' => $sections])->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->assertSame('faq', array_key_first(app(Site::class)->sections()));

        $all = collect(config('site.settings'))->collapse()->map(fn ($f) => $f[2])->all();
        $this->put('/staff/settings', ['phone' => ''] + $all)->assertSessionHasNoErrors();
        $this->put('/staff/home/fees', ['fees_rows' => '[{"text":"ভর্তি","amount":"৫০০০"},{"text":"টিউশন","amount":"40000"}]'])->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->get('/bn/admission')->assertSee('৳৪৫,০০০')->assertDontSee('ফোন:');
        $this->put('/staff/settings', ['facebook' => 'javascript:x'] + $all)->assertSessionHasErrors('facebook');
    }

    public function test_texts_are_written_in_two_languages(): void
    {
        $this->signedIn();
        $data = ['published_on' => '2026-12-01', 'is_published' => 1];
        $this->post('/staff/content/notice', $data)->assertSessionHasErrors(['title' => 'শিরোনাম অন্তত একটা ভাষায় দিন।']);
        $this->post('/staff/content/notice', $data + ['title_en' => 'Holiday', 'body_en' => '<p onclick="x()">a</p>'])->assertSessionHasNoErrors();
        $notice = Item::latest('id')->first();
        $this->assertSame(['', 'Holiday', null, '<p>a</p>'], [$notice->title, $notice->title_en, $notice->body, $notice->body_en]);
        $this->get('/staff/content/notice?q=holi')->assertSee('Holiday');
        $this->post('/staff/content/page', ['title' => 'x', 'slug' => 'bn'])->assertSessionHasErrors('slug');
        $this->get('/staff/preview/ga?lang=bn')->assertSee('<html lang="bn"', false)->assertSee('lang=en', false);
        $this->get('/staff/preview/ga')->assertSee('<html lang="en"', false);
    }

    public function test_a_changed_setting_keeps_the_other_language_as_the_form_showed_it(): void
    {
        $this->signedIn();
        $form = [];
        foreach (collect(config('site.home.hero')) as $key => $f) {
            $form[$key] = $f[2];
            if (array_key_exists(3, $f)) {
                $form["{$key}_en"] = $f[3];
            }
        }
        $this->put('/staff/home/hero', $form)->assertSessionHas('ok', 'কিছু বদলানো হয়নি।');
        $this->put('/staff/home/hero', ['admission_title' => 'ভর্তি চলছে'] + $form)->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->get('/admission')->assertSee('B.Ed. admission 2027 is open');
        $this->get('/bn/admission')->assertSee('ভর্তি চলছে');
        $this->put('/staff/home/hero', ['admission_title' => 'ভর্তি চলছে', 'admission_title_en' => ''] + $form);
        $this->app->forgetScopedInstances();
        $this->get('/admission')->assertSee('ভর্তি চলছে');
    }

    public function test_every_home_section_is_edited_and_previewed(): void
    {
        $this->signedIn();
        app(Site::class)->save('design', 'ga');
        $this->app->forgetScopedInstances();
        $this->get('/staff/home/other')->assertNotFound();
        foreach (config('site.home') as $section => $fields) {
            $this->get("/staff/home/$section")->assertOk();
            $form = collect($fields)->map(fn ($f) => $f[2])->all() + collect($fields)->filter(fn ($f) => array_key_exists(3, $f))->mapWithKeys(fn ($f, $k) => ["{$k}_en" => $f[3]])->all();
            $titles = ['section_title' => config("site.sections.$section.0"), 'section_title_en' => config("site.sections.$section.1")];
            $this->put("/staff/home/$section", $form + $titles)->assertSessionHasNoErrors()->assertSessionHas('ok', 'কিছু বদলানো হয়নি।');
            $this->app->forgetScopedInstances();
        }
        $this->assertNull(app(Site::class)->raw('sections'));

        $form = ['section_title' => 'ঘোষণা', 'section_title_en' => 'Announcements', 'notices_count' => 1, 'notices_text_en' => 'From the office', 'notices_button' => '', 'notices_button_en' => ''];
        Item::create(['type' => 'notice', 'title_en' => 'Second', 'title' => '', 'published_on' => today()->subDay()]);
        Item::create(['type' => 'notice', 'title_en' => 'First', 'title' => '', 'published_on' => today()]);
        $this->put('/staff/home/notices/preview', $form)->assertOk()->assertSee('Announcements')->assertSee('From the office')->assertDontSee('All notices');
        $this->put('/staff/home/notices/preview?lang=bn', $form)->assertOk()->assertSee('ঘোষণা');
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('All notices')->assertDontSee('Announcements');
        $this->put('/staff/home/notices', $form)->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('Announcements')->assertSee('First')->assertDontSee('Second')->assertDontSee('All notices');

        // Moving the sections keeps their names; the preview saves nothing.
        $order = ['sections' => ['notices' => ['position' => 9, 'show' => 0], 'faq' => ['position' => 1, 'show' => 1]]];
        $this->put('/staff/home/preview', $order)->assertOk()->assertDontSee('Announcements');
        $this->app->forgetScopedInstances();
        $this->get('/')->assertSee('Announcements');
        $this->put('/staff/home', $order)->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $sections = app(Site::class)->sections();
        $this->assertSame(['faq', 'Announcements', false], [array_key_first($sections), $sections['notices']['en'], $sections['notices']['show']]);

        $this->put('/staff/home/notices', ['notices_count' => 0] + $form)->assertSessionHasErrors('notices_count');
        foreach (['[{"text":"x","url":"javascript:x"}]', '[{"text":"x","icon":"no-such"}]', '['.implode(',', array_fill(0, 25, '{"text":"x"}')).']'] as $wrong) {
            $this->put('/staff/home/resources', ['resources_rows' => $wrong])->assertSessionHasErrors('resources_rows');
        }
        $this->put('/staff/home/resources', ['resources_rows' => '[{"text":"খাতা","text_en":"Notebook","url":"/faq","other":"x"},{"icon":"star"}]'])->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->assertSame('[{"text":"খাতা","text_en":"Notebook","url":"/faq"}]', app(Site::class)->own('resources_rows'));
        $this->app->forgetScopedInstances();
        $this->get('/bn')->assertSee('href="'.url('/bn/faq').'"', false)->assertSee('খাতা');
    }

    private function feed(array $videos): string
    {
        $entries = collect($videos)->map(fn ($title, $id) => "<entry><yt:videoId>$id</yt:videoId><title>$title</title></entry>")->join('');

        return '<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">'.$entries.'</feed>';
    }

    public function test_reviews_come_from_a_youtube_playlist(): void
    {
        $feed = $this->feed(['aaaaaaaaaaa' => 'আগের ভিডিও', 'bbbbbbbbbbb' => 'Review &amp; thanks', 'ccccccccccc' => 'নমুনা প্রশিক্ষণার্থী', 'ddddddddddd' => 'বাদ']);
        $later = $this->feed(['eeeeeeeeeee' => 'নতুন ভিডিও', 'ddddddddddd' => 'বাদ', 'ccccccccccc' => 'মুছে ফেলা']);
        Http::fake(['www.youtube.com/feeds/*' => Http::sequence()->push($feed)->push($later)->push($later)->push('', 404)]);
        Person::create(['kind' => 'review', 'name' => 'আছে', 'link' => 'https://youtu.be/aaaaaaaaaaa']);
        $list = 'https://www.youtube.com/playlist?list=PLsample-12345';
        $this->signedIn();

        $this->get('/staff/reviews/import?from='.urlencode($list))->assertOk()->assertSee('৩টা নতুন ভিডিও')->assertSee('Review &amp; thanks', false)->assertDontSee('আগের ভিডিও');
        Http::assertSent(fn ($r) => $r['playlist_id'] === 'PLsample-12345');

        $this->post('/staff/reviews/import', ['list' => $list, 'daily' => '1', 'videos' => [
            'bbbbbbbbbbb' => ['add' => '1', 'name' => 'Sample', 'rating' => '5'],
            'ccccccccccc' => ['add' => '1', 'name' => 'নমুনা', 'rating' => ''],
            'ddddddddddd' => ['name' => 'বাদ', 'rating' => ''],
            'aaaaaaaaaaa' => ['add' => '1', 'name' => 'দ্বিতীয়বার'],
        ]])->assertSessionHasNoErrors()->assertSessionHas('ok', '২টা রিভিউ যোগ হয়েছে। এখন থেকে রোজ এই প্লেলিস্ট দেখা হবে।');
        $this->assertSame(3, Person::where('kind', 'review')->count());
        $added = Person::where('name_en', 'Sample')->first();
        $this->assertSame(['bbbbbbbbbbb', 5, true, ''], [$added->video(), $added->rating, $added->is_published, $added->name]);
        $this->assertGreaterThan(Person::where('name', 'নমুনা')->value('id'), $added->id);

        // Every day: only what staff have not been shown, not what they left out or deleted, and hidden.
        Person::where('name', 'নমুনা')->delete();
        $this->artisan('site:fetch-reviews')->assertSuccessful();
        $this->artisan('site:fetch-reviews')->assertSuccessful();
        $this->assertSame(['নতুন ভিডিও'], Person::where('is_published', false)->pluck('name')->all());
        $this->assertSame(['1 new review, waiting to be switched on'], Activity::where('staff_name', 'YouTube')->pluck('subject')->all());
        $this->artisan('site:fetch-reviews')->assertFailed();

        $this->delete('/staff/reviews/daily')->assertRedirect('/staff/reviews/import');
        $this->artisan('site:fetch-reviews')->assertSuccessful();
    }

    public function test_reviews_come_from_video_links(): void
    {
        Http::fake([
            '*oembed*bbbbbbbbbbb*' => Http::response(['title' => 'Sample']),
            '*oembed*' => Http::response('Unauthorized', 401),
        ]);
        $this->signedIn();
        $this->get('/staff/reviews/import?from='.urlencode("https://youtu.be/bbbbbbbbbbb\nhttps://youtu.be/ccccccccccc"))->assertOk()->assertSee('১টা নতুন ভিডিও')->assertSee('Sample')->assertDontSee('name="daily"', false);
        $this->get('/staff/reviews/import?from='.urlencode('https://example.com/x'))->assertOk()->assertSee('প্লেলিস্ট বা ভিডিওর লিংক নয়');
        $this->post('/staff/reviews/import', ['videos' => ['bbbbbbbbbbb' => ['add' => '1', 'name' => '']]])->assertSessionHasErrors();
    }

    public function test_a_list_is_sifted_and_changed_many_at_once(): void
    {
        $this->signedIn();
        $on = Item::create(['type' => 'notice', 'title' => 'চালু', 'title_en' => 'On', 'published_on' => '2026-12-01']);
        $off = Item::create(['type' => 'notice', 'title' => 'বন্ধ', 'title_en' => 'Off', 'body' => '<p>লেখা</p>', 'published_on' => '2026-12-01', 'is_published' => false]);
        $blog = Item::create(['type' => 'blog', 'title' => 'ব্লগ', 'published_on' => '2026-12-01']);
        $this->get('/staff/content/notice?show=off')->assertOk()->assertSee('বন্ধ</a>', false)->assertDontSee('চালু</a>', false);
        $this->get('/staff/content/notice?show=en')->assertSee('বন্ধ</a>', false)->assertDontSee('চালু</a>', false);
        // Saving comes back to the list as it was left.
        $this->put("/staff/content/notice/$off->id", ['title' => 'বন্ধ', 'title_en' => 'Off', 'published_on' => '2026-12-01'])->assertRedirect(url('/staff/content/notice?show=en'));

        $bulk = fn (string $do, array $ids, string $kind = 'notice') => $this->post("/staff/content/$kind/bulk", ['do' => $do, 'ids' => $ids]);
        $bulk('off', [$on->id, $blog->id])->assertSessionHas('ok', '১টা সাইট থেকে সরানো হয়েছে।');
        $this->assertSame([false, true], [$on->refresh()->is_published, $blog->refresh()->is_published]);
        $this->postJson('/staff/content/notice/bulk', ['do' => 'on', 'ids' => [$on->id]])->assertOk();
        $this->assertTrue($on->refresh()->is_published);
        $this->postJson('/staff/content/notice/bulk', ['do' => 'on', 'ids' => [$blog->id]])->assertNotFound();
        $bulk('drop', [$on->id])->assertSessionHasErrors('do');
        $this->post('/staff/content/notice/bulk', ['do' => 'delete'])->assertSessionHasErrors('ids');
        $bulk('delete', [$on->id, $off->id])->assertSessionHas('ok', '২টা ট্র্যাশে রাখা হয়েছে।');
        $this->assertSame(0, Item::where('type', 'notice')->count());
        $bulk('delete', [$on->id])->assertSessionHas('notice', 'এগুলো আগেই মোছা হয়েছে।');

        // Files go with their records, for good only from the trash; the site's own pages stay.
        $this->post('/staff/content/blog', ['title' => 'x', 'published_on' => '2026-12-01', 'image' => UploadedFile::fake()->image('a.jpg')])->assertSessionHasNoErrors();
        $this->assertCount(1, Storage::disk('public')->allFiles());
        $image = Item::max('id');
        $bulk('delete', [$image], 'blog')->assertSessionHas('undo', ["blog-$image"]);
        $this->assertCount(1, Storage::disk('public')->allFiles());
        $this->delete('/staff/trash', ['names' => ["blog-$image"]]);
        $this->assertSame([], Storage::disk('public')->allFiles());
        // A slide's picture for phones too.
        $this->post('/staff/content/slide', ['title' => 'x', 'published_on' => '2026-12-01', 'image' => UploadedFile::fake()->image('a.jpg'), 'image_small' => UploadedFile::fake()->image('b.jpg')])->assertSessionHasNoErrors();
        $this->assertCount(2, Storage::disk('public')->allFiles());
        $slide = Item::max('id');
        $bulk('delete', [$slide], 'slide');
        $this->delete('/staff/trash', ['names' => ["slide-$slide"]]);
        $this->assertSame([], Storage::disk('public')->allFiles());
        $page = Page::firstWhere('slug', 'history');
        $added = Page::create(['title' => 'নিজের', 'slug' => 'own']);
        $bulk('delete', [$page->id, $added->id], 'page')->assertSessionHas('ok', '১টা ট্র্যাশে রাখা হয়েছে। সাইটের নিজের ১টা পাতা মোছা যায় না, শুধু বন্ধ রাখা যায়।');
        $this->assertTrue($page->exists());
        $this->assertNull(Page::find($added->id));
    }

    public function test_the_first_page_says_what_waits(): void
    {
        $this->signedIn();
        Page::query()->update(['title_en' => 'x', 'body_en' => 'x']);
        Item::query()->delete();
        Link::query()->delete();
        $this->get('/staff')->assertSee('সব কাজ শেষ');

        $message = Message::create(['name' => 'দর্শনার্থী', 'contact' => '01XXXXXXXXX', 'body' => 'প্রশ্ন']);
        Person::create(['kind' => 'review', 'name' => 'ক', 'name_en' => 'K', 'is_published' => false]);
        Item::create(['type' => 'news', 'title' => 'শেষ হচ্ছে', 'published_on' => today(), 'ends_on' => today()->addDays(2)]);
        Item::create(['type' => 'news', 'title' => 'দেরি আছে', 'title_en' => 'Later', 'published_on' => today(), 'ends_on' => today()->addDays(9)]);
        Album::create(['title' => 'খালি', 'title_en' => 'Empty']);
        $this->get('/staff')->assertSeeInOrder(['১টা বার্তার উত্তর বাকি', '১টা রিভিউ সাইটে নেই', 'শেষ হচ্ছে', '২ দিন পরে', '১টা অ্যালবামে ছবি নেই', '১টা জিনিসে ইংরেজি লেখা নেই', 'নতুন খবর ১'])->assertDontSee('দেরি আছে');

        $this->put("/staff/messages/$message->id", ['answered' => 1])->assertSessionHasNoErrors();
        $this->get('/staff')->assertDontSee('উত্তর বাকি');
        $this->assertSame('নমুনা স্টাফ', $message->refresh()->answered_by);
        $this->put("/staff/messages/$message->id", ['answered' => 0]);
        $this->assertNull($message->refresh()->answered_at);
    }

    public function test_search_goes_over_everything(): void
    {
        $this->signedIn();
        $notice = Item::create(['type' => 'notice', 'title' => "পড\u{09BC}ার নিয়ম", 'title_en' => 'Rules', 'published_on' => '2026-12-01']);
        $album = Album::create(['title' => 'নমুনা']);
        $album->photos()->create(['path' => 'images/a.webp', 'caption' => 'বাগানের ছবি']);
        Message::create(['name' => 'দর্শনার্থী', 'contact' => '01XXXXXXXXX', 'body' => 'হোস্টেল আছে?']);
        $see = fn (string $words, string ...$in) => $this->get('/staff/search?q='.urlencode($words), ['X-Requested-With' => 'XMLHttpRequest'])->assertOk()->assertDontSee('<html', false)->assertSeeInOrder($in, false);
        $see("প\u{09DC}ার", "/staff/content/notice/$notice->id", 'নোটিশ');
        $see('rules', "/staff/content/notice/$notice->id");
        $see('বাগান', "/staff/content/album/$album->id");
        $see('হোস্টেল', '/staff/messages/'.Message::max('id'));
        $see('EIIN', '/staff/settings#f-eiin');
        $see('139150', '/staff/settings#f-eiin');
        $see('ডিজাইন', '/staff/design');
        $see('<b>', '&lt;b&gt;');
        $see('', 'নতুন নোটিশ');
        $this->get('/staff/search?q=rules')->assertSee('<html', false)->assertSee("/staff/content/notice/$notice->id");
        $this->get('/staff/messages?q='.urlencode('হোস্টেল'))->assertSee('দর্শনার্থী');
    }

    public function test_what_is_deleted_waits_in_the_trash(): void
    {
        $this->signedIn();
        $this->get('/staff/trash')->assertOk()->assertSee('ট্র্যাশ খালি');
        $notice = Item::create(['type' => 'notice', 'title' => 'নোটিশ এক', 'published_on' => '2026-12-01']);
        $page = Page::create(['title' => 'নিজের পাতা', 'slug' => 'own']);
        $album = Album::create(['title' => 'অ্যালবাম এক']);
        [$a, $b] = [$album->photos()->create(['path' => 'images/a.webp']), $album->photos()->create(['path' => 'images/b.webp'])];
        Storage::disk('public')->put('images/a.webp', 'a');
        Storage::disk('public')->put('images/b.webp', 'b');
        $message = Message::create(['name' => 'দর্শনার্থী', 'contact' => '01XXXXXXXXX', 'body' => 'x']);

        $this->delete("/staff/content/notice/$notice->id")->assertSessionHas('undo', ["notice-$notice->id"]);
        $this->get('/staff/content/notice')->assertSee('ফেরান')->assertDontSee('নোটিশ এক');
        $this->get("/notices/$notice->id")->assertNotFound();
        $this->post('/staff/trash/restore', ['names' => ["notice-$notice->id"]])->assertSessionHas('ok', '১টা ফেরানো হয়েছে।');
        $this->get('/staff/content/notice')->assertSee('নোটিশ এক');
        $this->post('/staff/trash/restore', ['names' => ["notice-$notice->id", 'nothing-1', 'x', 'notice-1 or 1']])->assertSessionHas('notice');

        // A name says its kind: a notice is not found as a blog post, nor anything that is not deleted.
        $this->delete('/staff/trash', ['names' => ["notice-$notice->id"]])->assertSessionHas('notice');
        $this->delete("/staff/content/notice/$notice->id");
        $this->delete('/staff/trash', ['names' => ["blog-$notice->id"]])->assertSessionHas('notice');
        $this->assertNotNull(Item::withTrashed()->find($notice->id));

        // Its address stays taken, and the form says where to look.
        $this->delete("/staff/content/page/$page->id");
        $this->get('/own')->assertNotFound();
        $this->post('/staff/content/page', ['title' => 'x', 'slug' => 'own'])->assertSessionHasErrors(['slug' => 'এই ঠিকানায় একটা পাতা আছে। তালিকায় না পেলে ট্র্যাশে দেখুন: সেখান থেকে ফেরানো বা একেবারে মোছা যায়।']);

        // A picture by itself, then with its album.
        $this->delete("/staff/photos/$a->id");
        $this->delete("/staff/messages/$message->id")->assertRedirect('/staff/messages');
        $this->get("/staff/messages/$message->id")->assertNotFound();
        $this->get('/staff/trash')->assertSee('অ্যালবাম: অ্যালবাম এক')->assertSee('দর্শনার্থী')->assertSee('নিজের পাতা')->assertSee('আর ৩০ দিন থাকবে');
        $this->delete("/staff/content/album/$album->id");
        $this->get('/staff/trash')->assertDontSee('অ্যালবাম: অ্যালবাম এক')->assertSee('অ্যালবাম এক');
        $this->post('/staff/trash/restore', ['names' => ["album-$album->id"]]);
        $this->assertSame([$b->id], $album->photos()->pluck('id')->all());
        $this->delete("/staff/content/album/$album->id");

        $this->travel(29)->days();
        $this->artisan('site:empty-trash')->expectsOutput('Deleted for good: 0');
        $this->travel(2)->days();
        $this->artisan('site:empty-trash')->expectsOutput('Deleted for good: 4');
        $this->assertSame([], Storage::disk('public')->allFiles());
        $this->assertSame([0, 0, 0], [Album::withTrashed()->count(), Photo::withTrashed()->count(), Message::withTrashed()->count()]);
    }

    public function test_messages_are_read_and_answered(): void
    {
        $this->signedIn();
        $phone = Message::create(['name' => 'এক', 'contact' => '+880 1700-000000', 'body' => 'প্রথম প্রশ্ন']);
        $email = Message::create(['name' => 'দুই', 'contact' => 'visitor@example.com', 'body' => 'দ্বিতীয় প্রশ্ন']);
        $this->assertSame(['8801700000000', null, null, 'visitor@example.com'], [$phone->phone(), $phone->email(), $email->phone(), $email->email()]);
        $this->assertSame('8801700000000', (new Message(['contact' => 'ফোন ০১৭০০ ০০০ ০০০']))->phone());
        $this->assertNull((new Message(['contact' => '02-55000000']))->phone());

        $this->get('/staff/messages')->assertOk()->assertSee('class="new"', false);
        $this->assertNull($phone->refresh()->seen_at);
        $this->get("/staff/messages/$phone->id")->assertSee('https://wa.me/8801700000000', false)->assertSee('tel:+8801700000000', false)->assertDontSee('mailto:')->assertSee('ভর্তি ও ফি');
        $this->assertNotNull($phone->refresh()->seen_at);
        $this->get("/staff/messages/$email->id")->assertSee('mailto:visitor@example.com', false)->assertDontSee('wa.me');

        $this->put("/staff/messages/$phone->id", ['note' => 'আবার ফোন', 'answered' => 1])->assertSessionHasNoErrors();
        $this->assertSame(['আবার ফোন', true], [$phone->refresh()->note, $phone->answered_at !== null]);
        $this->put("/staff/messages/$phone->id", ['note' => ''])->assertSessionHas('ok', 'নোট সেভ হয়েছে।');
        $this->assertSame([null, true], [$phone->refresh()->note, $phone->answered_at !== null]);
        $this->get('/staff/messages?show=waiting')->assertSee('দ্বিতীয় প্রশ্ন')->assertDontSee('প্রথম প্রশ্ন');
        $this->get('/staff/messages?show=done')->assertSee('প্রথম প্রশ্ন')->assertDontSee('দ্বিতীয় প্রশ্ন');

        $this->get('/staff/messages/replies')->assertOk()->assertSee('প্রসপেক্টাস');
        $this->put('/staff/messages/replies', ['replies' => [['title' => 'ক', 'text' => '']]])->assertSessionHasErrors();
        $this->put('/staff/messages/replies', ['replies' => [['title' => 'ক্লাস', 'text' => 'শুক্রবার'], ['title' => '', 'text' => '']]])->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->get("/staff/messages/$email->id")->assertSee('ক্লাস')->assertDontSee('ভর্তি ও ফি');
        $this->put('/staff/messages/replies', ['replies' => [['title' => '', 'text' => '']]])->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->get("/staff/messages/$email->id")->assertDontSee('data-ready', false);
    }

    public function test_earlier_texts_come_back(): void
    {
        $this->signedIn();
        $notice = Item::create(['type' => 'notice', 'title' => 'প্রথম', 'body' => '<p>এক</p>', 'published_on' => '2026-12-01']);
        $url = "/staff/content/notice/$notice->id";
        $this->get($url)->assertOk()->assertDontSee('আগের সংস্করণ');
        $form = ['title' => 'দ্বিতীয়', 'body' => '<p>দুই</p>', 'published_on' => '2026-12-02', 'is_published' => 1];
        $this->put($url, $form)->assertSessionHasNoErrors();
        // Saved again with nothing new, or only a switch: no version of that.
        $this->put($url, ['is_published' => 0] + $form)->assertSessionHasNoErrors();
        $this->assertSame(1, Version::count());
        $version = Version::sole();
        $this->assertSame(["notice-$notice->id", 'নমুনা স্টাফ'], [$version->subject, $version->staff_name]);
        $this->assertEqualsCanonicalizing(['title', 'body', 'published_on'], array_keys($version->changed));
        $this->get($url)->assertSee('আগের সংস্করণ')->assertSee('এক');

        $this->post("$url/versions/$version->id")->assertSessionHas('ok');
        $notice->refresh();
        $this->assertSame(['প্রথম', '<p>এক</p>', '2026-12-01', false], [$notice->title, $notice->body, $notice->published_on->toDateString(), $notice->is_published]);
        $this->assertSame(2, Version::count());
        $this->post("$url/versions/".Version::max('id'));
        $this->assertSame('দ্বিতীয়', $notice->refresh()->title);

        // Only of its own record, and the last twenty.
        $other = Item::create(['type' => 'notice', 'title' => 'অন্য', 'published_on' => '2026-12-01']);
        $this->post("/staff/content/notice/$other->id/versions/$version->id")->assertNotFound();
        $this->post("/staff/settings/versions/$version->id")->assertNotFound();
        foreach (range(1, 22) as $i) {
            $this->put($url, ['title' => "লেখা $i"] + $form);
        }
        $this->assertSame(20, Version::where('subject', "notice-$notice->id")->count());
        $this->delete($url);
        $this->delete('/staff/trash', ['names' => ["notice-$notice->id"]]);
        $this->assertSame(0, Version::count());
    }

    public function test_earlier_settings_come_back(): void
    {
        $this->signedIn();
        $site = function () {
            $this->app->forgetScopedInstances();

            return app(Site::class);
        };
        [$title, $english] = [$site()->own('hero_title'), $site()->own('hero_title_en')];
        $form = collect(config('site.home.hero'))->reject(fn ($f) => $f[1] === 'image')->map(fn ($f, $key) => $site()->own($key));
        $this->put('/staff/home/hero', ['hero_title' => 'নতুন শিরোনাম', 'hero_title_en' => 'New title'] + $form->all())->assertSessionHasNoErrors();
        $this->assertSame('New title', $site()->own('hero_title_en'));
        $version = Version::sole();
        $this->assertSame(['section-hero', ['hero_title', 'hero_title_en']], [$version->subject, array_keys($version->changed)]);
        $this->get('/staff/home/hero')->assertSee('আগের সংস্করণ');
        $site();
        $this->post("/staff/settings/versions/$version->id")->assertSessionHas('ok');
        $this->assertSame([$title, $english], [$site()->own('hero_title'), $site()->own('hero_title_en')]);
        $this->get('/staff/settings')->assertOk()->assertDontSee('আগের সংস্করণ');
    }

    public function test_a_bad_picture_saves_no_text(): void
    {
        $this->signedIn();
        $form = collect(config('site.home.hero'))->reject(fn ($f) => $f[1] === 'image')->map(fn ($f, $key) => app(Site::class)->own($key))->all();
        $this->put('/staff/home/hero', ['hero_title' => 'নতুন', 'hero_image' => UploadedFile::fake()->createWithContent('a.png', 'x')] + $form)->assertSessionHasErrors('hero_image');
        $this->assertDatabaseMissing('settings', ['key' => 'hero_title']);
    }

    public function test_a_section_name_comes_back_in_its_place(): void
    {
        $this->signedIn();
        $site = function () {
            $this->app->forgetScopedInstances();

            return app(Site::class);
        };
        $this->get('/staff');
        $form = collect(config('site.home.reviews'))->map(fn ($f, $key) => $site()->own($key))->all();
        $before = $site()->sections();
        $this->put('/staff/home/reviews', ['section_title' => 'অন্য নাম', 'section_title_en' => 'Another'] + $form)->assertSessionHasNoErrors();
        $this->assertSame('Another', $site()->sections()['reviews']['en']);
        $this->post('/staff/settings/versions/'.Version::max('id'));
        $this->assertSame($before, $site()->sections());
    }

    public function test_a_form_keeps_a_draft(): void
    {
        $this->signedIn();
        $this->post('/staff/drafts/notice-new', ['_token' => 'x', 'title' => 'আধা লেখা', 'title_en' => '', 'body' => '<p>শুরু</p>', 'is_published' => '0', 'more' => ['a']])->assertNoContent();
        $this->assertSame(['title' => 'আধা লেখা', 'title_en' => null, 'body' => '<p>শুরু</p>', 'is_published' => '0'], Draft::sole()->data);
        $this->get('/staff/content/notice/new')->assertSee('আধা লেখা')->assertSee('সেভ না করা খসড়া');
        $this->get('/staff/content/blog/new')->assertDontSee('আধা লেখা')->assertDontSee('সেভ না করা খসড়া');
        $this->get('/staff')->assertSee('নতুন নোটিশ')->assertSee('সেভ না করা খসড়া');
        foreach (['nothing-new', 'notice-999', 'notice-x', 'notice', 'section-nothing', 'section', 'message-1'] as $subject) {
            $this->post("/staff/drafts/$subject", ['title' => 'x'])->assertNotFound();
        }

        // Nobody else's.
        $this->signedIn(['id' => '00000000-0000-4000-8000-000000000009'])->get('/staff/content/notice/new')->assertDontSee('আধা লেখা');
        $this->signedIn();

        // A mistake comes back with what was sent; once saved, the draft is gone.
        $this->from('/staff/content/notice/new')->followingRedirects()->post('/staff/content/notice', ['title' => 'পাঠানো', 'published_on' => 'x'])->assertSee('পাঠানো')->assertDontSee('আধা লেখা');
        $this->assertSame(1, Draft::count());
        $this->post('/staff/content/notice', ['title' => 'শেষ', 'published_on' => '2026-12-01'])->assertSessionHasNoErrors();
        $this->assertSame(0, Draft::count());

        // Someone saved the record since: the draft says so.
        $id = Item::max('id');
        $this->post("/staff/drafts/notice-$id", ['title' => 'আমার'])->assertNoContent();
        $this->get("/staff/content/notice/$id")->assertSee('আমার')->assertDontSee('এর মধ্যে আসল লেখাটা');
        $this->travel(1)->minutes();
        $this->signedIn(['id' => '00000000-0000-4000-8000-000000000009'])->put("/staff/content/notice/$id", ['title' => 'তাঁর', 'published_on' => '2026-12-01']);
        $this->signedIn()->get("/staff/content/notice/$id")->assertSee('আমার')->assertSee('এর মধ্যে আসল লেখাটা');
        $this->delete("/staff/drafts/notice-$id")->assertRedirect("/staff/content/notice/$id");
        $this->get("/staff/content/notice/$id")->assertSee('তাঁর')->assertDontSee('আমার');

        $this->post('/staff/drafts/settings', ['name' => 'খসড়া নাম'])->assertNoContent();
        $this->get('/staff/settings')->assertSee('খসড়া নাম');
        $this->get('/')->assertDontSee('খসড়া নাম');
        $this->post('/staff/drafts/section-hero', ['hero_title' => 'খসড়া শিরোনাম'])->assertNoContent();
        $this->get('/staff/home/hero')->assertSee('খসড়া শিরোনাম');
        $this->travel(31)->days();
        $this->artisan('site:empty-trash');
        $this->assertSame(0, Draft::count());
    }

    public function test_texts_are_seen_before_they_are_saved(): void
    {
        $this->signedIn();
        $new = ['title' => 'দেখার নোটিশ', 'title_en' => 'Notice to see', 'body' => '<p>লেখা</p><script>x()</script>', 'published_on' => '2026-12-01'];
        $this->post('/staff/content/notice/preview', $new)->assertOk()->assertSee('Notice to see')->assertSee('শুধু আপনি দেখছেন')->assertDontSee('x()', false);
        $this->post('/staff/content/notice/preview?lang=bn', $new)->assertSee('<h1>দেখার নোটিশ</h1>', false);
        $this->post('/staff/content/blog/preview', ['title' => 'তারিখ ছাড়া', 'published_on' => 'x'])->assertOk()->assertSee('তারিখ ছাড়া');
        $this->assertSame(0, Item::count());

        $page = Page::where('slug', 'admission')->first() ?? Page::create(['title' => 'ভর্তি', 'slug' => 'admission', 'is_system' => true]);
        $this->put("/staff/content/page/preview?id=$page->id", ['title' => 'বদলানো ভর্তি', 'title_en' => ''])->assertOk()->assertSee('বদলানো ভর্তি')->assertSee('class="admission"', false);
        $this->assertNotSame('বদলানো ভর্তি', $page->refresh()->title);
        $this->get("/staff/content/page/$page->id")->assertSee("preview?id=$page->id&amp;lang=bn", false);
        $this->post('/staff/content/trainee/preview', ['name' => 'x'])->assertNotFound();
        $this->put('/staff/content/notice/preview?id=999', $new)->assertNotFound();
    }

    public function test_the_library_knows_where_a_file_is_used(): void
    {
        $this->signedIn();
        $upload = fn ($name) => 'images/'.basename($this->post('/staff/upload', ['file' => UploadedFile::fake()->image($name, 60, 40)])->assertOk()->json('url'));
        [$cover, $inText, $free] = [$upload('cover.jpg'), $upload('inside.png'), $upload('spare.png')];
        $pdf = 'files/'.basename($this->post('/staff/upload', ['file' => UploadedFile::fake()->createWithContent('rules.pdf', '%PDF-1.4 x')])->json('url'));

        // One picture for two posts, chosen and not uploaded again; a PDF is no picture.
        $new = ['published_on' => '2026-12-01', 'is_published' => 1];
        $this->post('/staff/content/blog', ['title' => 'লেখা এক', 'image_pick' => $cover, 'body' => '<p><img src="'.Media::url($inText).'"></p>'] + $new)->assertSessionHasNoErrors();
        $this->post('/staff/content/blog', ['title' => 'লেখা দুই', 'image_pick' => $cover] + $new)->assertSessionHasNoErrors();
        $this->post('/staff/content/blog', ['title' => 'লেখা তিন', 'image_pick' => $pdf] + $new);
        $this->post('/staff/content/blog', ['title' => 'লেখা চার', 'image_pick' => '../../.env'] + $new);
        $this->assertSame([$cover, $cover, null, null], Item::orderBy('id')->pluck('image')->all());
        $this->post('/staff/content/blog/preview', ['title' => 'x', 'image_pick' => $cover])->assertSee($cover);

        $this->get('/staff/files')->assertOk()->assertSee('cover.jpg')->assertSee('লেখা: লেখা এক')->assertSee('rules.pdf');
        $this->get('/staff/files?show=unused')->assertSee('spare.png')->assertSee('rules.pdf')->assertDontSee('cover.jpg')->assertDontSee('inside.png');
        $this->get('/staff/files?q='.urlencode('লেখা দুই'))->assertSee('cover.jpg')->assertDontSee('spare.png');
        $this->get('/staff/files?show=pdf', ['X-Requested-With' => 'XMLHttpRequest'])->assertSee("data-path=\"$pdf\"", false)->assertDontSee('<html', false)->assertDontSee('cover.jpg');

        // What is in use stays, also when one of the two lets it go.
        $this->delete('/staff/files', ['paths' => [$cover, $inText, $free, 'images/../x']])->assertSessionHas('ok');
        Storage::disk('public')->assertExists([$cover, $inText])->assertMissing($free);
        [$one, $two] = Item::orderBy('id')->take(2)->get()->all();
        $this->put("/staff/content/blog/$one->id", ['title' => 'লেখা এক', 'image_remove' => 1] + $new);
        $this->assertNull($one->refresh()->image);
        Storage::disk('public')->assertExists($cover);
        // The picture of an earlier version's text is still needed.
        $this->delete('/staff/files', ['paths' => [$inText]])->assertSessionHas('notice');
        $two->delete();
        $this->get('/staff/files')->assertSee('ট্র্যাশে, লেখা: লেখা দুই');
        $this->delete('/staff/trash', ['names' => ["blog-$two->id"]]);
        Storage::disk('public')->assertMissing($cover);
        $this->assertDatabaseMissing('uploads', ['path' => $cover]);

        $this->put('/staff/home/hero', ['hero_image_pick' => $inText] + collect(config('site.home.hero'))->reject(fn ($f) => $f[1] === 'image')->map(fn ($f, $key) => app(Site::class)->own($key))->all())->assertSessionHasNoErrors();
        $this->assertSame($inText, Setting::find('hero_image')->value);
    }

    public function test_an_album_takes_from_the_library_and_a_picture_is_replaced(): void
    {
        $this->signedIn();
        $album = Album::create(['title' => 'অ্যালবাম']);
        $path = 'images/'.basename($this->post('/staff/upload', ['file' => UploadedFile::fake()->image('a.jpg', 60, 40)])->json('url'));
        $this->post("/staff/album/$album->id/photos", ['file_pick' => $path])->assertOk();
        $photo = $album->photos()->sole();
        $this->assertSame($path, $photo->path);
        $this->post("/staff/photos/$photo->id/picture", ['file' => UploadedFile::fake()->image('b.jpg', 40, 60)])->assertOk();
        $this->assertNotSame($path, $photo->refresh()->path);
        $this->assertSame([$photo->path], Storage::disk('public')->allFiles());
        $this->postJson("/staff/photos/$photo->id/picture")->assertUnprocessable();
    }

    /** @param list<list<string|int>> $rows */
    private function excel(array $rows): UploadedFile
    {
        $zip = new \ZipArchive;
        $zip->open($file = tempnam(sys_get_temp_dir(), 'x'), \ZipArchive::OVERWRITE);
        $strings = $cells = '';
        $n = 0;
        foreach ($rows as $r => $row) {
            $cells .= '<row r="'.($r + 1).'">';
            foreach ($row as $c => $cell) {
                if ($cell === '') {
                    continue;
                }
                $at = chr(65 + $c).($r + 1);
                if (is_int($cell)) {
                    $cells .= "<c r=\"$at\"><v>$cell</v></c>";
                } else {
                    $cells .= "<c r=\"$at\" t=\"s\"><v>".$n++.'</v></c>';
                    $strings .= '<si><r><t>'.mb_substr($cell, 0, 1).'</t></r><r><t xml:space="preserve">'.mb_substr($cell, 1).'</t></r></si>';
                }
            }
            $cells .= '</row>';
        }
        $main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
        $zip->addFromString('xl/workbook.xml', "<workbook $main xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><sheets><sheet name=\"A\" sheetId=\"2\" r:id=\"rId7\"/></sheets></workbook>");
        $zip->addFromString('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Target="worksheets/sheet3.xml"/></Relationships>');
        $zip->addFromString('xl/worksheets/sheet3.xml', "<worksheet $main><sheetData>$cells</sheetData></worksheet>");
        $zip->addFromString('xl/sharedStrings.xml', "<sst $main>$strings</sst>");
        $zip->close();

        return new UploadedFile($file, 'list.xlsx', test: true);
    }

    public function test_trainees_come_from_excel(): void
    {
        $this->signedIn();
        Person::create(['kind' => 'trainee', 'name' => 'নমুনা দুই', 'session' => '২০২৬']);
        $this->get('/staff/content/trainee')->assertSee('Excel থেকে আনুন');
        $this->get('/staff/content/review')->assertDontSee('Excel থেকে আনুন');
        $this->get('/staff/content/review/import')->assertNotFound();
        $this->get('/staff/content/trainee/import')->assertOk();

        $file = $this->excel([['Roll', 'নাম', "Father's Name", 'Name (English)', 'Session'], [1, 'নমুনা এক', 'পিতা এক', 'Sample One', 2026], [2, 'নমুনা দুই', '', '', 2026], [], [3, '', 'পিতা তিন', 'Sample Three', '']]);
        $page = $this->post('/staff/content/trainee/import', ['file' => $file])->assertOk();
        $this->assertSame(['', 'name', '', 'name_en', 'session'], $page->viewData('columns'));
        $this->assertTrue($page->viewData('header'));
        $this->assertSame(1, Person::count());

        $this->post('/staff/content/trainee/import/add', ['rows' => json_encode($page->viewData('rows')), 'columns' => $page->viewData('columns'), 'header' => 1, 'session' => '২০২৫', 'is_published' => 1])
            ->assertSessionHasNoErrors()->assertSessionHas('ok', '২টা নাম যোগ হয়েছে। ১টা আগে থেকেই ছিল, তাই বাদ।');
        $this->assertSame([['নমুনা এক', 'Sample One', '২০২৬'], ['', 'Sample Three', '২০২৫']], Person::where('name', '!=', 'নমুনা দুই')->orderByDesc('id')->get()->map(fn ($p) => [$p->name, $p->name_en, $p->session])->all());
        $this->get('/trainees')->assertSee('Sample Three')->assertDontSee('পিতা');

        // Cells copied from Excel, without a row of names; hidden until someone turns them on.
        $page = $this->post('/staff/content/alumni/import', ['text' => "Sample Four\t2024\tব্যাংকে আছেন এখন\nSample Five\t2024\t\n\t2024\t\n"]);
        $this->assertSame([['name_en', 'session', 'name'], false], [$page->viewData('columns'), $page->viewData('header')]);
        $this->post('/staff/content/alumni/import/add', ['rows' => json_encode($page->viewData('rows')), 'columns' => ['name_en', 'session', 'note']])->assertSessionHas('ok', '২টা নাম যোগ হয়েছে। ১টা সারিতে নাম নেই, তাই বাদ।');
        $this->assertSame(['ব্যাংকে আছেন এখন', false], [Person::where('name_en', 'Sample Four')->value('note'), Person::where('name_en', 'Sample Four')->first()->is_published]);
        $this->post('/staff/content/alumni/import/add', ['rows' => '[["x"]]', 'columns' => ['is_published']])->assertSessionHasErrors('columns');

        // Two of one name in a file are two people; one saved before is known by either spelling of য়.
        Person::create(['kind' => 'trainee', 'name' => "নমুনা রা\u{09DF}", 'session' => '২০২৬']);
        $this->post('/staff/content/trainee/import/add', ['rows' => json_encode([['একই নাম'], ['একই নাম'], ["নমুনা রা\u{09AF}\u{09BC}"]]), 'columns' => ['name'], 'session' => '2026'])->assertSessionHas('ok', '২টা নাম যোগ হয়েছে। ১টা আগে থেকেই ছিল, তাই বাদ।');

        $bad = fn ($content, $name) => $this->post('/staff/content/trainee/import', ['file' => UploadedFile::fake()->createWithContent($name, $content)])->assertSessionHasErrors('file');
        $bad("\xD0\xCF\x11\xE0old", 'a.xls');
        $bad("PK\x03\x04broken", 'a.xlsx');
        $bad("\xFF\xD8\x00\x01", 'a.csv');
        $bad(str_repeat("নাম\n", 502), 'a.csv');
        $this->post('/staff/content/trainee/import')->assertSessionHasErrors('text');
    }

    public function test_visitors_and_their_time_are_counted(): void
    {
        $this->travelTo(now()->setTime(12, 0));
        $get = fn ($path, $agent = 'Mozilla/5.0 Firefox') => $this->get($path, ['User-Agent' => $agent]);
        $this->assertSame([], $get('/')->assertOk()->assertSee('js/count.js', false)->assertDontSee('data-ga', false)->headers->getCookies());
        // Both languages tell the same address.
        $this->get('/bn')->assertSee('data-to="'.config('app.url').'/count"', false);
        DB::table('visits')->delete();
        $get('/');
        $get('/bn/notices?category=x');
        $get('/notices', 'Googlebot/2.1');
        $get('/nothing-here')->assertNotFound()->assertDontSee('js/count.js', false);
        $this->assertSame(['/' => 1, '/notices' => 1], DB::table('visits')->orderBy('page')->pluck('n', 'page')->map(fn ($n) => (int) $n)->all());

        $sign = fn (string $who, string $page, int $seconds = 0, bool $opened = true, array $more = [], string $agent = 'Mozilla/5.0 (Linux; Android 14) Mobile') => $this
            ->postJson('/count', ['v' => str_repeat($who, 32), 'p' => $page, 's' => $seconds, 'o' => $opened] + $more, ['User-Agent' => $agent]);
        DB::table('visits')->insert(['day' => today()->subDay()->toDateString(), 'page' => '*', 'n' => 4]);
        $sign('a', '/', more: ['r' => 'l.facebook.com'])->assertNoContent();
        $this->travel(25)->seconds();
        $sign('a', '/', 25, false);
        // More seconds than have passed are not believed.
        $sign('a', '/bn/notices', 3000, false);
        $sign('b', '/notices', agent: 'Mozilla/5.0 (Windows NT 10.0)');
        $sign('c', '/', agent: 'Googlebot/2.1')->assertNoContent();
        $sign('x', '/')->assertUnprocessable();
        $this->assertSame([[1, 30, 'phone', 'Facebook', 'web'], [1, 0, 'computer', null, 'web']], DB::table('trips')->get()->map(fn ($t) => [(int) $t->is_new, (int) $t->seconds, $t->device, $t->source, $t->place])->all());
        $this->assertStringNotContainsString('aaaa', json_encode(DB::table('trips')->get()));
        $this->assertSame(2, Usage::now());

        $student = Student::create(['ittc_id' => 'i1', 'code' => '101', 'name' => 'Sample One', 'is_active' => true]);
        Student::create(['ittc_id' => 'i2', 'code' => '102', 'name' => 'Sample Two', 'is_active' => true]);
        $this->travel(1)->hours();
        $sign('a', '/learn/subjects/7', more: ['w' => Usage::pass($student)]);
        $this->travel(70)->seconds();
        $sign('a', '/learn/subjects/7', 70, false, ['w' => 'forged']);
        $sign('a', '/');
        $this->assertSame([2, 4, 1], [Usage::sum(1)->people, Usage::sum(1)->visits, Usage::sum(1, 'lms')->people]);
        $this->assertSame([4, 2], array_values(Usage::days(2)->all()));
        $this->assertSame([-50, null], [Usage::change(1), Usage::change(7)]);

        $sign('a', '/learn', more: ['w' => Usage::pass(Student::firstWhere('code', '102'))]);
        $this->assertSame([4, 5], [Usage::sum(1)->people + 2, Usage::sum(1)->visits]);
        DB::table('trips')->latest('id')->limit(1)->delete();

        $this->signedIn()->get('/staff/visits?days=7')->assertOk()->assertSee('হোম পেজ')->assertSee('Facebook')->assertDontSee('Sample One');
        $this->get('/staff/visits?place=lms&days=7')->assertSee('LMS: একটি বিষয়')->assertSeeInOrder(['Sample Two', 'আসেননি', 'Sample One', '১ মিনিট ১০ সেকেন্ড']);
        $this->get('/staff/visits?place=lms&who=teachers&days=365')->assertOk();
        foreach (['days', 'people'] as $sheet) {
            $this->get("/staff/visits?place=lms&excel=$sheet")->assertDownload();
        }
        $this->get('/staff')->assertSee('এই সপ্তাহের ভিজিটর')->assertSee('<b>৬</b> জন', false);
        $this->travel(401)->days();
        $this->artisan('site:empty-trash');
        $this->assertSame(0, DB::table('trips')->count());
    }

    public function test_the_app_tells_its_use_later_and_only_once(): void
    {
        $this->travelTo(now()->setTime(12, 0));
        $student = Student::create(['ittc_id' => 'i1', 'code' => '101', 'name' => 'Sample One', 'is_active' => true]);
        $pass = Usage::pass($student);
        // The phone's clock is an hour behind; it had no network for two days.
        $clock = (now()->timestamp - 3600) * 1000;
        $look = fn (string $page, int $ago, int $seconds, bool $opened, ?string $w = null) => ['p' => $page, 'at' => $clock - $ago * 1000, 's' => $seconds, 'o' => $opened, 'w' => $w];
        $two = 2 * 86400;
        $send = fn (string $batch, array $looks) => $this->postJson('/count/app', ['v' => str_repeat('a', 32), 'b' => str_repeat($batch, 32), 'now' => $clock, 'tablet' => false, 'looks' => $looks]);
        $first = [$look('home', $two, 20, true), $look('/learn/work/3?x=1', $two - 100, 100, true, $pass), $look('home', 60, 0, true, $pass), $look('home', 0, 60, false, $pass)];
        $send('1', $first)->assertNoContent();
        $send('1', $first)->assertNoContent();
        $trips = DB::table('trips')->get();
        $this->assertSame([[today()->subDays(2)->toDateString(), 120, 2, "s$student->id"], [today()->toDateString(), 60, 1, "s$student->id"]], $trips->map(fn ($t) => [substr($t->day, 0, 10), (int) $t->seconds, (int) $t->views, $t->person])->all());
        $this->assertSame([1, 180], [Usage::now('app'), Usage::sum(7, 'app')->seconds]);
        $send('2', [$look('home', 0, 5000, false)])->assertUnprocessable();
        $send('2', [$look('/staff', 0, 5, false)])->assertUnprocessable();
        $this->signedIn()->get('/staff/visits?place=app&days=7')->assertOk()->assertSee('অ্যাপ: হোম')->assertSee('অ্যাপ: LMS: একটি অ্যাসাইনমেন্ট')->assertSee('৩ মিনিট');
    }

    public function test_google_analytics_runs_on_public_pages_when_its_id_is_given(): void
    {
        $this->assertStringNotContainsString('google', $this->get('/')->headers->get('Content-Security-Policy'));
        $this->signedIn()->put('/staff/settings', ['name' => 'x', 'ga_id' => '"><script>'])->assertSessionHasErrors('ga_id');
        app(Site::class)->save('ga_id', 'G-AB12CD34');
        $this->app->forgetInstance(Site::class);
        $this->assertStringContainsString("script-src 'self' https://*.googletagmanager.com", $this->get('/')->assertSee('data-ga="G-AB12CD34"', false)->headers->get('Content-Security-Policy'));
        $this->assertStringNotContainsString('google', $this->get('/learn/login')->assertDontSee('data-ga', false)->headers->get('Content-Security-Policy'));
    }

    public function test_the_privacy_policy_waits_until_it_is_switched_on(): void
    {
        $this->get('/privacy-policy')->assertNotFound();
        $this->get('/')->assertDontSee('/privacy-policy', false);
        Page::where('slug', 'privacy-policy')->update(['is_published' => true]);
        $this->app->forgetInstance(Site::class);
        $this->get('/')->assertSee('/privacy-policy', false);
        $this->get('/privacy-policy')->assertSee('Who else handles it');
        $this->get('/bn/privacy-policy')->assertSee('আর কারা এই তথ্য পায়');
        // So do the terms and the refund policy.
        $this->get('/')->assertDontSee('/terms', false)->assertDontSee('/refund-policy', false);
        $this->get('/terms')->assertNotFound();
        Page::whereIn('slug', ['terms', 'refund-policy'])->update(['is_published' => true]);
        $this->app->forgetInstance(Site::class);
        $this->get('/')->assertSeeInOrder(['Privacy', 'Terms and Conditions', 'Refund Policy']);
        $this->get('/terms')->assertSee('Fees and online payment');
        $this->get('/bn/refund-policy')->assertSee('কীভাবে আবেদন করবেন');
    }

    public function test_a_nearly_full_hosting_is_told(): void
    {
        $file = storage_path('app/quota.json');
        $say = fn ($used) => file_put_contents($file, json_encode(['result' => ['data' => ['megabytes_used' => $used, 'megabyte_limit' => '20480.00', 'inodes_used' => 1000, 'inode_limit' => '300000']]]));
        try {
            $say('2048.00');
            $this->signedIn()->get('/staff/health')->assertOk()->assertSee('১০%');
            $this->artisan('site:check-space')->expectsOutput('10%')->assertSuccessful();
            $this->assertFalse(Cache::has('alert-space'));
            $say('18432.00');
            $this->get('/staff')->assertOk()->assertSee('৯০%');
            config(['backup.alert' => 'office@example.com']);
            $this->artisan('site:check-space')->expectsOutput('90%')->assertSuccessful();
            $this->assertTrue(Cache::has('alert-space'));
        } finally {
            unlink($file);
        }
        $this->artisan('site:check-space')->expectsOutput('cPanel did not say.')->assertSuccessful();
    }

    public function test_the_app_tells_of_its_crashes(): void
    {
        $crash = ['version' => '0.4.0 (1571)', 'android' => '15', 'phone' => 'Maker Phone', 'trace' => "java.lang.IllegalStateException\n  at a.b.C.d(C.kt:1)\n  at bd.edu.ittc.my.ui.HomeKt.Home(Home.kt:12)"];
        $this->postJson('/count/crash', $crash)->assertNoContent();
        $this->postJson('/count/crash', ['phone' => 'Other <b>'] + $crash)->assertNoContent();
        $this->postJson('/count/crash', ['version' => '0.4.1 (1581)'] + $crash)->assertNoContent();
        $this->postJson('/count/crash', ['version' => '<script>'] + $crash)->assertUnprocessable();
        $this->assertSame([2, 1], AppCrash::orderBy('id')->pluck('times')->all());
        $this->signedIn()->get('/staff')->assertOk()->assertSee('ঘটনা দেখা বাকি: ২টি');
        $this->get('/staff/health')->assertOk()->assertSee('IllegalStateException, ui.HomeKt.Home(Home.kt:12)')->assertSee('Other <b>')->assertSee('২ বার');
        $this->delete('/staff/health/crash/'.AppCrash::first()->id)->assertSessionHas('ok');
        $this->assertSame(1, AppCrash::count());
    }

    public function test_the_ip_list_of_my_ittc_can_shut_staff_out(): void
    {
        Http::fake(['*/rest/v1/rpc/staff_session_check' => Http::response(['state' => 'ip_blocked'])]);
        $this->signedIn(['checked_at' => time() - 90])->get('/staff')->assertRedirect('/staff/login')->assertSessionHas('notice', fn ($text) => str_contains($text, 'সুপার অ্যাডমিন'));
        $this->assertFalse(session()->has('staff'));
    }

    public function test_browsers_are_told_to_stay_with_https(): void
    {
        $this->assertNull($this->get('/')->headers->get('Strict-Transport-Security'));
        $this->app['env'] = 'production';
        $this->assertSame('max-age=31536000', $this->get('https://localhost/')->headers->get('Strict-Transport-Security'));
    }

    public function test_the_calendar_shows_what_comes_and_goes(): void
    {
        $this->signedIn();
        Item::create(['type' => 'notice', 'title' => 'আগামীর নোটিশ', 'published_on' => '2027-02-10']);
        Item::create(['type' => 'news', 'title' => 'ফুরানো খবর', 'published_on' => '2026-01-01', 'ends_on' => '2027-02-28']);
        Item::create(['type' => 'notice', 'title' => 'অন্য মাসের', 'published_on' => '2027-05-10']);
        Album::create(['title' => 'অনুষ্ঠানের ছবি', 'held_on' => '2027-02-03', 'is_published' => false]);
        $this->get('/staff/calendar?month=2027-02')->assertOk()->assertSee('ফেব্রুয়ারি ২০২৭')->assertSee('আগামীর নোটিশ')->assertSee('খবর, শেষ দিন')->assertSee('অ্যালবাম, অনুষ্ঠানের দিন, সাইটে নেই')
            ->assertDontSee('অন্য মাসের')->assertSee('month=2027-01', false)->assertSee('month=2027-03', false);
        $this->get('/staff/calendar?month=nonsense')->assertOk();
        $this->get('/staff/content/notice/new?date=2027-02-14')->assertSee('value="2027-02-14"', false);
        $this->get('/staff/content/notice/new?date=x')->assertSee('value="'.today()->toDateString().'"', false);
    }

    public function test_broken_links_are_found(): void
    {
        $this->signedIn();
        $home = config('app.url');
        $add = fn ($title, $with) => Item::create(['type' => 'blog', 'title' => $title, 'published_on' => '2026-12-01'] + $with);
        $gone = $add('মরা লিংক', ['body' => '<a href="https://a.example/gone?x=1&amp;y=2">x</a> <a href="mailto:a@b.c">m</a> <a href="site:/history">h</a>']);
        $add('ভালো লিংক', ['link' => 'https://a.example/fine', 'body' => '<a href="https://shy.example/">x</a><a href="https://slow.example/">x</a>']);
        $add('ভিডিও', ['link' => 'https://www.youtube.com/watch?v=abcdefghijk']);
        $add('হারানো ফাইল', ['image' => 'images/aaaaaaaaaaaaaaaaaaaaaaaa.webp']);
        $up = true;
        Http::fake(function ($request) use (&$up, $home) {
            $url = $request->url();
            if (! $up || str_contains($url, 'slow.example')) {
                return Http::failedConnection($up ? 'timed out' : 'Could not resolve host');
            }

            return Http::response('', match (true) {
                str_contains($url, '/gone?x=1&y=2') => 404,
                str_contains($url, 'fine') => $request->method() === 'HEAD' ? 404 : 200,
                str_contains($url, 'shy') => 403,
                str_contains($url, 'oembed') => 401,
                str_starts_with($url, $home) => 200,
                default => 200,
            });
        });
        $this->get('/staff/health')->assertOk()->assertSee('লিংক এখনো দেখা হয়নি');
        $this->artisan('site:check-links')->assertSuccessful();
        $broken = fn () => collect(app(LinkCheck::class)->last()['broken'])->mapWithKeys(fn ($b) => [$b[2] => $b[1]])->sortKeys()->all();
        $expected = ['Text: ভিডিও' => 'The video is Private, or not allowed on other sites', 'Text: মরা লিংক' => 'The page is gone', 'Text: হারানো ফাইল' => 'The file is not on the server'];
        ksort($expected);
        $this->app->forgetScopedInstances();
        $this->assertSame($expected, $broken());
        $this->get('/staff')->assertSee('৩টা লিংক বা ফাইল খুলছে না');

        // The server itself cut off: what was known stays, nothing new is called broken.
        $up = false;
        $this->artisan('site:check-links');
        $this->app->forgetScopedInstances();
        $this->assertSame($expected, $broken());

        $up = true;
        $gone->update(['body' => null]);
        $this->app->forgetScopedInstances();
        $this->post('/staff/health')->assertSessionHas('ok');
        $this->app->forgetScopedInstances();
        $this->get('/staff/health')->assertSee('২টা লিংক বা ফাইল খুলছে না')->assertDontSee('মরা লিংক');
    }

    public function test_many_questions_are_added_at_once(): void
    {
        $this->get('/staff/content/faq/import')->assertRedirect('/staff/login');
        $this->signedIn()->get('/staff/content/faq')->assertSee('/staff/content/faq/import');
        $this->get('/staff/content/faq/import')->assertOk()->assertSee('[প্রশ্ন]');
        // As people write them: names of sections, numbers, and steps with numbers in an answer.
        $plain = "FAQ\n\nফি ও ক্লাস\n১. মোট খরচ কত?\n৩৬,০০০ টাকা। কল করুন: ০১৭০০ ০০ ০০ ০০।\n২. ভর্তি হব কীভাবে? আমি চাকরি করি।\nদুই ধাপে।\n1. ফরম নিন।\n2. জমা দিন।\nঅন্য কথা\n৩. কলেজ কোথায়?\nউত্তরায়।";
        $this->post('/staff/content/faq/import', ['text' => $plain])->assertOk()->assertSeeInOrder(['ফি ও ক্লাস', 'মোট খরচ কত?', 'ভর্তি হব কীভাবে? আমি চাকরি করি।', 'ফরম নিন।', 'অন্য কথা', 'কলেজ কোথায়?'])
            ->assertSee('<a href="tel:&#43;8801700000000">০১৭০০ ০০ ০০ ০০</a>', false);
        $this->assertSame(0, Item::count());
        $this->post('/staff/content/faq/import/add', ['text' => $plain, 'pick' => [0, 2], 'is_published' => 1])->assertRedirect('/staff/content/faq')->assertSessionHas('ok');
        $this->assertSame([['মোট খরচ কত?', 'ফি ও ক্লাস'], ['কলেজ কোথায়?', 'অন্য কথা']], Item::orderBy('id')->get()->map(fn ($i) => [$i->title, $i->category])->all());

        // As the prompt asks an AI for them: both languages. The one already here gets its English, and keeps its earlier text.
        $marked = "```\n**[বিভাগ]** ফি\n[Section] Fees\n\n[প্রশ্ন] মোট খরচ কত ?\n[উত্তর] সব মিলিয়ে:\n- ভর্তি **৬,০০০**\n- কোর্স ফি\n[Question] What does it cost?\n[Answer] In all: <script>x</script>https://example.com/fees.\n[প্রশ্ন] কিস্তি হয়?\n[উত্তর] জি।\n```";
        $this->post('/staff/content/faq/import', ['text' => $marked])->assertOk()->assertSee('এই প্রশ্ন আগে থেকেই আছে');
        $this->post('/staff/content/faq/import/add', ['text' => $marked, 'pick' => [0, 1]])->assertSessionHasNoErrors();
        $one = Item::where('title_en', 'What does it cost?')->sole();
        $this->assertSame(['ফি', 'Fees', '<p>সব মিলিয়ে:</p><ul><li>ভর্তি <strong>৬,০০০</strong></li><li>কোর্স ফি</li></ul>', true], [$one->category, $one->category_en, $one->body, $one->is_published]);
        $this->assertStringNotContainsString('<script', $one->body_en);
        $this->assertStringContainsString('<a href="https://example.com/fees">https://example.com/fees</a>.', $one->body_en);
        $this->assertStringContainsString('৩৬,০০০', Version::of("faq-$one->id")->first()->data['body']);
        $this->assertSame([3, false, 'Fees'], [Item::count(), ($new = Item::where('title', 'কিস্তি হয়?')->sole())->is_published, $new->category_en]);
        $this->get("/staff/content/faq/$one->id")->assertOk();

        $this->post('/staff/content/faq/import', ['text' => 'শুধু কথা'])->assertSessionHasErrors('text');
        $this->post('/staff/content/faq/import', ['file' => UploadedFile::fake()->createWithContent('a.txt', "\xff\xfe\x00")])->assertSessionHasErrors('text');
        $this->post('/staff/content/faq/import', ['text' => '1. '.str_repeat('k', 201)."?\nYes."])->assertSessionHasErrors('text');
        $this->post('/staff/content/faq/import', ['text' => "Money\n1. Can I pay later?\nYes."])->assertOk()->assertSee('Can I pay later?');
    }
}
