<?php

namespace Tests\Feature;

use App\Models\Activity;
use App\Models\Learn\Teacher;
use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\Http;

/** Staff who teach too go from one part to the other with one sign-in. */
class LearnRolesTest extends LearnTestCase
{
    private const EMAIL = 'head@example.com';

    private function inStaff(?string $email = self::EMAIL): static
    {
        return $this->withSession(['staff' => ['id' => self::ID, 'name' => 'Sample Head', 'email' => $email, 'access_token' => 'staff-token', 'refresh_token' => 'r', 'expires_at' => time() + 3600, 'checked_at' => time()]]);
    }

    private function accounts(array $user = [], array $more = []): void
    {
        $user += ['id' => self::ID, 'email' => self::EMAIL, 'app_metadata' => [], 'factors' => [['id' => 'f1', 'factor_type' => 'totp', 'status' => 'verified']]];
        Http::fake($more + [
            '*grant_type=password' => fn ($r) => $r['password'] === 'good' ? Http::response(['access_token' => 'one', 'refresh_token' => 'r1', 'expires_in' => 3600, 'user' => $user]) : Http::response([], 400),
            '*grant_type=refresh_token' => fn ($r) => $r['refresh_token'] === 'r1' ? Http::response(['access_token' => 'two', 'refresh_token' => 'r2', 'expires_in' => 3600]) : Http::response([], 400),
            '*/challenge' => Http::response(['id' => 'c1']), '*/verify' => fn ($r) => $r['code'] === '123456' ? Http::response(['access_token' => 'a2', 'refresh_token' => 'r3', 'expires_in' => 3600]) : Http::response([], 422),
            '*/staff_session_check' => Http::response(['state' => 'ok']), '*/rest/v1/staff*' => Http::response([['full_name' => 'Sample Head']]), '*/lms_trainees' => Http::response(['students' => [], 'batches' => []]), '*/logout*' => Http::response([], 204),
        ]);
    }

    public function test_the_office_joins_a_teacher_to_a_staff_sign_in(): void
    {
        $one = $this->teacher();
        $form = ['name' => $one->name, 'phone' => $one->phone, 'is_active' => 1, 'joins' => 1];
        $this->staff()->put("/staff/lms/teachers/$one->id", $form + ['staff_email' => ' Head@Example.com ', 'with_attendance' => 1])->assertSessionHasNoErrors();
        $this->assertSame(self::EMAIL, $one->refresh()->staff_email);
        $this->assertTrue($one->with_attendance);
        $this->assertSame(1, Activity::where('action', 'joined a staff sign-in to')->count());

        // One teacher for one email; and a form without these fields leaves them.
        $other = $this->teacher(['phone' => '01700000001']);
        $this->put("/staff/lms/teachers/$other->id", ['name' => 'x', 'phone' => $other->phone, 'joins' => 1, 'staff_email' => self::EMAIL])->assertSessionHasErrors('staff_email');
        $this->put("/staff/lms/teachers/$one->id", array_diff_key($form, ['joins' => 1]))->assertSessionHasNoErrors();
        $this->assertSame(self::EMAIL, $one->refresh()->staff_email);

        $this->put("/staff/lms/teachers/$one->id", $form + ['staff_email' => ''])->assertSessionHasNoErrors();
        $this->assertNull($one->refresh()->staff_email);
        $this->assertFalse($one->with_attendance);
        $this->assertSame(1, Activity::where('action', 'parted the staff sign-in from')->count());
    }

    public function test_from_staff_only_to_the_teachers_part_and_back(): void
    {
        $this->inStaff()->get('/staff')->assertOk()->assertDontSee('class="roles"', false);
        $this->post('/staff/teacher')->assertNotFound();
        $one = $this->teacher(['staff_email' => self::EMAIL, 'must_change' => true]);
        $this->get('/staff')->assertSee('class="roles"', false);
        $this->get('/staff/lms')->assertSee('class="roles"', false);
        $this->post('/staff/teacher')->assertRedirect('/learn');
        $this->get('/learn')->assertOk()->assertSee('class="roles"', false)->assertSee('Sample Teacher');
        $this->get('/teachers')->assertOk()->assertSee('class="roles"', false);
        $this->get('/staff')->assertOk();

        // Another password of the teacher's changes nothing; not being joined any more does.
        $one->update(['password' => 'another-one']);
        $this->get('/learn')->assertOk();
        $one->update(['staff_email' => null]);
        $this->get('/learn')->assertRedirect('/learn/login');
    }

    public function test_signing_out_ends_both_and_a_long_rest_only_staff_only(): void
    {
        $this->accounts();
        $this->teacher(['staff_email' => self::EMAIL]);
        $this->inStaff()->post('/staff/teacher');
        $this->withSession(['staff' => ['checked_at' => time() - 7300] + session('staff')])->get('/staff')->assertRedirect('/staff/login');
        $this->assertNull(session('staff'));
        $this->get('/learn')->assertOk()->assertDontSee('class="roles"', false);

        $this->inStaff()->post('/learn/logout')->assertRedirect('/learn/login');
        $this->assertNull(session('staff'));
        $this->assertNull(session('learn'));
        Http::assertSent(fn ($r) => str_contains($r->url(), 'logout') && $r->hasHeader('Authorization', 'Bearer staff-token'));
    }

    public function test_signing_out_of_somebody_elses_part_leaves_staff_only(): void
    {
        $this->accounts();
        $one = $this->teacher();
        $this->inStaff()->withSession(['learn' => $one->login()])->post('/learn/logout')->assertRedirect('/learn/login');
        $this->assertNull(session('learn'));
        $this->assertSame(self::EMAIL, session('staff.email'));
        Http::assertNotSent(fn ($r) => str_contains($r->url(), 'logout'));
    }

    public function test_the_sign_in_pages_take_an_email(): void
    {
        foreach (['/learn/login', '/teachers/login'] as $page) {
            $this->get($page)->assertOk()->assertSee('maxlength="200" autofocus', false)->assertSee('staff email');
        }
        $this->accounts();
        $this->teacher(['staff_email' => self::EMAIL]);
        $this->post('/teachers/login', ['who' => self::EMAIL, 'password' => 'good'])->assertRedirect('/teachers');
    }

    public function test_the_staff_password_opens_the_teachers_part_without_a_code(): void
    {
        $this->accounts();
        $this->post('/learn/login', ['who' => self::EMAIL, 'password' => 'good'])->assertSessionHasErrors('who');
        $this->assertNull(session('learn'));
        $one = $this->teacher(['staff_email' => self::EMAIL]);
        $this->post('/learn/login', ['who' => self::EMAIL, 'password' => 'bad'])->assertSessionHasErrors('who');
        $this->post('/learn/login', ['who' => 'HEAD@example.com', 'password' => 'good'])->assertRedirect('/learn');
        $this->get('/learn')->assertOk();
        // It opens nothing of Staff only.
        $this->get('/staff')->assertRedirect('/staff/login');
        $one->update(['is_active' => false]);
        $this->get('/learn')->assertRedirect('/learn/login');
        $this->post('/learn/login', ['who' => self::EMAIL, 'password' => 'good'])->assertSessionHasErrors('who');
    }

    public function test_the_first_password_of_staff_opens_nothing(): void
    {
        $this->accounts(['app_metadata' => ['must_change_password' => true]]);
        $this->teacher(['staff_email' => self::EMAIL]);
        $this->post('/learn/login', ['who' => self::EMAIL, 'password' => 'good'])->assertSessionHasErrors('who');
    }

    public function test_in_the_app_the_code_may_come_hours_later(): void
    {
        $this->accounts();
        $this->withHeaders(['User-Agent' => 'MyIttcApp/7.0', 'Accept' => 'application/json']);
        $this->post('/staff/login', ['email' => self::EMAIL, 'password' => 'good'])->assertJson(['to' => 'staff/login/code']);
        $this->travel(3)->hours();
        // time() does not travel.
        $this->withSession(['login' => ['expires_at' => time() - 1] + session('login')])->post('/staff/login/code', ['code' => '000000'])->assertUnprocessable();
        $this->assertSame('two', session('login.token'));
        $this->post('/staff/login/code', ['code' => '123456'])->assertJson(['to' => 'staff']);
        $this->assertSame(self::EMAIL, session('staff.email'));
        Http::assertSent(fn ($r) => str_ends_with($r->url(), '/verify') && $r->hasHeader('Authorization', 'Bearer two'));
    }

    public function test_the_code_has_ten_minutes_in_a_browser(): void
    {
        $this->accounts();
        $this->post('/staff/login', ['email' => self::EMAIL, 'password' => 'good']);
        $this->assertLessThanOrEqual(time() + 600, session('login.until'));
    }

    private function me(array $who, int $status = 200): void
    {
        Http::swap(new Factory);
        Http::fake(['*/attendance/me' => Http::response(['data' => $who + ['must_change' => false]], $status)]);
    }

    public function test_staff_attendance_opens_the_teachers_part(): void
    {
        $this->withHeaders(['User-Agent' => 'MyIttcApp/7.0']);
        $ask = fn () => $this->withToken('t')->postJson('/learn/app/teacher');
        $one = $this->teacher();
        $this->me(['kind' => 'staff', 'email' => $one->phone]);
        $ask()->assertExactJson(['open' => false]);
        $one->update(['with_attendance' => true]);
        $start = $ask()->assertJson(['open' => true])->json('start');
        $this->get($start)->assertRedirect('/learn');
        $this->get('/learn')->assertOk();
        // The address is good once, and another number parts them.
        $one->update(['phone' => '01700000009']);
        $this->get('/learn')->assertRedirect('/learn/login');
        $this->get($start)->assertRedirect('/learn/login');

        // The principal by their email; somebody of the staff by the email the principal gave.
        $one->update(['staff_email' => self::EMAIL]);
        $this->me(['kind' => 'principal', 'email' => self::EMAIL]);
        $ask()->assertJson(['open' => true]);
        $this->me(['kind' => 'staff', 'email' => '01700000007', 'web' => self::EMAIL]);
        $ask()->assertJson(['open' => true]);
        $this->me(['kind' => 'staff', 'email' => '01700000007']);
        $ask()->assertExactJson(['open' => false]);
        $this->me(['kind' => 'principal', 'email' => self::EMAIL, 'must_change' => true]);
        $ask()->assertExactJson(['open' => false]);
        $this->me([], 401);
        $ask()->assertUnauthorized();
        $this->me(['kind' => 'principal', 'email' => self::EMAIL]);
        $this->setting('state', 'off');
        $ask()->assertExactJson(['open' => false]);
    }

    public function test_the_app_goes_from_the_website_to_the_teachers_part(): void
    {
        $this->teacher(['staff_email' => self::EMAIL]);
        $this->withHeaders(['User-Agent' => 'MyIttcApp/7.0', 'Accept' => 'application/json']);
        $this->inStaff(null)->get('/staff/app/teacher')->assertJson(['open' => false]);
        $start = $this->inStaff()->get('/staff/app/teacher')->assertJson(['open' => true, 'page' => 'office.teacher'])->json('start');
        $this->flushSession();
        $this->get($start);
        $this->assertSame('teacher', session('learn.role'));
    }
}
