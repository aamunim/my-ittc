<?php

namespace Tests\Feature;

use App\Http\Middleware\PageLanguage;
use App\Models\Activity;
use App\Models\Album;
use App\Models\Item;
use App\Models\Message;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** The panel's work in the MY ITTC app. */
class OfficeTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config(['site.supabase_url' => 'https://base.test', 'site.supabase_key' => 'k']);
        $this->withUnencryptedCookie(PageLanguage::STAFF, 'en');
        $this->withHeaders(['User-Agent' => 'MyIttcApp/2.0', 'Accept' => 'application/json']);
    }

    private function staff(): static
    {
        return $this->withSession(['staff' => ['id' => '7f1f77bc-0000-4000-8000-000000000001', 'name' => 'Sample Staff', 'access_token' => 'a', 'refresh_token' => 'r', 'expires_at' => time() + 3600, 'checked_at' => time()]]);
    }

    public function test_staff_sign_in_as_in_the_panel(): void
    {
        Http::fake([
            '*/token*' => fn ($r) => $r['password'] === 'good' ? Http::response(['access_token' => 'a1', 'user' => ['id' => 'u1', 'email' => 'staff@example.com', 'factors' => [['id' => 'f1', 'factor_type' => 'totp', 'status' => 'verified']]]]) : Http::response([], 400),
            '*/challenge' => Http::response(['id' => 'c1']), '*/verify' => fn ($r) => $r['code'] === '123456' ? Http::response(['access_token' => 'a2', 'refresh_token' => 'r2', 'expires_in' => 3600]) : Http::response([], 422),
            '*/staff_session_check' => Http::sequence()->push(['state' => 'ok'])->push(['state' => 'locked']), '*/rest/v1/staff*' => Http::response([['full_name' => 'Sample Staff']]), '*' => Http::response([], 204),
        ]);
        $this->get('/staff/app')->assertUnauthorized();
        $this->get('/staff/app/door')->assertOk()->assertJson(['open' => true, 'page' => 'office.door']);
        $this->post('/staff/login', ['email' => 'staff@example.com', 'password' => 'bad'])->assertUnprocessable();
        $this->post('/staff/login', ['email' => 'staff@example.com', 'password' => 'good'])->assertOk()->assertJson(['to' => 'staff/login/code']);
        $this->get('/staff/app')->assertUnauthorized();
        $this->post('/staff/login/code', ['code' => '000000'])->assertUnprocessable();
        $this->post('/staff/login/code', ['code' => '123456'])->assertOk()->assertJson(['to' => 'staff']);
        $this->get('/staff/app')->assertOk()->assertJson(['name' => 'Sample Staff', 'page' => 'office.home']);
        // Long without work: out, as on the panel.
        $this->withSession(['staff' => ['checked_at' => time() - 90] + session('staff')])->get('/staff/app')->assertUnauthorized();
        $this->assertNull(session('staff'));
    }

    public function test_the_panels_own_scripts_are_answered_as_before(): void
    {
        $this->staff()->withHeaders(['User-Agent' => 'Mozilla/5.0'])->delete('/staff/content/notice/'.$this->notice()->id)->assertRedirect('/staff/content/notice');
    }

    private function notice(array $with = []): Item
    {
        return Item::create($with + ['type' => 'notice', 'title' => 'ছুটি', 'title_en' => 'Holiday', 'published_on' => today()]);
    }

    private function fields(string $path): array
    {
        return array_column($this->staff()->get($path)->assertOk()->assertJson(['page' => 'office.form'])->json('fields'), null, 'name');
    }

    public function test_a_notice_is_written_with_a_photo_and_changed(): void
    {
        $fields = $this->fields('/staff/app/notice/new');
        $this->assertSame(['title_en', 'title', 'body_en', 'body', 'category', 'published_on', 'image', 'file', 'in_news', 'is_urgent'], array_keys(array_filter($fields, fn ($f) => ! $f['more'])));
        $this->assertSame(['1', '1', today()->format('Y-m-d')], [$fields['in_news']['value'], $fields['is_published']['value'], $fields['published_on']['value']]);
        $topic = $fields['category']['options'][1][0];
        $this->post('/staff/app/notice/new', ['published_on' => ''])->assertUnprocessable();
        $sent = ['title_en' => 'Winter holiday', 'title' => '', 'body_en' => "The college is closed.\r\nSee https://nu.ac.bd/x.\n\nThank you <all>", 'category' => $topic, 'published_on' => today()->format('Y-m-d'), 'in_news' => '1', 'is_published' => '1',
            'image' => UploadedFile::fake()->image('a.jpg', 300, 400), 'files' => [UploadedFile::fake()->createWithContent('Form.pdf', '%PDF-1.4 a')]];
        $this->post('/staff/app/notice/new', $sent)->assertOk()->assertJson(['ok' => 'It is on the website now.', 'to' => 'staff/app/notice']);
        $one = Item::where('type', 'notice')->where('title_en', 'Winter holiday')->sole();
        $this->assertSame('<p>The college is closed.<br />See <a href="https://nu.ac.bd/x">https://nu.ac.bd/x</a>.</p><p>Thank you &lt;all&gt;</p>', $one->body_en);
        $this->assertTrue($one->in_news && $one->is_published && ! $one->is_urgent);
        $this->assertSame($topic, $one->categoryKey());

        $fields = $this->fields("/staff/app/notice/$one->id");
        $this->assertSame("The college is closed.\nSee https://nu.ac.bd/x.\n\nThank you <all>", $fields['body_en']['value']);
        $this->assertStringContainsString($one->image, $fields['image']['value']);
        $this->assertSame('Form.pdf', $fields['files']['had'][0][1]);
        $this->post("/staff/app/notice/$one->id", ['title_en' => 'Winter holiday', 'published_on' => today()->addDay()->format('Y-m-d'), 'body_en' => '', 'image_gone' => 'image', 'files_gone' => $fields['files']['had'][0][0], 'is_published' => '1'])->assertOk();
        $one->refresh();
        $this->assertSame([null, null, null, 'waiting'], [$one->image, $one->files, $one->body_en, $one->state()]);

        $this->get('/staff/app/notice')->assertJsonFragment(['title' => 'Winter holiday', 'tag' => 'Waits', 'to' => "staff/app/notice/$one->id"]);
        $this->delete("/staff/app/notice/$one->id")->assertOk()->assertJson(['to' => 'staff/app/notice']);
        $this->assertSoftDeleted($one);
        $this->get("/staff/app/notice/$one->id")->assertNotFound();
        $this->get('/staff/app/page/new')->assertNotFound();
    }

    public function test_a_text_with_more_than_words_is_not_lost(): void
    {
        $rich = '<h2>When</h2><ul><li>One</li></ul>';
        $one = $this->notice(['body_en' => $rich, 'body' => '<p>এক</p><p>দুই<br>তিন https://nu.ac.bd</p>']);
        $fields = $this->fields("/staff/app/notice/$one->id");
        $this->assertSame(['note', 'area', "এক\n\nদুই\nতিন https://nu.ac.bd"], [$fields['body_en']['kind'], $fields['body']['kind'], $fields['body']['value']]);
        // As the app sends it when no file goes along.
        $this->postJson("/staff/app/notice/$one->id", ['title_en' => 'Holiday', 'body_en' => 'gone?', 'body' => 'নতুন', 'published_on' => today()->format('Y-m-d')])->assertOk();
        $this->assertSame([$rich, '<p>নতুন</p>'], [$one->refresh()->body_en, $one->body]);
    }

    public function test_news_and_messages(): void
    {
        $this->staff()->post('/staff/app/news/new', ['title_en' => 'Admission is open', 'link' => 'javascript:x', 'published_on' => today()->format('Y-m-d'), 'is_published' => '1'])->assertUnprocessable();
        $this->post('/staff/app/news/new', ['title_en' => 'Admission is open', 'link' => '/admission', 'published_on' => today()->format('Y-m-d'), 'is_published' => '1'])->assertOk();
        $this->get('/staff/app/news')->assertJson(['rows' => [['title' => 'Admission is open', 'tag' => 'On']]]);

        $message = Message::create(['name' => 'Sample Person', 'contact' => '01700-000000', 'body' => 'When does it begin?']);
        $this->get('/staff/app')->assertJson(['todo' => [['title' => '1 message to answer', 'to' => 'staff/app/messages']]]);
        $this->get('/staff/app/messages')->assertJson(['rows' => [['title' => 'Sample Person', 'tag' => 'New', 'tel' => '8801700000000']]]);
        $this->get("/staff/app/messages/$message->id")->assertJson(['text' => 'When does it begin?', 'done' => false]);
        $this->post("/staff/app/messages/$message->id", ['answered' => true])->assertOk();
        $this->assertSame('Sample Staff', $message->refresh()->answered_by);
        $this->assertNotNull($message->seen_at);
        $this->get('/staff/app')->assertJson(['todo' => []]);
    }

    public function test_slides_are_added_and_put_in_order(): void
    {
        $first = $this->fields('/staff/app/slide/new');
        $this->assertSame(['number', '90', true], [$first['dark']['kind'], $first['dark']['value'], $first['dark']['more']]);
        $sent = array_map(fn ($f) => $f['value'] ?? '', $first);
        foreach (['One', 'Two', 'Three'] as $t) {
            $this->post('/staff/app/slide/new', ['heading_en' => $t, 'image' => UploadedFile::fake()->image('a.jpg', 960, 400)] + $sent)->assertOk()->assertJson(['to' => 'staff/app/slide']);
        }
        [$one, $two, $three] = Item::where('type', 'slide')->orderBy('id')->get()->all();
        $this->assertSame(['One', true, 'left'], [$one->title_en, $one->show_heading, $one->side]);
        $this->get('/staff/app/slide')->assertJson(['large' => true, 'order' => 'staff/app/slide/order', 'rows' => [['title' => 'Three', 'tag' => 'On']]]);
        $this->postJson('/staff/app/slide/order', ['ids' => [$two->id, $three->id, $one->id]])->assertOk();
        $this->assertSame(['Two', 'Three', 'One'], Item::where('type', 'slide')->inTurn()->pluck('title_en')->all());
        $this->postJson('/staff/app/slide/order', ['ids' => ['x']])->assertUnprocessable();
    }

    public function test_reviews(): void
    {
        $fields = $this->fields('/staff/app/review/new');
        $this->assertSame(['stars', '5'], [$fields['rating']['kind'], $fields['rating']['value']]);
        $this->post('/staff/app/review/new', ['name_en' => 'Sample One', 'session' => '2026', 'rating' => '4', 'note_en' => 'Good teachers.', 'is_pinned' => '1', 'is_published' => '1', 'photo' => UploadedFile::fake()->image('p.jpg', 200, 200)])->assertOk();
        $this->get('/staff/app/review')->assertJson(['rows' => [['title' => 'Sample One', 'sub' => '2026, ★★★★', 'tag' => 'At the top']]]);
    }

    public function test_an_album_gets_its_photos_one_by_one(): void
    {
        $to = $this->staff()->post('/staff/app/album/new', ['title_en' => 'Sports day', 'held_on' => '2026-12-16', 'is_published' => '1'])->assertOk()->json('to');
        $album = Album::sole();
        $this->assertSame("staff/app/album/$album->id", $to);
        $this->get("/$to")->assertJson(['page' => 'office.album', 'sub' => '0 photos', 'rows' => []]);
        foreach ([1, 2] as $_) {
            $this->post("/$to/photos", ['photo' => UploadedFile::fake()->image('a.jpg', 40, 30)])->assertOk();
        }
        $this->post("/$to/photos", ['photo' => UploadedFile::fake()->create('a.exe', 5)])->assertUnprocessable();
        $rows = $this->get("/$to")->assertJson(['sub' => '2 photos'])->json('rows');
        $this->delete('/'.$rows[0]['drop'])->assertOk()->assertJson(['to' => $to]);
        $this->assertSame(1, $album->photos()->count());
        $this->assertSame(1, Activity::where('action', 'added a photo')->count());
        $this->assertSame('Sports day', $this->fields("/$to/edit")['title_en']['value']);
        $this->post("/$to", ['title_en' => 'Sports', 'is_published' => ''])->assertOk()->assertJson(['to' => $to]);
        $this->get('/staff/app/album')->assertJson(['rows' => [['title' => 'Sports', 'sub' => '1 photo, 16 December 2026', 'tag' => 'Off']]]);
        $this->delete("/$to")->assertOk()->assertJson(['to' => 'staff/app/album']);
        $this->get("/$to")->assertNotFound();
    }
}
