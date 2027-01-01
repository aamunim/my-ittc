<?php

namespace Tests\Feature;

use App\Models\Learn\Batch;
use App\Models\Learn\ClassLink;
use App\Models\Learn\ClassMove;
use App\Models\Learn\ClassTime;
use App\Models\Learn\GoogleAccount;
use App\Models\Learn\Holiday;
use App\Models\Learn\Meet;
use App\Models\Learn\MeetFind;
use App\Models\Learn\Notice;
use App\Models\Learn\Phone;
use App\Models\Learn\Recording;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use App\Support\ClassMoves;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;

/** A teacher moves one class of one day; the routine stays as it is. */
class LearnMoveTest extends LearnTestCase
{
    private const ROOM = 'https://meet.google.com/abc-defg-hij';

    private const PHONE = 'aaaaaaaaaaaaaaaaaaaaaa:APA91b'.'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

    private Batch $batch;

    private Student $me;

    private Teacher $teacher;

    private Subject $subject;

    private ClassTime $class;

    protected function setUp(): void
    {
        parent::setUp();
        // A Sunday; the class is at 3 PM.
        $this->travelTo(CarbonImmutable::parse('2027-01-03 12:00'));
        $this->batch = Batch::create(['course' => 'B.Ed', 'name' => '2026']);
        $this->me = $this->trainee(['batch_id' => $this->batch->id]);
        $this->teacher = $this->teacher();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->teachers()->attach($this->teacher);
        $this->class = $this->lesson(0, '15:00', '16:00', ['link' => self::ROOM]);
    }

    private function lesson(int $weekday, string $from, string $to, array $of = []): ClassTime
    {
        return ClassTime::create($of + ['subject_id' => $this->subject->id, 'batch_id' => $this->batch->id, 'weekday' => $weekday, 'starts_at' => $from, 'ends_at' => $to]);
    }

    private function url(string $day = '2027-01-03'): string
    {
        return "/learn/move/{$this->class->id}/$day";
    }

    private function move(array $with, string $day = '2027-01-03'): TestResponse
    {
        return $this->as($this->teacher)->post($this->url($day), $with);
    }

    private function app(): static
    {
        return $this->withHeaders(['User-Agent' => 'MyIttcApp/6.14.0', 'Accept' => 'application/json']);
    }

    /** [date, from, off] of each place the class has in this week. */
    private function places(string $from = '2027-01-02'): array
    {
        return ClassTime::days(ClassTime::query(), CarbonImmutable::parse($from), 7)->flatMap(fn ($of, $day) => $of->map(fn ($c) => [$day, $c->starts_at, (bool) $c->off]))->all();
    }

    private function words(string $for = 'student_id'): array
    {
        return Notice::whereNotNull($for)->orderBy('id')->get()->map->words()->all();
    }

    public function test_todays_class_goes_to_tonight(): void
    {
        $this->as($this->teacher)->get('/learn')->assertOk()->assertSee('Move this class')->assertSee($this->url());
        $this->get($this->url())->assertOk()->assertSee('Tonight')->assertSee('Tomorrow, same time')->assertSee('1 trainee is told at once.')->assertSee('routine')->assertDontSee('Put it back');
        $this->move(['to' => '2027-01-03', 'at' => '21:00', 'why' => 'Net or power'])->assertRedirect('/learn')->assertSessionHas('ok', 'Moved. 1 trainee is told.');
        $this->assertSame([['2027-01-03', '21:00', false]], $this->places());
        $this->assertSame(['Class moved: Psychology, Sunday, 3 January, 3:00 PM → 9:00 PM'], $this->words());
        $this->assertSame([], $this->words('teacher_id'));
        // The routine itself is as it was.
        $this->assertSame('15:00', $this->class->refresh()->starts_at);
        $this->assertSame([['2027-01-10', '15:00', false]], $this->places('2027-01-09'));

        $this->as($this->me)->get('/learn/routine')->assertOk()->assertSee('Moved')->assertSeeInOrder(['<s>3:00 PM</s>', '9:00 PM'], false)->assertDontSee('learn/move');
        $this->get('/learn')->assertOk()->assertSee('9:00 PM');
        $this->travelTo(CarbonImmutable::parse('2027-01-03 21:10'));
        $this->assertTrue(ClassTime::days(ClassTime::query(), today(), 1)->first()->first()->isNow());
        $this->as($this->me)->get('/learn')->assertSee(self::ROOM, false);
        // At three nobody is waited for.
        $this->travelTo(CarbonImmutable::parse('2027-01-03 15:10'));
        $this->get('/learn')->assertOk();
        $this->assertFalse(ClassTime::days(ClassTime::query(), today(), 1)->first()->first()->isNow());
    }

    public function test_it_goes_to_another_day_with_its_link_and_stands_on_both(): void
    {
        ClassLink::create(['class_id' => $this->class->id, 'day' => '2027-01-03', 'link' => 'https://meet.google.com/xyz-xyzw-xyz']);
        $this->move(['to' => '2027-01-05', 'at' => '20:00'])->assertSessionHas('ok');
        $this->assertSame([['2027-01-03', '15:00', true], ['2027-01-05', '20:00', false]], $this->places());
        $this->assertSame('2027-01-05', ClassLink::sole()->day->toDateString());
        $this->as($this->me)->get('/learn/routine')->assertSee('Moved to Tue, 5 Jan, 8:00 PM')->assertSee('Moved from Sun, 3 Jan, 3:00 PM');
        // Changed once more: one notice, with the last word.
        $this->as($this->teacher)->get($this->url())->assertOk()->assertSee('Put it back')->assertSee('value="20:00"', false);
        $this->move(['to' => '2027-01-06', 'at' => '20:30'])->assertSessionHas('ok');
        $this->assertSame(['Class moved: Psychology, Sunday, 3 January, 3:00 PM → Wednesday, 6 January, 8:30 PM'], $this->words());
        $this->assertSame(1, ClassMove::count());
        $this->assertSame('2027-01-06', ClassLink::sole()->day->toDateString());

        $this->as($this->teacher)->delete($this->url())->assertSessionHas('ok');
        $this->assertSame([['2027-01-03', '15:00', false]], $this->places());
        $this->assertSame('2027-01-03', ClassLink::sole()->day->toDateString());
        $this->assertSame(['The class is at its usual time again: Psychology, Sunday, 3 January, 3:00 PM'], $this->words());
        $this->delete($this->url('2027-01-04'))->assertNotFound();
    }

    public function test_put_back_after_its_own_day_says_that_it_is_not_held(): void
    {
        $this->move(['to' => '2027-01-05', 'at' => '20:00']);
        $this->travelTo(CarbonImmutable::parse('2027-01-04 12:00'));
        $this->as($this->teacher)->delete($this->url())->assertSessionHas('ok');
        $this->assertCount(1, $this->words());
        $this->assertStringContainsString('5 January', $this->words()[0]);
        $this->assertSame('off', Notice::sole()->kind);
    }

    public function test_tomorrows_class_is_taken_today(): void
    {
        $this->travelTo(CarbonImmutable::parse('2027-01-02 12:00'));
        $this->as($this->teacher)->get('/learn')->assertOk()->assertSee('You can take one of the next ones today.')->assertSee('Next classes')->assertSee('Take it today')->assertSee($this->url());
        $this->get($this->url())->assertOk()->assertSee('Today, tonight')->assertSee('Today, same time')->assertSee('One day later')->assertDontSee('One day earlier');
        $this->move(['to' => '2027-01-02', 'at' => '21:00'])->assertSessionHas('ok');
        $this->assertSame([['2027-01-02', '21:00', false], ['2027-01-03', '15:00', true]], $this->places());
        $this->app()->get('/learn')->assertOk()->assertJsonCount(1, 'classes')->assertJsonPath('classes.0.tag', 'Moved')->assertJsonPath('classes.0.move.back', 'learn/move/'.$this->class->id.'/2027-01-03')->assertJsonPath('ahead', []);
    }

    public function test_the_day_can_be_told_later(): void
    {
        $this->move(['none' => 1])->assertRedirect('/learn')->assertSessionHas('ok');
        $this->assertSame([['2027-01-03', '15:00', true]], $this->places());
        $this->assertSame(['Class postponed, the new day will be told: Psychology, Sunday, 3 January'], $this->words());
        $this->as($this->me)->get('/learn/routine')->assertSee('The new day will be told')->assertSee('Waits');
        // The teacher is reminded, in the days after too.
        $this->travelTo(CarbonImmutable::parse('2027-01-06 09:00'));
        $this->as($this->teacher)->get('/learn')->assertSee('Psychology of Sun, 3 Jan has no day yet.')->assertSee('Give it a day and time');
        $this->app()->get('/learn')->assertJsonPath('ask.to', $to = 'learn/move/'.$this->class->id.'/2027-01-03')->assertJsonPath('asks.0.to', $to);
        $this->flushHeaders()->get($this->url())->assertOk();
        $this->move(['to' => '2027-01-07', 'at' => '10:00'])->assertSessionHas('ok');
        $this->assertSame([['2027-01-03', '15:00', true], ['2027-01-07', '10:00', false]], $this->places());
        $this->get('/learn')->assertDontSee('has no day yet');
    }

    public function test_what_cannot_be(): void
    {
        foreach ([[['to' => '2027-01-03', 'at' => '15:00'], 'This is its time in the routine. Choose another.'], [['to' => '2027-01-03', 'at' => '09:00'], 'This time is over. Choose a later one.'],
            [['to' => '2027-01-10', 'at' => '18:00'], 'The same class is already held on that day. Choose another day.'], [['to' => '2027-01-04', 'at' => '23:30'], 'The class has to end on the same day.'], [['to' => '2027-09-04', 'at' => '10:00'], 'That day is too far ahead.']] as [$with, $says]) {
            $this->move($with)->assertSessionHasErrors(['at' => $says]);
        }
        $this->move(['to' => 'soon', 'at' => '9'])->assertSessionHasErrors(['to', 'at']);
        $this->move([])->assertSessionHasErrors(['to', 'at']);
        $this->move(['to' => '2027-01-05', 'at' => '10:00'], '2027-01-04')->assertNotFound();
        $this->move(['to' => '2027-01-05', 'at' => '10:00'], 'x')->assertNotFound();
        // Of others, or of a trainee: no.
        $other = $this->teacher(['phone' => '01700000001', 'name_en' => 'Second Teacher']);
        $this->as($other)->post($this->url(), ['to' => '2027-01-05', 'at' => '10:00'])->assertNotFound();
        $this->as($this->me)->get($this->url())->assertNotFound();
        // Held already, as far as the roll says.
        RollCall::create(['class_id' => $this->class->id, 'subject_id' => $this->subject->id, 'day' => '2027-01-03', 'starts_at' => '15:00', 'who' => 'x']);
        $this->move(['to' => '2027-01-05', 'at' => '10:00'])->assertNotFound();
        $this->assertSame(0, ClassMove::count());
    }

    public function test_what_is_in_the_way_is_said_once(): void
    {
        $two = Subject::create(['name' => 'গণিত', 'name_en' => 'Maths']);
        $this->lesson(1, '15:00', '16:00', ['subject_id' => $two->id]);
        $this->lesson(1, '16:00', '17:00', ['subject_id' => $two->id]);
        $this->move(['to' => '2027-01-04', 'at' => '15:30'])->assertSessionHasErrors('sure');
        $says = session('errors')->first('sure');
        $this->assertStringContainsString('Maths then, 3:00 PM to 4:00 PM.', $says);
        $this->assertStringContainsString('5:00 PM is free.', $says);
        $this->assertSame(0, ClassMove::count());
        $this->app()->get($this->url())->assertOk()->assertJsonPath('busy.2027-01-04.0.from', 15 * 60)->assertJsonPath('length', 60)->assertJsonPath('usual', ['day' => '2027-01-03', 'at' => 900])->assertJsonPath('days.0.note', 'routine')->assertJsonPath('days.7.taken', true);
        $this->flushHeaders()->move(['to' => '2027-01-04', 'at' => '15:30', 'sure' => 1])->assertSessionHas('ok');
        // The app hears it as a field of its own.
        $this->app()->postJson($this->url(), ['to' => '2027-01-04', 'at' => '16:30'])->assertUnprocessable()->assertJsonStructure(['errors' => ['sure']]);
    }

    public function test_a_holiday_keeps_it_away_only_where_it_was(): void
    {
        Holiday::create(['name' => 'ছুটি', 'name_en' => 'Foundation day', 'from_day' => '2027-01-03', 'to_day' => '2027-01-04']);
        $this->move(['to' => '2027-01-04', 'at' => '20:00'])->assertSessionHas('ok');
        $this->assertSame([['2027-01-03', '15:00', true], ['2027-01-04', '20:00', false]], $this->places());
        $this->as($this->teacher)->delete($this->url())->assertSessionHas('ok');
        $this->assertSame([['2027-01-03', '15:00', true]], $this->places());
        $this->assertSame(['off'], Notice::where('once', 'like', 'move-%')->pluck('kind')->all());
    }

    public function test_a_holiday_entered_later_calls_off_what_was_moved_to_it(): void
    {
        $this->move(['to' => '2027-01-04', 'at' => '20:00']);
        $this->travel(1)->minutes();
        Holiday::create(['name' => 'ছুটি', 'name_en' => 'Foundation day', 'from_day' => '2027-01-04', 'to_day' => '2027-01-04']);
        $this->assertSame([['2027-01-03', '15:00', true], ['2027-01-04', '20:00', true]], $this->places());
        $this->as($this->me)->get('/learn/routine')->assertOk()->assertSee('Foundation day');
        // Said again, it is held all the same.
        $this->travel(1)->minutes();
        $this->move(['to' => '2027-01-04', 'at' => '20:00'])->assertSessionHas('ok');
        $this->assertSame([['2027-01-03', '15:00', true], ['2027-01-04', '20:00', false]], $this->places());
    }

    public function test_put_back_when_its_usual_hour_is_over(): void
    {
        $this->move(['to' => '2027-01-03', 'at' => '21:00']);
        $this->travelTo(CarbonImmutable::parse('2027-01-03 17:00'));
        $this->as($this->teacher)->delete($this->url())->assertSessionHas('ok');
        $this->assertSame('off', Notice::sole()->kind);
        $this->assertSame(['Class cancelled: Psychology, Sunday, 3 January'], $this->words());
    }

    public function test_the_recording_is_added_where_it_was_held(): void
    {
        $this->move(['to' => '2027-01-05', 'at' => '10:00']);
        $this->travelTo(CarbonImmutable::parse('2027-01-05 12:00'));
        [$form, $of] = ["/learn/subjects/{$this->subject->id}/edit-recording?class={$this->class->id}&day=", ['link' => 'https://youtu.be/dQw4w9WgXcQ']];
        $this->setting('teachers_add', '1');
        $this->app()->as($this->teacher)->get('/learn')->assertOk()->assertJsonPath('recordings.0.to', ltrim($form, '/').'2027-01-05');
        $this->flushHeaders()->get($form.'2027-01-05')->assertOk()->assertSee('10:00 AM');
        $this->get($form.'2027-01-03')->assertNotFound();
        // One added without saying of which class finds it too.
        $this->staff()->post('/staff/lms/recordings/form', $of + ['subject_id' => $this->subject->id, 'batch_id' => $this->batch->id, 'day' => '2027-01-05'])->assertSessionHasNoErrors();
        $this->assertSame([$this->class->id, '10:00'], [Recording::sole()->class_id, Recording::sole()->starts_at]);
    }

    public function test_who_is_busy_goes_by_the_new_hour(): void
    {
        $two = $this->teacher(['phone' => '01700000001', 'name_en' => 'Second Teacher']);
        $maths = Subject::create(['name' => 'গণিত', 'name_en' => 'Maths']);
        $this->lesson(0, '21:00', '22:00', ['subject_id' => $maths->id, 'teacher_id' => $two->id, 'batch_id' => null]);
        $this->withUnencryptedCookie('staff_language', 'en');
        $form = "/staff/lms/routine/class/{$this->class->id}?day=2027-01-03";
        $this->staff()->get($form)->assertOk()->assertDontSee('has a class then');
        $this->move(['to' => '2027-01-03', 'at' => '21:00', 'sure' => 1])->assertSessionHas('ok');
        $this->staff()->get($form)->assertOk()->assertSee('has a class then');
    }

    public function test_the_roll_is_called_where_it_is_held(): void
    {
        $this->move(['to' => '2027-01-05', 'at' => '10:00']);
        $this->travelTo(CarbonImmutable::parse('2027-01-05 10:30'));
        $this->as($this->teacher)->get("/learn/attendance/{$this->class->id}/2027-01-03")->assertNotFound();
        $this->get("/learn/attendance/{$this->class->id}/2027-01-05")->assertOk();
        $this->post("/learn/attendance/{$this->class->id}/2027-01-05", ['state' => [$this->me->id => 'p']])->assertSessionHasNoErrors();
        $roll = RollCall::sole();
        $this->assertSame(['2027-01-05', '10:00'], [$roll->day->toDateString(), $roll->starts_at]);
        // From then on it stays there.
        $this->get($this->url())->assertNotFound();
        $this->staff()->get('/staff/lms/routine/moves')->assertOk()->assertDontSee('Put it back');
        $this->staff()->get('/staff/lms/teachers/report?month=2027-01')->assertOk();
    }

    public function test_phones_are_woken(): void
    {
        $sent = [];
        Http::fake(['https://accounts.test/functions/v1/app-api/*learn/wake' => function (Request $r) use (&$sent) {
            $sent[] = $r['phones'];

            return Http::response(['gone' => [self::PHONE]]);
        }]);
        $this->as($this->me)->withHeaders(['X-Phone' => self::PHONE])->getJson('/learn/news')->assertOk();
        $this->withHeaders(['X-Phone' => 'x'])->getJson('/learn/news')->assertOk();
        $this->assertSame([$this->me->id, null], [Phone::sole()->student_id, Phone::sole()->teacher_id]);
        $this->flushHeaders()->move(['to' => '2027-01-03', 'at' => '21:00'])->assertSessionHas('ok');
        $this->assertSame([[self::PHONE]], $sent);
        $this->assertSame(0, Phone::count());
        $this->as($this->me)->getJson('/learn/news?after=0')->assertJsonPath('news.0.url', url('/learn/routine?from=2027-01-03'));
        // Nothing of it hurts when the other side does not answer.
        Phone::create(['hash' => 'h', 'token' => self::PHONE, 'student_id' => $this->me->id]);
        Http::fake(['*' => Http::response([], 500)]);
        $this->move(['none' => 1])->assertSessionHas('ok');
    }

    public function test_the_office_sees_and_puts_back(): void
    {
        $this->move(['to' => '2027-01-05', 'at' => '20:00', 'why' => 'Work at college']);
        $move = ClassMove::sole();
        $this->withUnencryptedCookie('staff_language', 'en');
        $this->staff()->get('/staff/lms/routine/moves')->assertOk()->assertSee('Work at college')->assertSee('Tue, 5 Jan')->assertSee('5 classes in the routine')->assertSee('1 moved')->assertSee('Put it back');
        $this->get('/staff/lms/routine/moves?month=2026-12')->assertOk()->assertSee('No class is moved.');
        $this->get('/staff/lms/routine?from=2027-01-02')->assertOk()->assertSee('Moved to Tue')->assertSee('Moved from Sun');
        $this->get("/staff/lms/routine/class/{$this->class->id}?day=2027-01-03")->assertOk()->assertSee('Put it back');
        $this->app()->get('/staff/app/lms/moves')->assertOk()->assertJsonPath('rows.0.to', "staff/app/lms/moves/$move->id")->assertJsonPath('rows.1.tag', '1 moved');
        $this->get('/staff/app/lms/classes')->assertOk()->assertJsonPath('rows.0.tag', 'Moved')->assertJsonPath('rows.0.to', null);
        $this->get("/staff/app/lms/moves/$move->id")->assertOk()->assertJsonPath('drop.to', "staff/app/lms/moves/$move->id");
        $this->delete("/staff/app/lms/moves/$move->id")->assertOk();
        $this->assertSame(0, ClassMove::count());
        $this->assertSame(['The class is at its usual time again: Psychology, Sunday, 3 January, 3:00 PM'], $this->words());
        $this->assertSame($this->words(), $this->words('teacher_id'));

        $this->flushHeaders()->move(['to' => '2027-01-05', 'at' => '20:00']);
        $this->staff()->delete('/staff/lms/routine/moves/'.ClassMove::sole()->id)->assertSessionHas('ok');
        $this->assertSame(0, ClassMove::count());
    }

    /** The teacher held a class in its room on Tuesday night, and told nobody. */
    private function found(int $people = 2): MeetFind
    {
        config(['services.google' => ['id' => 'client', 'secret' => 'hush']]);
        GoogleAccount::create(['teacher_id' => $this->teacher->id, 'google_id' => 't1', 'name' => 'T', 'refresh_token' => 'lasting', 'access_token' => 'now', 'expires_at' => now()->addYear()]);
        GoogleAccount::create(['student_id' => $this->me->id, 'google_id' => 's1', 'name' => 'S']);
        Meet::create(['class_id' => $this->class->id, 'teacher_id' => $this->teacher->id, 'space' => 'spaces/one', 'link' => self::ROOM]);
        $at = fn ($clock) => CarbonImmutable::parse("2027-01-05 $clock")->utc()->format('Y-m-d\TH:i:s\Z');
        $time = ['startTime' => $at('20:02'), 'endTime' => $at('20:50')];
        Http::fake([
            'https://meet.googleapis.com/v2/conferenceRecords?*' => fn (Request $r) => Http::response(! str_contains($r->data()['filter'], 'start_time >= "2027-01-04T18') ? [] : ['conferenceRecords' => [['name' => 'conferenceRecords/r'] + $time]]),
            'https://meet.googleapis.com/v2/conferenceRecords/r/participants?*' => Http::response(['participants' => array_map(fn ($i) => ['name' => "conferenceRecords/r/participants/$i", 'signedinUser' => ['user' => 'users/'.['t1', 's1'][$i], 'displayName' => 'N'], 'earliestStartTime' => $at('20:02'), 'latestEndTime' => $at('20:50')], range(0, $people - 1))]),
            'https://meet.googleapis.com/v2/conferenceRecords/r/participants/*/participantSessions*' => Http::response(['participantSessions' => [$time]]),
            '*' => Http::response([]),
        ]);
        $this->travelTo(CarbonImmutable::parse('2027-01-05 21:30'));
        $this->artisan('learn:read-meets')->assertSuccessful();
        $this->artisan('learn:read-meets')->assertSuccessful();

        return $people > 1 ? MeetFind::sole() : new MeetFind;
    }

    public function test_a_class_held_on_another_day_is_asked_about(): void
    {
        $find = $this->found();
        $this->assertSame(['You held a class on another day. Which one was it? Psychology, Tuesday, 5 January'], $this->words('teacher_id'));
        $this->as($this->teacher)->get('/learn')->assertOk()->assertSee('You held a class on Tuesday. Which one was it?')->assertSee('8:02 PM to 8:50 PM, 2 people')->assertSee('The class of Sunday')->assertSee('An extra class')->assertSee('Not a class');
        $pick = "{$this->class->id}/2027-01-03";
        $this->app()->get('/learn')->assertJsonPath('asks.0.choices.0.pick', $pick)->assertJsonPath('ask.to', "learn/held/$find->id");
        $this->get("/learn/held/$find->id")->assertOk()->assertJsonPath('blocks.0.choices.0.pick', $pick);
        $this->flushHeaders()->as($this->me)->post("/learn/held/$find->id", ['pick' => $pick])->assertNotFound();
        $this->as($this->teacher)->post("/learn/held/$find->id", ['pick' => '9/2027-01-03'])->assertNotFound();
        $this->post("/learn/held/$find->id", ['pick' => $pick])->assertRedirect("/learn/attendance/{$this->class->id}/2027-01-05")->assertSessionHas('ok', 'The attendance is filled in from Google Meet.');
        $this->assertSame([['2027-01-03', '15:00', true], ['2027-01-05', '20:02', false]], $this->places());
        $this->assertSame('2027-01-05', RollCall::sole()->day->toDateString());
        $this->assertSame('p', DB::table('learn_roll_call_student')->value('state'));
        // The trainees were there: nothing is told.
        $this->assertSame([], array_filter($this->words(), fn ($w) => str_contains($w, 'moved')));
        $this->get('/learn')->assertDontSee('Which one was it?');
        $this->post("/learn/held/$find->id", ['pick' => 'extra'])->assertSessionHas('notice');
        $this->assertSame(1, ClassTime::count());
    }

    public function test_it_was_an_extra_class_or_none(): void
    {
        $find = $this->found();
        $this->as($this->teacher)->post("/learn/held/$find->id", ['pick' => 'none'])->assertRedirect('/learn')->assertSessionHas('ok');
        $this->get('/learn')->assertDontSee('Which one was it?');
        // Pressed by mistake: the notice still opens it.
        $this->post("/learn/held/$find->id", ['pick' => 'extra'])->assertSessionHas('ok');
        $extra = ClassTime::latest('id')->first();
        $this->assertSame(['2027-01-05', '20:02', '20:51', self::ROOM], [$extra->on_day->toDateString(), $extra->starts_at, $extra->ends_at, $extra->link]);
        $this->assertSame($extra->id, RollCall::sole()->class_id);
        $this->assertSame([['2027-01-03', '15:00', false], ['2027-01-05', '20:02', false]], $this->places());
    }

    public function test_someone_alone_in_the_room_is_no_class(): void
    {
        $this->found(1);
        $this->assertSame(0, MeetFind::count());
    }

    public function test_a_changed_routine_drops_what_does_not_fit(): void
    {
        $this->move(['to' => '2027-01-05', 'at' => '20:00']);
        $this->staff()->put("/staff/lms/routine/class/{$this->class->id}/move", ['day' => '2027-01-04', 'starts_at' => '15:00'])->assertSessionHasNoErrors();
        $this->assertSame(1, $this->class->refresh()->weekday);
        $this->assertSame(0, ClassMove::count());
        $this->assertCount(0, ClassMoves::month(CarbonImmutable::today()));
    }
}
