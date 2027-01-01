<?php

namespace Tests\Feature;

use App\Models\Learn\Batch;
use App\Models\Learn\ClassLink;
use App\Models\Learn\ClassTime;
use App\Models\Learn\GoogleAccount;
use App\Models\Learn\Meet;
use App\Models\Learn\MeetDay;
use App\Models\Learn\MeetGuest;
use App\Models\Learn\Notice;
use App\Models\Learn\Recording;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use App\Support\Learn;
use App\Support\MeetRoll;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/** Classes on Google Meet, with a pretend Google. */
class LearnMeetTest extends LearnTestCase
{
    private const ROOM = 'https://meet.google.com/abc-defg-hij';

    private Student $me;

    private Student $mate;

    private Teacher $teacher;

    private Subject $subject;

    private ClassTime $class;

    /** Who is in the room: [Google ID or null, name, [[came, left or null], ...]]. */
    private array $people = [];

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.google' => ['id' => 'client', 'secret' => 'hush'], 'app.url' => 'https://ittc.test']);
        $this->travelTo(CarbonImmutable::parse('2027-02-01 11:10'));
        $batch = Batch::create(['course' => 'B.Ed', 'name' => '2026']);
        $this->me = $this->trainee(['batch_id' => $batch->id]);
        $this->mate = $this->trainee(['batch_id' => $batch->id, 'ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002', 'name' => 'Second Trainee']);
        $this->teacher = $this->teacher();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->teachers()->attach($this->teacher);
        $this->class = ClassTime::create(['subject_id' => $this->subject->id, 'batch_id' => $batch->id, 'weekday' => today()->dayOfWeek, 'starts_at' => '10:00', 'ends_at' => '11:00']);
    }

    private function google(array $more = []): void
    {
        $at = fn ($clock) => CarbonImmutable::parse("2027-02-01 $clock")->utc()->format('Y-m-d\TH:i:s\Z');
        Http::fake($more + [
            'https://oauth2.googleapis.com/token' => Http::response(['access_token' => 'next', 'expires_in' => 3599]),
            'https://oauth2.googleapis.com/revoke' => Http::response([]),
            'https://meet.googleapis.com/v2/spaces' => Http::response(['name' => 'spaces/one', 'meetingUri' => self::ROOM]),
            'https://meet.googleapis.com/v2/spaces/one:endActiveConference' => Http::response([]),
            'https://meet.googleapis.com/v2/conferenceRecords?*' => fn () => Http::response($this->people ? ['conferenceRecords' => [['name' => 'conferenceRecords/r']]] : []),
            'https://meet.googleapis.com/v2/conferenceRecords/r/participants?*' => fn () => Http::response(['participants' => array_map(fn ($p, $i) => array_filter([
                'name' => "conferenceRecords/r/participants/$i", $p[0] ? 'signedinUser' : 'anonymousUser' => array_filter(['user' => $p[0] ? "users/$p[0]" : null, 'displayName' => $p[1]]),
                'earliestStartTime' => $at($p[2][0][0]), 'latestEndTime' => ($end = end($p[2])[1]) ? $at($end) : null,
            ]), $this->people, array_keys($this->people))]),
            'https://meet.googleapis.com/v2/conferenceRecords/r/participants/*/participantSessions*' => fn (Request $r) => Http::response(['participantSessions' => array_map(
                fn ($t) => array_filter(['startTime' => $at($t[0]), 'endTime' => $t[1] ? $at($t[1]) : null]), $this->people[(int) explode('/', $r->url())[7]][2])]),
        ]);
    }

    private function account(Student|Teacher $who, string $id, array $of = []): GoogleAccount
    {
        return GoogleAccount::create($of + [$who->isTeacher() ? 'teacher_id' : 'student_id' => $who->id, 'google_id' => $id, 'name' => "G $id"] + ($who->isTeacher() ? ['refresh_token' => 'lasting', 'access_token' => 'now', 'expires_at' => now()->addHour()] : []))->refresh();
    }

    /** The class has a room made with the teacher's account. */
    private function room(array $of = []): Meet
    {
        $this->account($this->teacher, 't1');
        $this->class->update(['link' => self::ROOM]);

        return Meet::create($of + ['class_id' => $this->class->id, 'teacher_id' => $this->teacher->id, 'space' => 'spaces/one', 'link' => self::ROOM])->refresh();
    }

    private function state(Student $who): ?string
    {
        return DB::table('learn_roll_call_student')->where('student_id', $who->id)->value('state');
    }

    private function token(string $id, string $scope = 'openid profile'): array
    {
        $part = fn ($of) => rtrim(strtr(base64_encode(json_encode($of)), '+/', '-_'), '=');

        return ['access_token' => 'now', 'expires_in' => 3599, 'refresh_token' => 'lasting', 'scope' => $scope, 'id_token' => $part(['alg' => 'x']).'.'.$part(['sub' => $id, 'name' => 'নমুনা ?~ Google', 'aud' => 'client']).'.x'];
    }

    private function stateOf(string $url): string
    {
        parse_str((string) parse_url($url, PHP_URL_QUERY), $q);
        $this->assertSame('https://ittc.test/learn/google', $q['redirect_uri']);

        return $q['state'];
    }

    public function test_nothing_of_it_is_seen_until_it_is_set_up(): void
    {
        $this->travelTo(CarbonImmutable::parse('2027-02-01 09:00'));
        config(['services.google' => ['id' => null, 'secret' => null]]);
        $day = today()->toDateString();
        $this->as($this->teacher)->get('/learn')->assertOk()->assertDontSee('Google');
        $this->get("/learn/routine/{$this->class->id}/$day")->assertOk()->assertDontSee('How it is held');
        $this->post("/learn/routine/{$this->class->id}/$day", ['how' => 'meet', 'link' => 'https://zoom.example.com/j/1', 'for' => 'day'])->assertSessionHas('ok');
        foreach (['/learn/online', '/learn/online/go', "/learn/routine/{$this->class->id}/$day/live"] as $url) {
            $this->get($url)->assertNotFound();
        }
        $this->staff()->get('/staff/lms/settings')->assertOk()->assertDontSee('Online classes');
        $this->staff()->get('/staff/lms/settings?page=online')->assertOk()->assertDontSee('Google');
        $this->staff()->post('/staff/lms/settings/remind')->assertNotFound();
        $this->artisan('learn:read-meets')->assertSuccessful();
    }

    public function test_a_trainee_connects_google_on_the_website(): void
    {
        $this->google(['https://oauth2.googleapis.com/token' => Http::response($this->token('g1'))]);
        $this->as($this->me)->get('/learn/online')->assertOk()->assertSee('Connect your Google account')->assertSee('When you join and leave');
        $url = $this->get('/learn/online/go')->assertRedirect()->headers->get('Location');
        $this->assertStringStartsWith('https://accounts.google.com/', $url);
        $this->assertStringNotContainsString('meetings', $url);
        $state = $this->stateOf($url);
        $this->get("/learn/google?state=$state&code=c")->assertRedirect('/learn/online')->assertSessionHas('ok');
        $one = GoogleAccount::sole();
        $this->assertSame(['g1', 'নমুনা ?~ Google', $this->me->id, null], [$one->google_id, $one->name, $one->student_id, $one->refresh_token]);
        $this->get('/learn/online')->assertSee('Google is connected')->assertSee('Disconnect');
        // The word works once.
        $this->get("/learn/google?state=$state&code=c")->assertOk()->assertSee('too old');
        $this->get('/learn/google')->assertOk()->assertSee('too old');
        $this->get('/learn/google?state[]=x')->assertOk()->assertSee('too old');

        // Another trainee cannot take the same account; a second account of one's own takes the place of the first.
        $state = $this->stateOf($this->as($this->mate)->get('/learn/online/go')->headers->get('Location'));
        $this->get("/learn/google?state=$state&code=c")->assertRedirect('/learn/online')->assertSessionHas('notice');
        $this->assertSame($this->me->id, GoogleAccount::sole()->student_id);
        $this->as($this->me)->post('/learn/online/drop')->assertRedirect('/learn/online');
        $this->assertSame(0, GoogleAccount::count());
    }

    public function test_the_app_signs_in_to_google_in_the_phones_browser(): void
    {
        $rooms = 'https://www.googleapis.com/auth/meetings.space.created';
        $this->google(['https://oauth2.googleapis.com/token' => Http::sequence([Http::response($this->token('t1', "openid profile $rooms")), Http::response($this->token('t1'))])]);
        $url = $this->as($this->teacher)->postJson('/learn/online')->assertOk()->json('open');
        $this->assertStringContainsString(urlencode($rooms), $url);
        $this->assertStringContainsString('access_type=offline', $url);
        $state = $this->stateOf($url);

        // Nobody is signed in there: they see whose it will be, and say yes.
        $this->flushSession();
        $page = $this->get("/learn/google?state=$state&code=c")->assertOk()->assertSee('Sample Teacher');
        $this->assertSame(0, GoogleAccount::count());
        $ticket = $page->viewData('ticket');
        $this->post('/learn/google', ['ticket' => $ticket])->assertOk()->assertSee('go back to the app');
        $one = GoogleAccount::sole();
        $this->assertSame([$this->teacher->id, 'lasting', 'now'], [$one->teacher_id, $one->refresh_token, $one->access_token]);
        $this->assertStringNotContainsString('lasting', (string) DB::table('learn_google_accounts')->value('refresh_token'));
        $this->post('/learn/google', ['ticket' => $ticket])->assertOk()->assertSee('too old');
        $this->post('/learn/google', ['ticket' => ['x']])->assertOk()->assertSee('too old');

        // One who did not tick the box is told so, and what was there stays.
        $state = $this->stateOf($this->as($this->teacher)->postJson('/learn/online')->json('open'));
        $this->get("/learn/google?state=$state&code=c")->assertOk()->assertSee('tick every box');
        $state = $this->stateOf($this->postJson('/learn/online')->json('open'));
        $this->get("/learn/google?state=$state&error=access_denied")->assertOk()->assertSee('tick every box');
        $this->assertSame(1, GoogleAccount::count());
    }

    public function test_a_teacher_has_the_link_made(): void
    {
        $this->travelTo(CarbonImmutable::parse('2027-02-01 09:00'));
        $this->google();
        $url = "/learn/routine/{$this->class->id}/".today()->toDateString();
        $this->as($this->teacher)->get('/learn')->assertSee('Google is not connected');
        $this->get($url)->assertOk()->assertSee('How it is held')->assertSee('Connect Google');
        $this->from($url)->post($url, ['how' => 'meet', 'auto' => '1', 'for' => 'week'])->assertRedirect($url)->assertSessionHasErrors('how');
        $this->account($this->teacher, 't1');
        $this->get('/learn')->assertDontSee('Google is not connected');
        $this->post($url, ['how' => 'meet', 'auto' => '1'])->assertSessionHasErrors('for');
        $this->assertSame(0, Meet::count());
        $this->post($url, ['how' => 'meet', 'auto' => '1', 'for' => 'week', 'link' => 'left over'])->assertSessionHas('ok');
        $meet = Meet::sole();
        $this->assertSame([self::ROOM, 'spaces/one', true], [$this->class->fresh()->link, $meet->space, $meet->is_auto]);
        Http::assertSent(fn (Request $r) => $r->url() === 'https://meet.googleapis.com/v2/spaces' && $r['config']['accessType'] === 'OPEN' && $r->hasHeader('Authorization', 'Bearer now'));
        // Again: the same room, and only the attendance is switched off.
        $this->post($url, ['how' => 'meet', 'for' => 'week'])->assertSessionHas('ok');
        $this->assertSame([false, 1], [$meet->fresh()->is_auto, Meet::count()]);
        // With another link it is no more held there.
        $this->post($url, ['how' => 'own', 'link' => 'https://zoom.example.com/j/1', 'for' => 'day'])->assertSessionHas('ok');
        $this->assertSame('https://zoom.example.com/j/1', ClassLink::sole()->link);
        $this->get($url.'/live')->assertNotFound();

        $form = $this->getJson($url)->assertOk()->json('fields');
        $this->assertSame(['how', 'auto', 'record', 'link'], array_slice(array_column($form, 'name'), 0, 4));
        $this->assertSame([['how', 'meet'], ['how', 'own']], [$form[2]['on'], $form[3]['on']]);
    }

    public function test_google_says_no(): void
    {
        $this->travelTo(CarbonImmutable::parse('2027-02-01 09:00'));
        $this->google(['https://meet.googleapis.com/v2/spaces' => Http::response([], 500)]);
        $url = "/learn/routine/{$this->class->id}/".today()->toDateString();
        $one = $this->account($this->teacher, 't1');
        $this->as($this->teacher)->postJson($url, ['how' => 'meet', 'for' => 'week'])->assertUnprocessable()->assertJsonPath('message', 'Google Meet did not answer. Please try again in a while.');
        $this->assertNull($this->class->fresh()->link);

        // Taken back at Google: the teacher is told and asked to connect again.
        $one->update(['expires_at' => now()->subMinute()]);
        $this->app->forgetInstance(Factory::class);
        Http::clearResolvedInstances();
        Http::preventStrayRequests();
        $this->google(['https://oauth2.googleapis.com/token' => Http::response(['error' => 'invalid_grant'], 400)]);
        $this->postJson($url, ['how' => 'meet', 'for' => 'week'])->assertUnprocessable()->assertJsonPath('message', 'Google has ended the connection. Please connect your Google account again.');
        $this->assertTrue($one->fresh()->hasEnded());
        $this->assertSame('google', Notice::of($this->teacher)->sole()->kind);
        $this->get('/learn')->assertSee('Google has ended the connection');
        $this->get('/learn/online')->assertSee('Connect it again');
        $this->get('/learn/notices')->assertOk()->assertSee('Google has ended the connection');
    }

    public function test_the_roll_is_filled_in_when_the_class_is_over(): void
    {
        $this->google();
        $this->room();
        $this->account($this->me, 'g1');
        $this->account($this->mate, 'g2');
        // The teacher came at 10:05 and left at 10:55: fifty minutes. The first was in for 20 and 20 of them, the second from 10:20.
        $this->people = [['t1', 'T', [['10:05', '10:55']]], ['g1', 'One', [['09:50', '10:25'], ['10:35', '11:00']]], ['g2', 'Two', [['10:16', '10:55']]], [null, 'guest', [['10:10', '10:20']]]];
        $this->travelTo(CarbonImmutable::parse('2027-02-01 11:02'));
        $this->artisan('learn:read-meets')->assertSuccessful();
        $this->assertSame(0, RollCall::count());
        $this->travelTo(CarbonImmutable::parse('2027-02-01 11:06'));
        $this->artisan('learn:read-meets')->expectsOutputToContain('1')->assertSuccessful();
        $one = MeetDay::sole();
        $this->assertSame(['10:05', '10:55', 50], [$one->from->format('H:i'), $one->till->format('H:i'), $one->length()]);
        $this->assertSame(['p', 'l', 'Google Meet'], [$this->state($this->me), $this->state($this->mate), RollCall::sole()->who]);
        $this->assertSame('40 min, joined 2 times', MeetDay::about($one->partsOf($this->me->id)));
        $this->assertSame(1, Notice::of($this->teacher)->where('kind', 'rolled')->count());

        // Asked about no more.
        Http::assertSentCount($n = count(Http::recorded()));
        $this->artisan('learn:read-meets')->assertSuccessful();
        Http::assertSentCount($n);

        $this->as($this->teacher)->get("/learn/attendance/{$this->class->id}/2027-02-01")->assertOk()->assertSee('Filled in from Google Meet')->assertSee('40 min, joined 2 times')->assertSee('“guest”');
        $this->get('/learn/notices')->assertOk()->assertSee("/learn/attendance/{$this->class->id}/2027-02-01")->assertSee('1 person is not known');
        $json = $this->getJson("/learn/attendance/{$this->class->id}/2027-02-01")->assertOk();
        $this->assertStringContainsString('joined 2 times', $json->json('students.0.sub'));
        $this->assertSame('learn/attendance/guest/'.MeetGuest::firstWhere('who', 'like', 'conf%')->id, $json->json('unknown.0.to'));

        // What the trainee sees, and says.
        $this->as($this->mate)->get('/learn/attendance')->assertOk()->assertSee("/learn/attendance/online/$one->id");
        $this->assertSame("learn/attendance/online/$one->id", $this->getJson('/learn/attendance')->json('online.0.to'));
        $this->get("/learn/attendance/online/$one->id")->assertOk()->assertSee('39 of 50 min')->assertSee('This is not right');
        $this->post("/learn/attendance/online/$one->id")->assertSessionHas('ok');
        $this->post("/learn/attendance/online/$one->id");
        $this->assertSame(1, Notice::of($this->teacher)->where('kind', 'doubt')->count());
        $this->get("/learn/attendance/online/$one->id")->assertDontSee('This is not right')->assertSee('Your teacher has your message');
        $this->as($this->trainee(['ittc_id' => '33333333-3333-4333-8333-333333333333', 'code' => 'ITTC-0003', 'name' => 'Other']))->get("/learn/attendance/online/$one->id")->assertNotFound();
    }

    public function test_what_a_person_marked_stays(): void
    {
        $this->google();
        $meet = $this->room();
        $this->account($this->me, 'g1');
        $this->people = [['t1', 'T', [['10:00', '11:00']]], ['g1', 'One', [['10:00', '10:10']]], ['g9', 'Somebody', [['10:00', '11:00']]]];
        $this->artisan('learn:read-meets');
        $this->assertSame(['a', 'a'], [$this->state($this->me), $this->state($this->mate)]);
        // The teacher puts the first one right.
        $this->as($this->teacher)->post("/learn/attendance/{$this->class->id}/2027-02-01", ['state' => [$this->me->id => 'p', $this->mate->id => 'a']])->assertSessionHas('ok');
        // Somebody is the second: marked again, and known from now on.
        $guest = MeetGuest::firstWhere('who', 'g9');
        $url = "/learn/attendance/guest/$guest->id";
        $this->get($url)->assertOk()->assertSee('Somebody')->assertSee('Second Trainee');
        $this->getJson($url)->assertOk()->assertJsonPath('fields.0.kind', 'choice');
        $this->post($url, ['is' => 'x'])->assertSessionHasErrors('is');
        $this->post($url, ['is' => (string) $this->mate->id])->assertRedirect("/learn/attendance/{$this->class->id}/2027-02-01");
        $this->assertSame(['p', 'p'], [$this->state($this->me), $this->state($this->mate)]);
        $this->assertSame([true, $this->mate->id], [GoogleAccount::firstWhere('google_id', 'g9')->is_matched, $guest->fresh()->student_id]);
        // A mistake: it is none of them, and the mark goes back.
        $this->post($url, ['is' => 'none']);
        $this->assertSame('a', $this->state($this->mate));
        $this->assertNull(GoogleAccount::firstWhere('google_id', 'g9'));
        $this->get("/learn/attendance/{$this->class->id}/2027-02-01")->assertDontSee('“Somebody”');
        // Read again, it stays left out, and what the teacher marked stays.
        MeetRoll::read(ClassTime::days(ClassTime::query(), today(), 1)->first()->first(), $meet, '2027-02-01');
        $this->assertSame([true, 'p'], [$guest->fresh()->is_out, $this->state($this->me)]);
        // Another teacher has no say.
        $this->as($this->teacher(['phone' => '01800000000']))->get($url)->assertNotFound();
    }

    public function test_a_roll_called_by_hand_is_left_alone(): void
    {
        $this->google();
        $this->room();
        $this->account($this->me, 'g1');
        $this->as($this->teacher)->post("/learn/attendance/{$this->class->id}/2027-02-01", ['state' => [$this->me->id => 'a', $this->mate->id => 'p']]);
        $this->people = [['t1', 'T', [['10:00', '11:00']]], ['g1', 'One', [['10:00', '11:00']]]];
        $this->artisan('learn:read-meets');
        $this->assertSame(['a', 'p'], [$this->state($this->me), $this->state($this->mate)]);
        $this->assertNull(MeetDay::sole()->roll_call_id);
    }

    public function test_a_trainee_who_connects_later_is_counted(): void
    {
        $this->google();
        $this->room();
        $this->people = [['t1', 'T', [['10:00', '11:00']]], ['g1', 'One', [['10:00', '11:00']]], ['g2', 'Two', [['10:00', '11:00']]]];
        $this->artisan('learn:read-meets');
        // Nobody is known, so nobody is marked absent: the teacher is asked who they are.
        $this->assertSame([0, 1], [RollCall::count(), Notice::of($this->teacher)->where('kind', 'guests')->count()]);
        MeetRoll::connected($this->account($this->me, 'g1'));
        $this->assertSame(['p', 'a'], [$this->state($this->me), $this->state($this->mate)]);
        MeetRoll::connected($this->account($this->mate, 'g2'));
        $this->assertSame('p', $this->state($this->mate));
    }

    public function test_no_class_was_held_or_at_another_hour(): void
    {
        $this->google();
        $this->room();
        $this->account($this->me, 'g1');
        $this->artisan('learn:read-meets');
        $this->assertSame(0, MeetDay::count());
        // Two minutes of trying is no class either.
        $this->people = [['t1', 'T', [['10:00', '10:02']]]];
        $this->travelTo(now()->addMinutes(5));
        $this->artisan('learn:read-meets');
        $this->assertSame(0, MeetDay::count());
        // Held in the evening: still on, then over.
        $this->people = [['t1', 'T', [['18:00', null]]], ['g1', 'One', [['18:00', null]]]];
        $this->travelTo(CarbonImmutable::parse('2027-02-01 18:40'));
        $this->artisan('learn:read-meets');
        $this->assertSame(0, MeetDay::count());
        $this->people = [['t1', 'T', [['18:00', '18:50']]], ['g1', 'One', [['18:00', '18:50']]]];
        $this->travelTo(CarbonImmutable::parse('2027-02-01 19:40'));
        Cache::flush();
        $this->artisan('learn:read-meets');
        $this->assertSame([50, 'p'], [MeetDay::sole()->length(), $this->state($this->me)]);
    }

    public function test_who_is_in_now_and_the_end(): void
    {
        $this->google();
        $this->room();
        $this->account($this->me, 'g1');
        $this->travelTo(CarbonImmutable::parse('2027-02-01 10:30'));
        $url = "/learn/routine/{$this->class->id}/2027-02-01/live";
        $this->as($this->teacher)->get('/learn')->assertSee($url);
        $this->assertSame(substr($url, 1), $this->getJson('/learn')->json('classes.0.live'));
        $this->get($url)->assertOk()->assertSee('Nobody has joined yet');
        $this->people = [['t1', 'T', [['10:00', null]]], ['g1', 'One', [['10:01', null]]], ['g9', 'Somebody', [['10:01', '10:05']]]];
        $json = $this->getJson($url)->assertOk();
        $this->assertSame([60, '1', '0', '1'], [$json->json('again'), ...array_column($json->json('blocks.0.items'), 'n')]);
        $this->assertStringContainsString('Somebody', $json->getContent());
        // Ended at half past ten.
        $this->people = [['t1', 'T', [['10:00', '10:30']]], ['g1', 'One', [['10:01', '10:30']]]];
        $this->post($url)->assertRedirect("/learn/attendance/{$this->class->id}/2027-02-01")->assertSessionHas('ok');
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), ':endActiveConference') && $r->body() === '{}');
        $this->assertSame(['p', 'a'], [$this->state($this->me), $this->state($this->mate)]);
        $this->as($this->me)->get($url)->assertNotFound();
    }

    public function test_the_office_sets_the_rules_and_reminds(): void
    {
        $this->google();
        $this->room();
        $this->staff()->get('/staff/lms/settings?page=online')->assertOk()->assertSee('Second Trainee');
        $this->put('/staff/lms/settings', ['meet_need' => 60, 'meet_late' => 5])->assertSessionHas('ok');
        $this->assertSame([60, 5], [MeetRoll::need(), MeetRoll::late()]);
        $this->put('/staff/lms/settings', ['meet_need' => 0])->assertSessionHasErrors('meet_need');
        $this->post('/staff/lms/settings/remind')->assertSessionHas('ok');
        $this->post('/staff/lms/settings/remind');
        $this->assertSame([2, 0], [Notice::where('kind', 'connect')->whereNotNull('student_id')->count(), Notice::where('kind', 'connect')->whereNotNull('teacher_id')->count()]);
        $this->as($this->me)->get('/learn/notices')->assertOk()->assertSee('/learn/online');
        $this->get('/learn')->assertOk()->assertSee('Google is not connected');
        Learn::save('meet_need', null);
    }

    public function test_the_office_in_the_app(): void
    {
        $this->google();
        $this->room();
        $this->staff()->getJson('/staff/app/lms/meet')->assertOk()->assertJsonPath('page', 'office.board')->assertJsonCount(3, 'rows');
        $this->getJson('/staff/app/lms/meet/rules')->assertOk()->assertJsonPath('fields.0.value', '75');
        $this->postJson('/staff/app/lms/meet/rules', ['meet_need' => '70', 'meet_late' => '15', 'state' => 'off']);
        $this->assertSame([70, 'on'], [MeetRoll::need(), Learn::state()]);
        $this->getJson('/staff/app/lms/meet/remind')->assertOk()->assertJsonPath('page', 'office.form');
        $this->postJson('/staff/app/lms/meet/remind');
        $this->assertSame(2, Notice::where('kind', 'connect')->count());
    }

    public function test_a_room_records_by_itself_when_asked(): void
    {
        $this->travelTo(CarbonImmutable::parse('2027-02-01 09:00'));
        $this->account($this->teacher, 't1');
        $let = true;
        $this->google(['https://meet.googleapis.com/v2/spaces/one?*' => function () use (&$let) {
            return Http::response([], $let ? 200 : 403);
        }]);
        $url = "/learn/routine/{$this->class->id}/2027-02-01";
        $this->as($this->teacher)->post($url, ['how' => 'meet', 'for' => 'week', 'auto' => 1])->assertSessionHas('ok')->assertSessionMissing('notice');
        Http::assertNotSent(fn (Request $r) => $r->method() === 'PATCH');
        $this->post($url, ['how' => 'meet', 'for' => 'week', 'auto' => 1, 'record' => 1])->assertSessionHas('ok')->assertSessionMissing('notice');
        Http::assertSent(fn (Request $r) => $r->method() === 'PATCH' && str_ends_with($r->url(), '?updateMask=config.artifactConfig.recordingConfig.autoRecordingGeneration')
            && $r->data() === ['config' => ['artifactConfig' => ['recordingConfig' => ['autoRecordingGeneration' => 'ON']]]]);
        $this->assertTrue(Meet::sole()->is_recorded);
        $this->assertContains('record', array_column($this->getJson($url)->json('fields'), 'name'));
        $this->post($url, ['how' => 'meet', 'for' => 'week'])->assertSessionHas('ok');
        $this->assertFalse(Meet::sole()->is_recorded);

        // An account that may not: the teacher records by hand, and it is looked for all the same.
        $let = false;
        $this->post($url, ['how' => 'meet', 'for' => 'week', 'record' => 1])->assertSessionHas('ok')->assertSessionHas('notice');
        $this->assertTrue(Meet::sole()->is_recorded);
    }

    public function test_the_recording_is_brought_when_everyone_may_open_it(): void
    {
        $this->room(['is_auto' => false, 'is_recorded' => true]);
        $this->people = [['t1', 'T', [['10:00', '11:00']]]];
        [$long, $short] = [str_repeat('a', 30), str_repeat('b', 30)];
        $film = fn ($from, $till, $file) => ['startTime' => "2027-02-01T$from:00Z", 'endTime' => "2027-02-01T$till:00Z", 'state' => $file ? 'FILE_GENERATED' : 'ENDED'] + ($file ? ['driveDestination' => ['file' => $file]] : []);
        $films = [$film('04:00', '04:10', $short), $film('04:12', '05:00', null)];
        $open = false;
        $this->google([
            'https://meet.googleapis.com/v2/conferenceRecords/r/recordings?*' => function () use (&$films) {
                return Http::response(['recordings' => $films]);
            },
            'https://drive.google.com/*' => function () use (&$open) {
                return $open ? Http::response('film') : Http::response('', 302, ['Location' => 'https://accounts.google.com/']);
            },
        ]);
        // Google is still making the longer part.
        $this->artisan('learn:read-meets')->assertSuccessful();
        $this->assertSame([0, 0], [Recording::count(), Notice::count()]);

        // It is there, but only its teacher can see it: told once.
        $films[1] = $film('04:12', '05:00', $long);
        foreach ([15, 15] as $minutes) {
            $this->travel($minutes)->minutes();
            $this->artisan('learn:read-meets')->assertSuccessful();
        }
        $this->assertSame([0, 'shut', $this->teacher->id], [Recording::count(), Notice::sole()->kind, Notice::sole()->teacher_id]);
        $this->as($this->teacher)->get('/learn/notices')->assertOk()->assertSee('share the folder');
        $this->get('/learn/online')->assertOk()->assertSee('Meet Recordings');

        $open = true;
        $this->travel(15)->minutes();
        $this->artisan('learn:read-meets')->assertSuccessful();
        $one = Recording::sole();
        $this->assertSame([$long, $this->class->id, '2027-02-01'], [$one->drive(), $one->class_id, $one->day->toDateString()]);
        $this->assertSame(2, Notice::where('kind', 'recording')->count());
        $page = $this->as($this->me)->get("/learn/recordings/$one->id")->assertOk()->assertSee("https://drive.google.com/file/d/$long/preview")->assertDontSee('youtube-nocookie.com/embed');
        $this->assertStringContainsString('frame-src https://www.youtube-nocookie.com https://drive.google.com;', $page->headers->get('Content-Security-Policy'));
        $this->getJson("/learn/recordings/$one->id")->assertJson(['video' => null, 'drive' => $long]);

        // Once it is here Google is not asked again.
        $sent = count(Http::recorded());
        $this->travel(2)->hours();
        $this->artisan('learn:read-meets')->assertSuccessful();
        $this->assertCount($sent, Http::recorded());
    }
}
