<?php

namespace Tests\Feature;

use App\Models\Learn\Login;
use App\Models\Learn\Notice;
use App\Models\Learn\Student;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/** The MY ITTC app shows the LMS with the trainee's own sign-in. */
class LearnAppTest extends LearnTestCase
{
    private const APP = ['User-Agent' => 'Mozilla/5.0 (Linux; Android 15) MyIttcApp/1.2.0'];

    private function token(int $end): string
    {
        return 'h.'.rtrim(strtr(base64_encode(json_encode(['exp' => $end])), '+/', '-_'), '=').'.s';
    }

    private function enter(?string $token = null, string $id = self::ID)
    {
        return $this->withToken($token ?? $this->token(time() + 3600))->postJson('/learn/app', ['student' => $id]);
    }

    public function test_the_app_opens_the_lms_with_its_own_sign_in(): void
    {
        Http::fake(['*/home*' => Http::response($this->home())]);
        $start = $this->enter()->assertOk()->assertJson(['open' => true])->json('start');
        $this->assertSame('ITTC-0001', Student::sole()->code);
        $this->assertSame(0, Login::count());
        $this->withHeaders(self::APP)->get("$start?to=bn/learn/materials?kind=pdf")->assertRedirect('/bn/learn/materials?kind=pdf');
        $pass = $this->get('/learn')->assertOk()->assertSee('class="app dock', false)->headers->get('X-Usage');
        $this->assertSame('s'.Student::sole()->id, decrypt($pass, false));
        $this->get('/learn/materials')->assertSee('myittc://files');
        $this->assertTrue(Login::sole()->is_app);

        // Once only.
        $this->flushSession();
        $this->get($start)->assertRedirect('/learn/login');
        // Never to another site.
        foreach (['//evil.test', 'https://evil.test', 'learn//evil.test', 'staff'] as $to) {
            $this->get($this->enter()->json('start').'?to='.urlencode($to))->assertRedirect('/learn');
        }
    }

    public function test_the_app_renews_its_sign_in(): void
    {
        Http::fake(['*/home*' => Http::sequence()->push($this->home())->push($this->home(4000, 30))]);
        $old = $this->token(time() + 600);
        $this->withHeaders(self::APP)->get($this->enter($old)->json('start'));
        $this->travel(30)->minutes();
        // The token has run out and the app has not come by: the page stays.
        $this->get('/learn')->assertOk();
        $this->enter($new = $this->token(now()->timestamp + 3600))->assertOk();
        $this->assertSame($new, Login::sole()->access_token);
        $this->get('/learn')->assertSee('myittc://fees');
        $this->travel(13)->hours();
        $this->get('/learn')->assertRedirect('/learn/login');
    }

    public function test_the_phone_is_told_what_is_new(): void
    {
        Http::fake(['*/home*' => Http::response($this->home())]);
        $this->enter()->assertJson(['news' => [], 'newest' => 0]);
        $me = Student::sole();
        foreach (['ক', 'খ'] as $name) {
            Notice::tell('student', [$me->id], 'marks', ['name' => [$name, null], 'go' => ['task', 7]]);
        }
        [$first, $second] = Notice::pluck('id')->all();
        $answer = $this->withToken($this->token(time() + 60))->postJson('/learn/app', ['student' => self::ID, 'after' => $first, 'bangla' => true]);
        $answer->assertJsonCount(1, 'news')->assertJson(['newest' => $second, 'news' => [['id' => $second, 'text' => 'নম্বর প্রকাশ হয়েছে: খ']]]);
        $this->assertStringEndsWith('/bn/learn/work/7', $answer->json('news.0.url'));
        $this->assertStringContainsString('/learn/app/', $answer->json('start'));
        $this->assertStringNotContainsString('/bn/', $answer->json('start'));
        // Read in the LMS: not told again.
        Notice::query()->update(['read_at' => now()]);
        $this->enter()->assertJson(['news' => [], 'newest' => $second]);

        $teacher = $this->teacher();
        $this->getJson('/learn/news')->assertUnauthorized();
        Notice::tell('teacher', [$teacher->id], 'question', ['name' => ['মনোবিজ্ঞান', 'Psychology'], 'go' => ['question', 3]]);
        $this->as($teacher)->getJson('/learn/news?after=0')->assertJsonCount(1, 'news')->assertJson(['news' => [['text' => 'A new question in Psychology']]]);
    }

    public function test_the_door_stays_shut(): void
    {
        Http::fake(['*/home*' => Http::sequence()->push(['error' => ['code' => 'unauthorized']], 401)->push($this->home())->push($this->home())->pushResponse(fn () => throw new ConnectionException('x'))]);
        $this->getJson('/learn/app')->assertExactJson(['open' => true]);
        $this->postJson('/learn/app', ['student' => self::ID])->assertUnprocessable();
        $this->enter(id: 'x')->assertUnprocessable();
        $this->enter()->assertUnauthorized();
        // Another trainee's id with this token.
        $this->enter(id: '22222222-2222-4222-8222-222222222222')->assertUnauthorized();
        $this->setting('state', 'test');
        $this->enter()->assertExactJson(['open' => false]);
        $this->setting('state', 'off');
        $this->getJson('/learn/app')->assertExactJson(['open' => false]);
        $this->enter()->assertExactJson(['open' => false]);
    }
}
