<?php

namespace Tests\Feature;

use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassOff;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Contact;
use App\Models\Learn\Leave;
use App\Models\Learn\RollCall;
use App\Models\Learn\RollChange;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Support\Overview;
use App\Support\Register;
use Carbon\CarbonImmutable;

/** The register, corrected roll calls, leaves, and the calls and notes of the office. */
class LearnCareTest extends LearnTestCase
{
    private const AJAX = ['X-Requested-With' => 'XMLHttpRequest'];

    private Batch $batch;

    private Student $me;

    private Student $mate;

    private Subject $subject;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2027-03-20 12:00');
        $this->batch = Batch::create(['course' => 'B.Ed', 'name' => '2026']);
        $this->me = $this->trainee(['batch_id' => $this->batch->id]);
        $this->mate = $this->trainee(['batch_id' => $this->batch->id, 'ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002', 'name' => 'Second Trainee']);
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology', 'is_published' => true]);
    }

    private function roll(string $day, string $me, string $mate, array $of = []): RollCall
    {
        $call = RollCall::create($of + ['subject_id' => $this->subject->id, 'day' => $day, 'starts_at' => '09:30', 'who' => 'Sample Teacher']);
        $call->students()->attach([$this->me->id => ['state' => $me], $this->mate->id => ['state' => $mate]]);

        return $call;
    }

    public function test_an_approved_leave_does_not_lower_the_attendance(): void
    {
        $class = ClassTime::create(['subject_id' => $this->subject->id, 'batch_id' => $this->batch->id, 'weekday' => today()->dayOfWeek, 'starts_at' => '09:30', 'ends_at' => '10:20']);
        $this->roll('2027-03-20', 'a', 'a', ['class_id' => $class->id]);
        $this->roll('2027-03-18', 'a', 'p');
        $this->roll('2027-03-17', 'p', 'p');
        $url = '/staff/lms/leaves/form';
        $this->staff()->get($url, self::AJAX)->assertOk()->assertSee('Second Trainee');
        $this->staff()->post($url, ['student_id' => $this->me->id, 'from_day' => '2027-03-20', 'to_day' => '2027-03-19', 'why' => 'Ill'])->assertSessionHasErrors('to_day');
        $this->staff()->post($url, ['student_id' => $this->me->id, 'from_day' => '2027-03-20'])->assertSessionHasErrors('why');
        $this->staff()->post($url, ['student_id' => $this->me->id, 'from_day' => '2027-03-20', 'to_day' => '', 'why' => 'Secret illness'])->assertSessionHas('ok');
        $leave = Leave::sole();
        $this->assertSame(['2027-03-20', 'নমুনা স্টাফ'], [$leave->to_day->toDateString(), $leave->who]);

        $sums = RollCall::sums('student_id', fn ($q) => $q);
        $this->assertEquals((object) ['here' => 1, 'late' => 0, 'absent' => 1, 'leave' => 1, 'all' => 2, 'percent' => 50], $sums[$this->me->id]);
        $this->assertSame([67, 3], [$sums[$this->mate->id]->percent, $sums[$this->mate->id]->all]);
        $this->assertSame(60, Overview::attendance()->now);

        $page = $this->staff()->get('/staff/lms/attendance')->assertOk()->assertSee('Secret illness');
        $this->assertSame('v', $page->viewData('cells')[$this->me->id]['2027-03-20'][0]);
        $this->staff()->get('/staff/lms/trainees')->assertOk()->assertSee('২০ মার্চ পর্যন্ত ছুটিতে');
        $this->as($this->me)->get('/learn/attendance')->assertOk()->assertSee('Here in 1 of 2 classes, on leave once')->assertDontSee('20 March')->assertDontSee('Secret illness');
        $this->get('/learn')->assertOk()->assertSee('On leave');
        $this->getJson('/learn/attendance')->assertOk()->assertJsonPath('subjects.0.part', 50)->assertDontSee('Secret illness');

        // A longer leave takes in the other day too, and without it both count again.
        $this->staff()->get("$url/$leave->id", self::AJAX)->assertOk()->assertSee('Secret illness');
        $this->staff()->post("$url/$leave->id", ['student_id' => $this->me->id, 'from_day' => '2027-03-17', 'to_day' => '2027-03-20', 'why' => 'Ill'])->assertSessionHas('ok');
        $this->assertSame(100, RollCall::sums('student_id', fn ($q) => $q)[$this->me->id]->percent);
        $this->staff()->delete("/staff/lms/leaves/$leave->id")->assertSessionHas('ok');
        $this->assertSame(33, RollCall::sums('student_id', fn ($q) => $q)[$this->me->id]->percent);

        // Only leave and nothing else: there is no rate.
        Leave::create(['student_id' => $this->me->id, 'from_day' => '2027-03-01', 'to_day' => '2027-03-31', 'why' => 'x', 'who' => 'x']);
        RollCall::whereDate('day', '2027-03-17')->delete();
        $this->assertSame([$this->mate->id], RollCall::sums('student_id', fn ($q) => $q)->keys()->all());
        $this->as($this->me)->get('/learn/attendance')->assertOk();
        $this->staff()->get('/staff/lms/attendance')->assertOk();
    }

    public function test_a_teacher_sees_who_has_leave(): void
    {
        $teacher = $this->teacher();
        $this->subject->teachers()->attach($teacher);
        $class = ClassTime::create(['subject_id' => $this->subject->id, 'batch_id' => $this->batch->id, 'weekday' => today()->dayOfWeek, 'starts_at' => '09:30', 'ends_at' => '10:20']);
        Leave::create(['student_id' => $this->mate->id, 'from_day' => today(), 'to_day' => today(), 'why' => 'Secret illness', 'who' => 'x']);
        $page = $this->as($teacher)->get("/learn/attendance/$class->id/2027-03-20")->assertOk()->assertSee('On leave')->assertDontSee('Secret illness');
        $this->assertSame([$this->mate->id => 'a'], $page->viewData('was')->all());
        $this->getJson("/learn/attendance/$class->id/2027-03-20")->assertOk()->assertJsonPath('students.0.state', 'p')->assertJsonPath('students.1.state', 'a');
    }

    public function test_the_office_corrects_a_roll_call(): void
    {
        $call = $this->roll('2027-03-18', 'a', 'p');
        $url = "/staff/lms/attendance/$call->id";
        $was = [$this->me->id => 'a', $this->mate->id => 'p'];
        $this->staff()->get("$url?fix=1", self::AJAX)->assertOk()->assertSee('Second Trainee')->assertDontSee('<html', false);
        $this->staff()->put($url, ['state' => [$this->me->id => 'p'] + $was, 'was' => $was])->assertSessionHasErrors('why');
        $this->staff()->put($url, ['state' => [$this->me->id => 'x'] + $was, 'was' => $was, 'why' => 'Mistake'])->assertSessionHasErrors("state.{$this->me->id}");
        $this->staff()->put($url, ['state' => $was, 'was' => $was, 'why' => 'Mistake'])->assertSessionHas('notice');
        // The teacher has marked the mate late since the form was opened: that stays.
        $call->students()->updateExistingPivot($this->mate->id, ['state' => 'l']);
        $this->staff()->put($url, ['state' => [$this->me->id => 'p'] + $was, 'was' => $was, 'why' => 'Marked by mistake'])->assertSessionHas('ok');
        $this->assertSame(['p', 'l'], $call->students()->orderBy('code')->pluck('state')->all());
        $change = RollChange::sole();
        $this->assertSame(['a', 'p', 'Marked by mistake', 'নমুনা স্টাফ', $this->me->id], [$change->was, $change->now, $change->why, $change->who, $change->student_id]);
        $this->staff()->get($url, self::AJAX)->assertOk()->assertSee('Marked by mistake');
        $this->assertSame(1, Activity::where('action', 'changed')->count());
        $this->flushSession()->put($url, [])->assertRedirect('/staff/login');
    }

    public function test_calls_and_notes_are_for_staff_only(): void
    {
        $url = "/staff/lms/trainees/{$this->me->id}/contacts";
        $this->staff()->post($url, ['kind' => 'call', 'spoke' => 'trainee'])->assertSessionHasErrors('body');
        $this->staff()->post($url, ['kind' => 'call', 'spoke' => 'none', 'again_on' => '2027-03-19'])->assertSessionHasErrors('again_on');
        $this->staff()->post($url, ['kind' => 'note', 'body' => ''])->assertSessionHasErrors('body');
        $this->staff()->post($url, ['kind' => 'call', 'spoke' => 'none', 'again_on' => '2027-03-22'])->assertSessionHas('ok');
        $this->staff()->post($url, ['kind' => 'note', 'spoke' => 'home', 'again_on' => '2027-01-01', 'body' => 'Private words'])->assertSessionHas('ok');
        $this->assertSame(['note', null, null], [($note = Contact::latest('id')->first())->kind, $note->spoke, $note->again_on]);
        $again = fn () => $this->staff()->get('/staff/lms/trainees?show=again')->assertOk()->viewData('counts')['again'];
        $this->assertSame(0, $again());
        $this->travelTo('2027-03-23 09:00');
        $this->assertSame(1, $again());
        $this->staff()->get('/staff/lms')->assertOk()->assertSee('জনকে আবার ফোন করতে হবে');
        $this->staff()->get("/staff/lms/trainees/{$this->me->id}?tab=care", self::AJAX)->assertOk()->assertSee('Private words')->assertSee('কেউ ধরেননি');
        $this->staff()->get('/staff/lms/trainees?excel=1')->assertOk()->assertDownload();
        // A new call settles the one before it.
        $this->staff()->post($url, ['kind' => 'call', 'spoke' => 'home', 'body' => 'Comes tomorrow'])->assertSessionHas('ok');
        $this->assertSame(0, $again());

        foreach (['/learn', '/learn/attendance', '/learn/notices'] as $page) {
            $this->as($this->me)->get($page)->assertDontSee('Private words')->assertDontSee('Comes tomorrow');
            $this->getJson($page)->assertDontSee('Private words');
        }
        $this->staff()->delete("/staff/lms/contacts/$note->id")->assertSessionHas('ok');
        $this->assertSame(2, Contact::count());
        $this->flushSession()->post($url, [])->assertRedirect('/staff/login');
    }

    public function test_the_register_of_a_month(): void
    {
        $month = CarbonImmutable::parse('2027-03-01');
        $class = ClassTime::create(['subject_id' => $this->subject->id, 'batch_id' => $this->batch->id, 'weekday' => 1, 'starts_at' => '09:30', 'ends_at' => '10:20', 'created_at' => '2027-01-01']);
        ClassOff::create(['class_id' => $class->id, 'day' => '2027-03-08', 'why' => 'Sports day']);
        $this->roll('2027-03-01', 'p', 'a', ['class_id' => $class->id]);
        $this->roll('2027-03-02', 'l', 'a');
        $this->roll('2027-03-02', 'p', 'a', ['starts_at' => '11:00']);
        Leave::create(['student_id' => $this->mate->id, 'from_day' => '2027-03-01', 'to_day' => '2027-03-01', 'why' => 'x', 'who' => 'x']);
        // Another batch's class of the subject has no place in it.
        $other = $this->trainee(['ittc_id' => '33333333-3333-4333-8333-333333333333', 'code' => 'ITTC-0003', 'name' => 'Other Batch', 'batch_id' => Batch::create(['course' => 'M.Ed', 'name' => '2026'])->id]);
        RollCall::create(['subject_id' => $this->subject->id, 'day' => '2027-03-03', 'starts_at' => '09:30', 'who' => 'x'])->students()->attach($other->id, ['state' => 'p']);

        $all = Register::of($this->batch, $this->subject, $month, true, false);
        $this->assertCount(32, $all->columns); // two classes on the second
        $this->assertSame('Sports day', $all->columns->first(fn ($c) => $c->day->day === 8)->off);
        $this->assertSame(['p', 'l', 'p'], $all->rows[0]->was->take(3)->all());
        $this->assertSame([3, 1, 0, 0, 100], [$all->rows[0]->here, $all->rows[0]->late, $all->rows[0]->absent, $all->rows[0]->leave, $all->rows[0]->percent]);
        $this->assertSame([0, 2, 1, 0], [$all->rows[1]->here, $all->rows[1]->absent, $all->rows[1]->leave, $all->rows[1]->percent]);
        $this->assertCount(2, $all->rows);
        $days = fn (bool $fill) => Register::of($this->batch, $this->subject, $month, $fill, true)->columns->map(fn ($c) => $c->day->day)->all();
        $this->assertSame([1, 2, 2, 15, 22, 29], $days(true));
        $this->assertSame([1, 15, 22, 29], $days(false));

        $url = "/staff/lms/attendance/register?batch={$this->batch->id}&subject={$this->subject->id}&month=2027-03";
        $this->staff()->get($url)->assertOk()->assertSee('Attendance register')->assertSee('Class teacher')->assertSee('Second Trainee')->assertDontSee('Other Batch');
        $this->staff()->put('/staff/lms/results/register', ['lang' => 'bn', 'only' => 1, 'signs' => ['শ্রেণি শিক্ষক']])->assertSessionHas('ok');
        $this->staff()->get($url)->assertOk()->assertSee('হাজিরা খাতা')->assertDontSee('is-p', false);
        $this->staff()->get("/staff/lms/attendance/register/excel?batch={$this->batch->id}&subject={$this->subject->id}&month=2027-03")->assertOk()->assertDownload();
        $this->staff()->get('/staff/lms/attendance/register?month[]=x')->assertOk();
        $this->staff()->get('/staff/lms/attendance/register?month=2020-01&batch=99999')->assertOk();
        Student::query()->delete();
        $this->staff()->get('/staff/lms/attendance/register')->assertOk();
    }
}
