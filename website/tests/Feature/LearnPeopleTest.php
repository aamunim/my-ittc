<?php

namespace Tests\Feature;

use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Login;
use App\Models\Learn\Progress;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Teacher;
use App\Support\Learn;
use App\Support\Roster;
use Illuminate\Http\Client\Request as Sent;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;

class LearnPeopleTest extends LearnTestCase
{
    private function api(array $answers): void
    {
        Http::fake(collect($answers)->mapWithKeys(fn ($a, $path) => ["https://accounts.test/functions/v1/app-api/v1$path" => $a])->all());
    }

    public function test_it_is_closed_until_staff_open_it(): void
    {
        $this->setting('state', null);
        $this->get('/learn/login')->assertOk()->assertSee('not open yet')->assertDontSee('name="password"', false);
        $this->post('/learn/login', ['who' => 'X', 'password' => 'y'])->assertNotFound();
        $this->as($this->trainee())->get('/learn')->assertRedirect('/learn/login')->assertSessionMissing('learn');
        // A teacher still has the repository.
        $this->as($this->teacher())->get('/learn')->assertRedirect('/teachers');
    }

    public function test_a_trainee_signs_in_with_the_apps_password(): void
    {
        $this->api([
            '/config' => Http::response(['login' => ['password' => true, 'otp' => false]]),
            '/auth/password/login' => Http::response(['session' => $this->tokens(), 'must_change_password' => false, 'students' => $this->home()['students']]),
            '/home*' => Http::response($this->home(3000, 20)),
        ]);
        $this->get('/learn/login')->assertOk()->assertHeader('X-Robots-Tag')->assertDontSee('by SMS');
        $this->get('/learn')->assertRedirect('/learn/login');
        $this->post('/learn/login', ['who' => ' ittc-০০০১ ', 'password' => 'secret-pass'])->assertRedirect('/learn');
        Http::assertSent(fn (Sent $r) => str_ends_with($r->url(), '/login') && $r['roll'] === 'ITTC-0001' && $r->header('X-Forwarded-For') === ['127.0.0.1']);

        $student = Student::sole();
        $this->assertSame(['ITTC-0001', 3000, 20, 'B.Ed, 2026'], [$student->code, $student->overdue, $student->lateDays(), $student->batch->label()]);
        // Kept encrypted. Two letters may stand in any cipher text by chance, so it is opened instead.
        $this->assertSame('a2', decrypt(Login::sole()->getRawOriginal('access_token'), false));
        $this->get('/learn')->assertOk()->assertSee('Test')->assertSee('3,000')->assertHeader('Cache-Control', 'no-store, private');
        $this->get('/bn/learn')->assertOk()->assertSee('৩,০০০')->assertSee('এখনই দিন');
    }

    public function test_the_offices_password_is_changed_first(): void
    {
        $this->api([
            '/auth/password/login' => Http::response(['session' => $this->tokens('first'), 'must_change_password' => true, 'students' => []]),
            '/auth/password/change' => Http::sequence()->push(['error' => ['code' => 'wrong_password', 'message' => 'x']], 400)
                ->push(['session' => $this->tokens(), 'students' => $this->home()['students']]),
            '/home*' => Http::response($this->home()),
        ]);
        $this->post('/learn/login', ['who' => 'ITTC-0001', 'password' => 'from-office'])->assertRedirect('/learn/login/password');
        $this->get('/learn')->assertRedirect('/learn/login');
        $new = ['new' => 'my-own-pass', 'new_confirmation' => 'my-own-pass'];
        $this->post('/learn/login/password', ['current' => 'nope'] + $new)->assertSessionHasErrors('current');
        $this->post('/learn/login/password', ['current' => 'from-office'] + $new)->assertRedirect('/learn')->assertSessionMissing('learn_new');
        Http::assertSent(fn (Sent $r) => str_ends_with($r->url(), '/change') && $r->hasHeader('Authorization', 'Bearer first'));
        $this->get('/learn')->assertOk();
    }

    public function test_wrong_tries_run_out(): void
    {
        $this->api(['/auth/password/login' => Http::response(['error' => ['code' => 'invalid_login', 'message' => 'x']], 401)]);
        foreach (range(1, 5) as $_) {
            $this->post('/learn/login', ['who' => 'ITTC-0001', 'password' => 'bad'])->assertSessionHasErrors(['who' => 'The number or the password is wrong.']);
        }
        $this->post('/learn/login', ['who' => 'ITTC-0001', 'password' => 'bad'])->assertSessionHasErrors('who');
        Http::assertSentCount(5);
    }

    public function test_a_code_by_sms(): void
    {
        $this->api([
            '/config' => Http::response(['login' => ['password' => true, 'otp' => true]]),
            '/auth/otp/request' => Http::response(['ok' => true]),
            '/auth/otp/verify' => Http::sequence()->push(['error' => ['code' => 'invalid_code', 'message' => 'x']], 400)->push(['session' => $this->tokens(), 'students' => $this->home()['students']]),
            '/home*' => Http::response($this->home()),
        ]);
        $this->get('/learn/login')->assertSee('by SMS');
        $this->post('/learn/login/send', ['phone' => '12345'])->assertSessionHasErrors('phone');
        $this->post('/learn/login/send', ['phone' => '+880 1700-000000'])->assertRedirect('/learn/login/code');
        $this->get('/learn/login/code')->assertOk()->assertSee('01700000000');
        $this->post('/learn/login/code', ['code' => '111111'])->assertSessionHasErrors('code');
        $this->post('/learn/login/code', ['code' => '১২৩৪৫৬'])->assertRedirect('/learn');
        Http::assertSent(fn (Sent $r) => str_ends_with($r->url(), '/verify') && $r['code'] === '123456' && $r['phone'] === '01700000000');
    }

    public function test_only_the_listed_rolls_come_in_while_it_is_tried(): void
    {
        $this->setting('state', 'test');
        $this->api([
            '/auth/password/login' => Http::response(['session' => $this->tokens(), 'must_change_password' => false, 'students' => $this->home()['students']]),
            '/auth/logout' => Http::response(['ok' => true]), '/home*' => Http::response($this->home()),
        ]);
        $in = ['who' => 'ITTC-0001', 'password' => 'secret-pass'];
        $this->post('/learn/login', $in)->assertSessionHasErrors('who')->assertSessionMissing('learn');
        $this->setting('testers', "ITTC-0009\nittc-0001");
        $this->post('/learn/login', $in)->assertRedirect('/learn');
        $this->as($this->teacher())->get('/learn')->assertOk();
    }

    public function test_what_an_overdue_fee_closes(): void
    {
        $me = $this->trainee(['overdue' => 3000, 'overdue_since' => today()->subDays(20)]);
        foreach (['none' => [false, false], 'remind' => [false, false], 'limit' => [false, true], 'lock' => [true, true]] as $act => [$lesson, $quiz]) {
            $this->fee($act);
            $this->assertSame([$act, $lesson, $quiz], [$me->feeAct(), $me->shut('lesson'), $me->shut('quiz')]);
        }
        $this->as($me)->get('/learn')->assertOk()->assertSee('Closed until the fee is paid');
        $this->assertSame('none', (clone $me)->fill(['is_exempt' => true])->feeAct());
        $this->fee('lock', days: 21);
        $this->assertSame('none', $me->feeAct());
        $this->fee('lock', min: 3001);
        $this->assertSame('none', $me->feeAct());
    }

    public function test_a_payment_opens_it_by_itself(): void
    {
        $this->fee('lock');
        $me = $this->trainee(['overdue' => 3000, 'overdue_since' => today()->subDays(20)]);
        $this->api(['/auth/refresh' => Http::response(['session' => $this->tokens('fresh')]), '/home*' => Http::response($this->home())]);
        $this->as($me)->get('/learn')->assertSee('Closed until');
        Http::assertNothingSent();
        $this->travel(61)->minutes();
        $this->get('/learn')->assertOk()->assertDontSee('Closed until');
        Http::assertSent(fn (Sent $r) => str_contains($r->url(), '/home?student='.self::ID) && $r->hasHeader('Authorization', 'Bearer fresh'));
        $this->assertSame('r2', Login::sole()->refresh_token);
    }

    public function test_an_ended_account_goes_out_and_a_silent_my_ittc_does_not(): void
    {
        $me = $this->trainee();
        $this->api(['/home*' => Http::sequence()->push('', 503)->push(['error' => ['code' => 'unauthorized', 'message' => 'x']], 401)]);
        $this->as($me, ['checked_at' => now()->subHour()])->get('/learn')->assertOk();
        $this->get('/learn')->assertRedirect('/learn/login')->assertSessionMissing('learn');
        $this->assertSame(0, Login::count());
        $this->as($me)->assertSame(1, Login::count());
        $me->update(['is_active' => false]);
        $this->get('/learn')->assertRedirect('/learn/login');
    }

    public function test_paying_opens_the_gateways_page(): void
    {
        $me = $this->trainee(['overdue' => 3000, 'overdue_since' => today()->subDays(20)]);
        $this->api([
            '/students/*/fees' => Http::sequence()->push($this->home(2500, 20)['fees'])->push(['online' => ['partial_allowed' => false]] + $this->home(2500, 20)['fees']),
            '/students/*/pay' => Http::sequence()->push(['checkout_url' => 'https://pay.test/x', 'tran_id' => 't'])->push(['error' => ['code' => 'online_disabled', 'message' => 'x']], 409),
        ]);
        $this->as($me)->post('/learn/pay')->assertOk()->assertSee('https://pay.test/x', false)->assertSee('2,500');
        Http::assertSent(fn (Sent $r) => str_ends_with($r->url(), '/pay') && $r['amount'] === 2500);
        // Also without "another amount": only what is overdue, never everything.
        $this->post('/learn/pay')->assertRedirect()->assertSessionHas('notice', 'Paying online is off now. Please pay at the office.');
        Http::assertNotSent(fn (Sent $r) => str_ends_with($r->url(), '/pay') && $r['amount'] !== 2500);
        $this->as($this->teacher())->post('/learn/pay')->assertNotFound();
    }

    public function test_paying_what_has_paisa_asks_for_no_more_than_is_due(): void
    {
        $me = $this->trainee(['overdue' => 1001, 'overdue_since' => today()->subDays(20)]);
        $this->api([
            '/students/*/fees' => Http::response(['totals' => ['balance' => 1000.5, 'payable' => 1000.5], 'installments' => [['id' => 'i', 'due_on' => today()->subDays(20)->toDateString(), 'balance' => 1000.5, 'status' => 'overdue']]]),
            '/students/*/pay' => Http::response(['checkout_url' => 'https://pay.test/x']),
        ]);
        $this->as($me)->post('/learn/pay')->assertOk()->assertSee('1,000.50');
        Http::assertSent(fn (Sent $r) => str_ends_with($r->url(), '/pay') && $r['amount'] === 1000.5);
    }

    public function test_who_left_does_not_come_in_and_who_completed_does(): void
    {
        $home = fn ($status) => $this->home(of: ['status' => $status]);
        $this->api([
            '/auth/password/login' => Http::response(['session' => $this->tokens(), 'must_change_password' => false, 'students' => $home('active')['students']]),
            '/home*' => Http::sequence()->push($home('dropped'))->push($home('completed'))->push($home('dropped')),
            '/auth/logout' => Http::response(['ok' => true]),
            '/auth/refresh' => Http::response(['session' => $this->tokens('a3')]),
        ]);
        $in = ['who' => 'ITTC-0001', 'password' => 'secret-pass'];
        $this->post('/learn/login', $in)->assertSessionHasErrors(['who' => 'You are no longer a trainee here, so the LMS is closed to you.']);
        $this->post('/learn/login', $in)->assertRedirect('/learn');
        $this->assertSame([true, true], [Student::sole()->is_active, Student::sole()->is_finished]);
        $this->get('/learn')->assertOk();
        // Dropped later: out at the next look.
        Login::sole()->update(['checked_at' => now()->subHour()]);
        $this->get('/learn')->assertRedirect('/learn/login');
        $this->assertFalse(Student::sole()->is_active);
    }

    public function test_a_teacher_signs_in_with_a_password_of_their_own(): void
    {
        $this->staff()->post('/staff/lms/teachers', ['name' => 'নমুনা শিক্ষক', 'phone' => '1234'])->assertSessionHasErrors('phone');
        $this->staff()->post('/staff/lms/teachers', ['name' => 'নমুনা শিক্ষক', 'name_en' => 'Sample Teacher', 'phone' => '০১৭০০০০০০০০'])->assertSessionHas('login');
        [, $phone, $first] = session('login');
        $this->assertSame('01700000000', $phone);
        $this->staff()->get('/staff/lms/teachers')->assertOk()->assertSee('নমুনা শিক্ষক');
        $this->staff()->post('/staff/lms/teachers', ['name' => 'আরেকজন', 'phone' => $phone])->assertSessionHasErrors('phone');

        $this->post('/learn/login', ['who' => $phone, 'password' => 'wrong'])->assertSessionHasErrors('who');
        Http::assertNothingSent();
        $this->post('/learn/login', ['who' => '+8801700000000', 'password' => $first])->assertRedirect('/learn/login/password');
        $this->post('/learn/login/password', ['current' => $first, 'new' => '01700000000', 'new_confirmation' => '01700000000'])->assertSessionHasErrors('new');
        $this->post('/learn/login/password', ['current' => $first, 'new' => 'my-own-pass', 'new_confirmation' => 'my-own-pass'])->assertRedirect('/learn');
        $this->get('/learn')->assertOk()->assertSee('Sample Teacher');

        // A new first password ends the logins made with the old one.
        $teacher = Teacher::sole();
        $this->staff()->post("/staff/lms/teachers/$teacher->id/password")->assertSessionHas('login', fn ($login) => Hash::check($login[2], $teacher->refresh()->password));
        $this->get('/learn')->assertRedirect('/learn/login');
        $this->assertTrue($teacher->refresh()->must_change);
        $this->staff()->put("/staff/lms/teachers/$teacher->id", ['name' => 'নমুনা', 'phone' => $phone])->assertSessionHasNoErrors();
        $this->post('/learn/login', ['who' => $phone, 'password' => 'my-own-pass'])->assertSessionHasErrors('who');
    }

    public function test_signing_out(): void
    {
        $this->api(['/auth/logout' => Http::response(['ok' => true])]);
        $this->as($this->trainee())->post('/learn/logout')->assertRedirect('/learn/login')->assertSessionMissing('learn');
        $this->assertSame(0, Login::count());
        $this->get('/learn')->assertRedirect('/learn/login');
    }

    public function test_staff_fetch_everyone_from_my_ittc(): void
    {
        $gone = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'OLD']);
        $exempt = $this->trainee(['is_exempt' => true]);
        $one = fn ($id, $code, $status = 'active') => ['id' => $id, 'student_code' => $code, 'full_name' => "Trainee $code", 'status' => $status, 'course' => 'B.Ed', 'batch' => '2026', 'balance' => 0, 'late' => []];
        Http::fake([
            'accounts.test/rest/v1/rpc/lms_trainees' => Http::response(['batches' => [], 'students' => [
                ['balance' => 3500, 'late' => [['due_on' => today()->subDays(30)->toDateString(), 'balance' => 4000, 'status' => 'overdue']]] + $one(self::ID, 'ITTC-0001'), $one('33333333-3333-4333-8333-333333333333', 'ITTC-0002', 'archived'),
            ]]),
        ]);
        $this->staff()->post('/staff/lms/trainees/fetch')->assertSessionHas('ok');
        Http::assertSent(fn (Sent $r) => $r->hasHeader('Authorization', 'Bearer staff-token'));
        $this->assertFalse($gone->refresh()->is_active);
        $exempt->refresh();
        $this->assertSame([3500, 30, true], [$exempt->overdue, $exempt->lateDays(), $exempt->is_exempt]);
        $this->assertSame(1, Batch::count());
        $this->staff()->get('/staff/lms/trainees?q=০০০১')->assertOk()->assertSee('Trainee ITTC-0001')->assertSee('৩,৫০০')->assertDontSee('Trainee ITTC-0002');
        $this->staff()->put("/staff/lms/trainees/$exempt->id", ['exempt' => 0])->assertSessionHas('ok');
        $this->assertFalse($exempt->refresh()->is_exempt);
    }

    public function test_everyone_is_fetched_by_itself_while_staff_work(): void
    {
        Http::fake([
            'accounts.test/rest/v1/rpc/lms_trainees' => Http::response(['batches' => [], 'students' => [['id' => self::ID, 'student_code' => 'ITTC-0001', 'full_name' => 'New One', 'status' => 'active', 'course' => 'B.Ed', 'batch' => '2026', 'balance' => 0, 'late' => []]]]),
        ]);
        // Not before the first time by hand, and not while it is fresh.
        $this->staff()->get('/staff/lms/trainees')->assertOk();
        $this->setting('fetched_at', now()->subHours(3)->toDateTimeString());
        $this->staff()->get('/staff/lms/trainees')->assertOk();
        Http::assertNothingSent();
        $this->setting('fetched_at', now()->subHours(13)->toDateTimeString());
        $this->staff()->get('/staff/lms/trainees')->assertOk();
        $this->assertSame('New One', Student::sole()->name);
        $this->assertTrue(now()->subMinute()->lt(Learn::raw('fetched_at')));
    }

    public function test_the_trainees_with_how_they_are_doing(): void
    {
        $beside = ['X-Requested-With' => 'XMLHttpRequest'];
        $me = $this->trainee(['overdue' => 3000, 'overdue_since' => today()->subDays(20), 'seen_at' => now()]);
        $mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002', 'name' => 'Second Trainee', 'batch_id' => $me->batch_id, 'seen_at' => now()->subDays(20)]);
        $subject = Subject::create(['name' => 'এক', 'name_en' => 'One']);
        $lessons = $subject->chapters()->create(['title' => 'ক'])->lessons()->createMany(array_fill(0, 4, ['title' => 'পাঠ', 'kind' => 'text', 'body' => 'x']));
        Progress::create(['lesson_id' => $lessons[0]->id, 'student_id' => $me->id, 'done_at' => now()]);
        $task = Task::create(['subject_id' => $subject->id, 'title' => 'খাতা', 'title_en' => 'A paper', 'due_on' => today()->subDay(), 'rubric' => [['x', 20]]]);
        $task->papers()->create(['student_id' => $me->id, 'state' => 'done', 'score' => 15, 'sent_at' => now(), 'first_at' => now()]);
        RollCall::create(['subject_id' => $subject->id, 'day' => today(), 'starts_at' => '09:30', 'who' => 'x'])->students()->attach([$me->id => ['state' => 'p'], $mate->id => ['state' => 'a']]);

        $all = Roster::trainees();
        $this->assertSame([25, 100, 0, 0], [$all[0]->share, $all[0]->attends, $all[1]->share, $all[1]->attends]);
        $codes = fn ($by, $down = false) => Roster::sort($all, $by, $down)->pluck('code')->all();
        $this->assertSame([['ITTC-0002', 'ITTC-0001'], ['ITTC-0001', 'ITTC-0002']], [$codes('share'), $codes('share', true)]);

        $url = '/staff/lms/trainees';
        $this->staff()->get("$url?show=today")->assertOk()->assertSee('Test Trainee')->assertDontSee('Second Trainee');
        $this->staff()->get("$url?show=fee&sort=overdue&down=1")->assertOk()->assertSee('Test Trainee')->assertDontSee('Second Trainee');
        $this->staff()->get("$url?show[]=x&sort[]=y")->assertOk();
        $this->staff()->get("$url?excel=1")->assertOk()->assertDownload();
        $this->staff()->get("$url/$me->id", $beside)->assertOk()->assertSee('১৫ / ২০')->assertSee('৳৩,০০০ বকেয়া')->assertSee('/students/'.self::ID, false)->assertDontSee('<html', false);
        $this->staff()->get("$url/$mate->id")->assertOk()->assertSee('<html', false);

        $this->staff()->post("$url/bulk", ['ids' => [$me->id, $mate->id], 'do' => 'exempt'])->assertSessionHas('ok');
        $this->assertSame([true, true], [$me->refresh()->is_exempt, $mate->refresh()->is_exempt]);
        $this->staff()->post("$url/bulk", ['ids' => [$me->id], 'do' => 'end']);
        $this->assertSame([false, true], [$me->refresh()->is_exempt, $mate->refresh()->is_exempt]);
        $this->staff()->post("$url/bulk", ['ids' => [$me->id], 'do' => 'excel'])->assertOk()->assertDownload();
        $me->update(['is_active' => false]);
        $this->staff()->get("$url/$me->id", $beside)->assertOk()->assertSee('সক্রিয় নন');
    }

    public function test_the_teachers_with_what_waits_for_them(): void
    {
        $beside = ['X-Requested-With' => 'XMLHttpRequest'];
        $this->travelTo(today()->setTime(12, 0));
        [$one, $two] = [Subject::create(['name' => 'এক']), Subject::create(['name' => 'দুই'])];
        $this->staff()->get('/staff/lms/teachers/new', $beside)->assertOk()->assertSee('এক');
        $this->staff()->post('/staff/lms/teachers', ['name' => 'নমুনা', 'phone' => '01700000000', 'subjects' => [$one->id]])->assertRedirect('/staff/lms/teachers');
        $teacher = Teacher::sole();
        $class = ClassTime::create(['subject_id' => $one->id, 'weekday' => today()->dayOfWeek, 'starts_at' => '09:00', 'ends_at' => '10:00']);
        ClassTime::create(['subject_id' => $one->id, 'weekday' => today()->subDay()->dayOfWeek, 'starts_at' => '09:00', 'ends_at' => '10:00']);
        ClassTime::create(['subject_id' => $two->id, 'weekday' => 1, 'starts_at' => '09:00', 'ends_at' => '10:00']);
        RollCall::create(['subject_id' => $one->id, 'class_id' => $class->id, 'day' => today(), 'starts_at' => '09:00', 'who' => 'x']);
        $task = Task::create(['subject_id' => $one->id, 'title' => 'খাতা', 'due_on' => today(), 'rubric' => [['x', 20]]]);
        $task->papers()->create(['student_id' => $this->trainee()->id, 'state' => 'sent', 'sent_at' => now()->subDays(9), 'first_at' => now()]);
        $t = Roster::teachers()->sole();
        $this->assertSame([2, 1, 9, 0], [$t->week, $t->papers, $t->oldest, $t->questions]);
        $this->staff()->get("/staff/lms/teachers/$teacher->id", $beside)->assertOk()->assertSee('২-এর মধ্যে ১')->assertSee('৯ দিন');

        $save = ['name' => 'নমুনা', 'phone' => '01700000000'];
        $this->staff()->put("/staff/lms/teachers/$teacher->id", $save + ['is_active' => 1]);
        $this->assertSame([$one->id], $teacher->subjects()->pluck('learn_subjects.id')->all());
        $this->staff()->put("/staff/lms/teachers/$teacher->id", $save + ['teaches' => 1, 'subjects' => [$two->id]]);
        $this->assertSame([[$two->id], false], [$teacher->subjects()->pluck('learn_subjects.id')->all(), $teacher->refresh()->is_active]);
        $this->staff()->get('/staff/lms/teachers')->assertOk()->assertSee('ঢুকতে পারবেন না');
    }

    public function test_an_empty_or_failing_answer_puts_nobody_out(): void
    {
        $me = $this->trainee();
        Http::fake(['*/rpc/lms_trainees' => Http::sequence()->push(['students' => [], 'batches' => []])->push('null', 200, ['Content-Type' => 'application/json'])->push('', 500)]);
        $this->staff()->post('/staff/lms/trainees/fetch')->assertSessionHas('notice');
        $this->staff()->post('/staff/lms/trainees/fetch')->assertSessionHas('notice');
        $this->staff()->post('/staff/lms/trainees/fetch')->assertSessionHas('notice');
        $this->assertNull(Learn::raw('fetched_at'));
        $this->assertTrue($me->refresh()->is_active);
    }

    public function test_the_settings(): void
    {
        $this->trainee(['overdue' => 3000, 'overdue_since' => today()->subDays(20)]);
        $this->staff()->put('/staff/lms/settings', ['state' => 'test', 'testers' => 'ITTC-0001, itTc-2', 'act' => 'limit', 'days' => 10, 'late' => 'cut', 'cap' => 10, 'min' => 500, 'open' => ['lesson']])->assertSessionHas('ok');
        $this->app->forgetScopedInstances();
        $this->assertSame('test', Learn::state());
        $this->assertSame(['ITTC-0001', 'ITTC-2'], Learn::testers());
        $this->assertSame(['act' => 'limit', 'days' => 10, 'min' => 500, 'open' => ['lesson']], Learn::fee());
        $this->staff()->get('/staff/lms/settings')->assertOk()->assertSee('১ জন প্রশিক্ষণার্থী পরীক্ষায় আছেন।')->assertSee('সক্রিয় কোনো প্রশিক্ষণার্থীর এই রোল নেই: ITTC-২');
        $this->staff()->get('/staff/lms/settings?page=fees')->assertOk()->assertSee('এখন ১ জনের মধ্যে ১ জন এই নিয়মে পড়ছেন।')->assertSee('data-owing="[[20,3000]]"', false);
        foreach (['marks', 'people', 'x'] as $page) {
            $this->staff()->get("/staff/lms/settings?page=$page")->assertOk();
        }
        $this->staff()->get('/staff/lms')->assertOk()->assertSee('LMS এখন পরীক্ষায়');
        // Each page sends its own; the rest stays as it was.
        $this->staff()->put('/staff/lms/settings', ['anonymous' => '0', 'teachers_add' => '1', 'late' => 'no', 'cap' => '5'])->assertSessionHasNoErrors();
        $this->staff()->put('/staff/lms/settings', ['act' => 'lock', 'days' => 3, 'min' => 0, 'open' => ['']])->assertSessionHasNoErrors();
        $this->staff()->put('/staff/lms/settings', ['state' => 'on', 'testers' => ''])->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->assertSame([false, true, 'no', 5, 'on', []], [Learn::anonymous(), Learn::teachersAdd(), Learn::late(), Learn::cap(), Learn::state(), Learn::testers()]);
        $this->assertSame(['act' => 'lock', 'days' => 3, 'min' => 0, 'open' => []], Learn::fee());
        $this->staff()->put('/staff/lms/settings', ['act' => 'lock'])->assertSessionHasErrors(['days', 'min']);
        $this->staff()->put('/staff/lms/settings', ['state' => 'open', 'act' => 'x', 'days' => -1, 'min' => 1])->assertSessionHasErrors(['state', 'act', 'days']);
    }

    public function test_the_public_menu_has_it_only_when_it_is_open(): void
    {
        $this->get('/')->assertSee('/learn"', false);
        $this->setting('state', 'test');
        $this->get('/')->assertDontSee('/learn"', false);
    }
}
