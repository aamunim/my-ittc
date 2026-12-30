<?php

namespace Tests\Feature;

use App\Models\Learn\Batch;
use App\Models\Learn\ClassCover;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Holiday;
use App\Models\Learn\Notice;
use App\Models\Learn\Question;
use App\Models\Learn\RollCall;
use App\Models\Learn\School;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Teacher;
use App\Support\TeacherWork;
use Carbon\CarbonImmutable;

/** Stand-ins, handing over, holidays, the routine on paper, the work report and teachers from Excel. */
class LearnDutyTest extends LearnTestCase
{
    private Teacher $own;

    private Teacher $other;

    private Subject $subject;

    private ClassTime $class;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2027-01-05 10:15:00'); // a Tuesday
        $this->own = $this->teacher();
        $this->other = $this->teacher(['name' => 'অন্য শিক্ষক', 'name_en' => 'Other Teacher', 'phone' => '01700000001']);
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology', 'is_published' => true]);
        $this->subject->teachers()->attach($this->own);
        $this->class = ClassTime::create(['subject_id' => $this->subject->id, 'weekday' => 2, 'starts_at' => '10:00', 'ends_at' => '11:00', 'room' => '204']);
    }

    public function test_a_class_or_a_working_day_that_comes_back_is_told_too(): void
    {
        $me = $this->trainee();
        $kinds = fn () => Notice::of($me)->orderBy('id')->pluck('kind')->all();
        $off = "/staff/lms/routine/class/{$this->class->id}/off";
        $this->staff()->post($off, ['day' => '2027-01-12']);
        $this->staff()->post($off, ['day' => '2027-01-12', 'back' => 1]);
        $this->staff()->post($off, ['day' => '2027-01-12', 'back' => 1]);
        $this->assertSame(['held'], $kinds());
        $this->assertSame(['held'], Notice::of($this->own)->pluck('kind')->all());
        $this->as($me)->get('/learn/notices')->assertSee('The class will be held after all: Psychology')->assertDontSee('Class cancelled');
        $this->staff()->post($off, ['day' => '2027-01-12']);
        $this->assertSame(['off'], $kinds());
        // A day that is over is nobody's news, and on a holiday it stays off.
        $this->staff()->post($off, ['day' => '2026-12-29']);
        $this->staff()->post($off, ['day' => '2026-12-29', 'back' => 1]);
        $this->assertSame(['off'], $kinds());
        $this->staff()->post('/staff/lms/routine/holiday', ['from_day' => '2027-01-12', 'name_en' => 'Fog']);
        $this->staff()->post($off, ['day' => '2027-01-12', 'back' => 1]);
        $this->assertSame(['off', 'holiday'], $kinds());

        $this->staff()->delete('/staff/lms/routine/holiday/'.Holiday::sole()->id);
        $this->assertSame(['off', 'workday'], $kinds());
        $this->as($me)->get('/learn/notices')->assertSee('Not a holiday any more, the classes will be held: Fog');
    }

    public function test_another_teacher_takes_a_class_on_one_day(): void
    {
        $me = $this->trainee(['batch_id' => Batch::named('B.Ed', '2026')->id]);
        $cover = "/staff/lms/routine/class/{$this->class->id}/cover";
        $this->staff()->post($cover, ['day' => '2027-01-06', 'teacher_id' => $this->other->id])->assertSessionHas('notice');
        $this->staff()->post($cover, ['day' => '2027-01-05', 'teacher_id' => $this->own->id])->assertSessionHas('ok');
        $this->assertSame(0, ClassCover::count());
        $this->staff()->post($cover, ['day' => '2027-01-05', 'teacher_id' => $this->other->id])->assertSessionHas('ok');
        $this->staff()->post($cover, ['day' => '2027-01-05', 'teacher_id' => $this->other->id])->assertSessionHas('ok');
        $this->assertSame(['cover', 'covered'], Notice::orderBy('id')->pluck('kind')->all());

        // The class leaves one teacher's day for the other's, for that day alone.
        $this->as($this->own)->get('/learn')->assertOk()->assertViewHas('classes', fn ($c) => $c->isEmpty());
        $this->get('/learn/routine?from=2027-01-12')->assertSee('Psychology');
        $this->post("/learn/attendance/{$this->class->id}/2027-01-05", [])->assertNotFound();
        $this->as($this->other)->get('/learn')->assertSee('Psychology')->assertSee('In place of Sample Teacher');
        $this->get('/learn/routine?from=2027-01-12')->assertDontSee('Psychology');
        $this->get("/learn/attendance/{$this->class->id}/2027-01-05")->assertOk();
        $this->post("/learn/attendance/{$this->class->id}/2027-01-05", ['state' => [$me->id => 'p']])->assertSessionHasNoErrors();
        $this->assertSame(1, RollCall::count());
        $this->as($me)->get('/learn')->assertSee('Other Teacher');
        $this->staff()->get('/staff/lms/routine')->assertSee('নমুনা শিক্ষক-এর বদলে');
        $this->staff()->get("/staff/lms/routine/class/{$this->class->id}?day=2027-01-05")->assertOk()->assertSee('এই দিন কে নেবেন');
        $this->staff()->get("/staff/lms/teachers/{$this->other->id}")->assertOk()->assertSee('হাতবদল হওয়া ক্লাস');

        // Called off, it is the stand-in who is told.
        $this->staff()->post("/staff/lms/routine/class/{$this->class->id}/off", ['day' => '2027-01-05']);
        $this->assertSame([$this->other->id], Notice::where('kind', 'off')->whereNotNull('teacher_id')->pluck('teacher_id')->all());
        $this->staff()->post("/staff/lms/routine/class/{$this->class->id}", ['subject_id' => $this->subject->id, 'every' => 'week', 'weekday' => 3, 'starts_at' => '10:00', 'ends_at' => '11:00']);
        $this->assertSame(0, ClassCover::count());
    }

    public function test_a_day_away(): void
    {
        $second = ClassTime::create(['subject_id' => $this->subject->id, 'weekday' => 2, 'starts_at' => '12:00', 'ends_at' => '13:00']);
        ClassTime::create(['subject_id' => Subject::create(['name' => 'অন্য'])->id, 'teacher_id' => $this->other->id, 'weekday' => 2, 'starts_at' => '10:30', 'ends_at' => '11:30']);
        $away = "/staff/lms/teachers/{$this->own->id}/away";
        // The next day with a class is there at once, and who is not free then is marked.
        $page = $this->staff()->get($away)->assertOk()->assertSee('তখন তাঁর ক্লাস আছে');
        $this->assertSame('2027-01-12', $page->viewData('day')->toDateString());
        $this->assertSame([[$this->other->id], []], $page->viewData('classes')->map->busy->all());
        $this->staff()->post($away, ['day' => '2027-01-12', 'do' => [$this->class->id => (string) $this->other->id, $second->id => 'off'], 'why' => 'Training'])->assertSessionHas('ok');
        $this->assertSame([$this->class->id], ClassCover::pluck('class_id')->all());
        $this->assertSame('Training', $second->offs()->sole()->why);
        $this->staff()->post($away, ['day' => '2027-01-12', 'do' => [$this->class->id => 'own']]);
        $this->assertSame(0, ClassCover::count());
        $this->assertSame(1, Notice::where('kind', 'uncover')->count());
        // Not a class of someone else.
        $this->staff()->post("/staff/lms/teachers/{$this->other->id}/away", ['day' => '2027-01-12', 'do' => [$this->class->id => 'off']]);
        $this->assertSame(0, $this->class->offs()->count());
    }

    public function test_duties_go_to_another_teacher(): void
    {
        $school = School::create(['name' => 'নমুনা বিদ্যালয়', 'teacher_id' => $this->own->id]);
        $this->class->update(['teacher_id' => $this->own->id]);
        $held = ClassTime::create(['subject_id' => $this->subject->id, 'teacher_id' => $this->own->id, 'on_day' => '2026-12-01', 'starts_at' => '10:00', 'ends_at' => '11:00']);
        $hand = "/staff/lms/teachers/{$this->own->id}/hand-over";
        $this->staff()->get($hand)->assertOk()->assertSee('মনোবিজ্ঞান')->assertSee('রুটিনে ১টি ক্লাস')->assertSee('নমুনা বিদ্যালয়');
        $this->staff()->post($hand, ['to' => $this->own->id, 'subjects' => [$this->subject->id]])->assertSessionHasErrors('to');
        $this->staff()->post($hand, ['to' => $this->other->id])->assertSessionHasErrors('subjects');
        $stood = ClassTime::create(['subject_id' => Subject::create(['name' => 'অন্য বিষয়'])->id, 'weekday' => 4, 'starts_at' => '10:00', 'ends_at' => '11:00']);
        ClassCover::create(['class_id' => $stood->id, 'day' => '2027-01-07', 'teacher_id' => $this->own->id]);
        $this->staff()->post($hand, ['to' => $this->other->id, 'subjects' => [$this->subject->id], 'schools' => [$school->id], 'stop' => 1])->assertSessionHas('ok');
        $this->assertSame([$this->other->id], $this->subject->teachers()->pluck('learn_teachers.id')->all());
        $this->assertSame([$this->other->id, $this->other->id, $this->own->id, false], [$this->class->refresh()->teacher_id, $school->refresh()->teacher_id, $held->refresh()->teacher_id, $this->own->refresh()->is_active]);
        $this->assertSame([$this->other->id], ClassCover::pluck('teacher_id')->all());
        $this->as($this->other)->get('/learn/notices')->assertOk()->assertSee('You have a new subject or class: Psychology')->assertSee('You observe Practice Teaching at');
    }

    public function test_a_stand_in_who_takes_over_stands_in_for_nobody(): void
    {
        ClassCover::put($this->class, CarbonImmutable::parse('2027-01-05'), $this->other);
        ClassCover::put($this->class, CarbonImmutable::parse('2027-01-12'), $this->other);
        $this->travelTo('2027-01-06 10:00:00');
        $this->staff()->post("/staff/lms/teachers/{$this->own->id}/hand-over", ['to' => $this->other->id, 'subjects' => [$this->subject->id]])->assertSessionHas('ok');
        // The day that has gone by was for someone else, and stays so.
        $this->assertSame(['2027-01-05'], ClassCover::get()->map(fn ($c) => $c->day->toDateString())->all());
        $this->as($this->other)->get('/learn/routine?from=2027-01-12')->assertSee('Psychology')->assertDontSee('In place of');

        // Named for the class in the routine, or for the subject: the same.
        $save = ['subject_id' => $this->subject->id, 'every' => 'week', 'weekday' => 2, 'starts_at' => '10:00', 'ends_at' => '11:00'];
        ClassCover::put($this->class->fresh(), CarbonImmutable::parse('2027-01-12'), $this->own);
        $this->staff()->post("/staff/lms/routine/class/{$this->class->id}", $save + ['teacher_id' => $this->own->id])->assertSessionHas('ok');
        $this->assertSame(1, ClassCover::count());
        ClassCover::put($this->class->fresh(), CarbonImmutable::parse('2027-01-12'), $this->other);
        $this->staff()->post("/staff/lms/routine/class/{$this->class->id}", $save + ['teacher_id' => null])->assertSessionHas('ok');
        $this->assertSame(1, ClassCover::count());

        // One of two teachers, named for a day, stays named.
        $this->subject->teachers()->attach($this->own);
        ClassCover::put($this->class->fresh(), CarbonImmutable::parse('2027-01-12'), $this->own);
        $this->staff()->post("/staff/lms/routine/class/{$this->class->id}", $save + ['teacher_id' => null])->assertSessionHas('ok');
        $this->assertSame(2, ClassCover::count());
    }

    public function test_holidays_of_the_year(): void
    {
        $me = $this->trainee(['batch_id' => Batch::named('B.Ed', '2026')->id]);
        $holiday = '/staff/lms/routine/holiday';
        $this->staff()->get($holiday)->assertOk()->assertSee('এখনো কোনো ছুটি লেখা হয়নি।');
        $this->staff()->post($holiday, ['from_day' => '2027-01-12', 'to_day' => '2027-01-10', 'name' => 'x'])->assertSessionHasErrors('to_day');
        $this->staff()->post($holiday, ['from_day' => '2027-01-12'])->assertSessionHasErrors('name');
        $this->staff()->post($holiday, ['from_day' => '2027-01-11', 'to_day' => '2027-01-13', 'name' => 'শীতের ছুটি', 'name_en' => 'Winter holiday'])->assertSessionHas('ok');
        $this->staff()->post($holiday, ['from_day' => '2027-01-11', 'to_day' => '2027-01-13', 'name' => 'আবার'])->assertSessionHas('notice');
        $this->assertSame([1, 2], [Notice::where('kind', 'holiday')->whereNotNull('student_id')->count(), Notice::where('kind', 'holiday')->whereNotNull('teacher_id')->count()]);
        ClassTime::create(['subject_id' => $this->subject->id, 'on_day' => '2027-01-12', 'starts_at' => '15:00', 'ends_at' => '16:00', 'room' => 'Extra']);
        $days = ClassTime::days(ClassTime::query(), CarbonImmutable::parse('2027-01-12'), 1)->first();
        $this->assertSame([true, false], $days->map(fn ($c) => (bool) $c->off)->all());
        $this->as($me)->get('/learn/routine?from=2027-01-12')->assertOk()->assertSee('Winter holiday')->assertSee('Cancelled')->assertSee('Holidays ahead');
        $this->get('/learn/notices')->assertSee('Holiday: Winter holiday');
        $this->staff()->get('/staff/lms/routine?from=2027-01-12')->assertSee('শীতের ছুটি')->assertSee('রুটিনের ক্লাস হবে না।');
        $this->staff()->get("/staff/lms/routine/class/{$this->class->id}?day=2027-01-12")->assertSee('এদিন ছুটি');

        $this->staff()->post($holiday, ['many' => "21/2/2027 Language Day\n\n১০/৩/২০২৭ - ১৫/৩/২০২৭ ঈদের ছুটি ২০২৭\n2027-03-26 to 2027-03-26, স্বাধীনতা দিবস"])->assertSessionHasNoErrors();
        $this->assertSame([['2027-02-21', '2027-02-21', null, 'Language Day'], ['2027-03-10', '2027-03-15', 'ঈদের ছুটি ২০২৭', null], ['2027-03-26', '2027-03-26', 'স্বাধীনতা দিবস', null]],
            Holiday::where('id', '>', 1)->orderBy('id')->get()->map(fn ($h) => [$h->from_day->toDateString(), $h->to_day->toDateString(), $h->name, $h->name_en])->all());
        // The far ones are told when they are near.
        $this->assertSame(3, Notice::where('kind', 'holiday')->count());
        $this->travelTo('2027-02-15 09:00:00');
        $this->as($me)->get('/learn')->assertOk();
        $this->get('/learn')->assertOk();
        $this->assertSame(6, Notice::where('kind', 'holiday')->count());
        $this->travelTo('2027-01-05 10:15:00');
        foreach (['31/2/2027 x', 'Eid', '21/2/2027'] as $line) {
            $this->staff()->post($holiday, ['many' => $line])->assertSessionHasErrors('many');
        }
        $this->staff()->delete("$holiday/1")->assertSessionHas('ok');
        $this->assertNull(ClassTime::days(ClassTime::query(), CarbonImmutable::parse('2027-01-12'), 1)->first()->first()->off);
    }

    public function test_the_routine_of_a_teacher_or_a_room_and_on_paper(): void
    {
        $else = ClassTime::create(['subject_id' => Subject::create(['name' => 'ইতিহাস', 'name_en' => 'History'])->id, 'teacher_id' => $this->other->id, 'weekday' => 3, 'starts_at' => '09:00', 'ends_at' => '10:00', 'room' => 'Lab ']);
        $seen = fn (string $of) => $this->staff()->get("/staff/lms/routine?of=$of")->assertOk()->viewData('days')->flatten(1)->pluck('id')->all();
        $this->assertSame([$this->class->id], $seen("t{$this->own->id}"));
        $this->assertSame([$else->id], $seen("t{$this->other->id}"));
        $this->assertSame([$else->id], $seen('rlab'));
        $this->assertSame([$this->class->id, $else->id], $seen(''));
        $this->staff()->get('/staff/lms/routine/print?of=rlab')->assertOk()->assertSee('History')->assertDontSee('Psychology')->assertSee('Room Lab');
        $this->staff()->get("/staff/lms/routine/print?lang=bn&of=t{$this->own->id}")->assertSee('মনোবিজ্ঞান')->assertSee('কক্ষ ২০৪');
        $this->staff()->get('/staff/lms/routine/print?of=t999')->assertOk();
    }

    public function test_what_each_teacher_did_in_a_month(): void
    {
        $this->travelTo('2027-01-20 12:00:00');
        $me = $this->trainee();
        ClassTime::query()->update(['created_at' => '2026-12-01']);
        RollCall::create(['class_id' => $this->class->id, 'subject_id' => $this->subject->id, 'day' => '2027-01-05', 'starts_at' => '10:00', 'who' => 'x']);
        ClassCover::create(['class_id' => $this->class->id, 'day' => '2027-01-12', 'teacher_id' => $this->other->id]);
        $task = Task::create(['subject_id' => $this->subject->id, 'title' => 'x', 'due_on' => today(), 'rubric' => [['সব', 10]]]);
        $task->papers()->create(['student_id' => $me->id, 'teacher_id' => $this->own->id, 'first_at' => '2027-01-02', 'sent_at' => '2027-01-02', 'published_at' => '2027-01-05']);
        $question = Question::create(['subject_id' => $this->subject->id, 'student_id' => $me->id, 'body' => '?', 'created_at' => now()->subHours(5)]);
        $question->answers()->create(['teacher_id' => $this->own->id, 'body' => '!']);
        $rows = TeacherWork::of(CarbonImmutable::parse('2027-01-01'))->keyBy('id');
        $of = fn ($t) => array_map(fn ($key) => $rows[$t->id]->$key, ['held', 'called', 'covered', 'away', 'marked', 'days', 'answers', 'hours']);
        // The 5th and 19th are the teacher's own, the 12th is the other's.
        $this->assertSame([2, 1, 0, 1, 1, 3.0, 1, 5], $of($this->own));
        $this->assertSame([1, 0, 1, 0, 0, null, 0, null], $of($this->other));
        $this->staff()->get('/staff/lms/teachers/report?month=2027-01')->assertOk()->assertSee('Sample Teacher')->assertSee('Rolls called');
        $this->staff()->get('/staff/lms/teachers/report/excel?month=2027-01')->assertOk()->assertDownload();
        $this->staff()->get('/staff/lms/teachers/report?month=x')->assertOk();
    }

    public function test_teachers_come_from_excel(): void
    {
        $page = $this->staff()->post('/staff/lms/teachers/import', ['text' => "নাম\tনাম (ইংরেজি)\tমোবাইল নম্বর\tবিষয়\nনতুন একজন\tSomeone New\t1711111111\tPsychology, নেই এমন\nআছেন\t\t01700000000\t\nভুল\t\t123\t"])->assertOk()
            ->assertSee('Someone New')->assertSee('নেই এমন')->assertSee('ভুল: মোবাইল নম্বর ঠিক নেই');
        $read = $page->viewData('read');
        $this->assertSame([1, 1, 1, '01711111111', [$this->subject->id]], [count($read->new), $read->twice, count($read->wrong), $read->new[0]['phone'], $read->new[0]['subjects']]);
        $this->staff()->put('/staff/lms/teachers/import', ['teachers' => json_encode([...$read->new, ['name' => 'x', 'phone' => 'bad'], ['name' => 'আবার', 'phone' => '01700000000']])])->assertRedirect('/staff/lms/teachers');
        $new = Teacher::where('phone', '01711111111')->sole();
        $this->assertSame([3, 'Someone New', true, 1], [Teacher::count(), $new->name_en, (bool) $new->must_change, $new->subjects()->count()]);
        $this->get('/staff/lms/teachers')->assertOk()->assertSee('নতুন একজন')->assertSee('wa.me/8801711111111', false);
        $this->get('/staff/lms/teachers')->assertDontSee('wa.me', false);
        $this->staff()->post('/staff/lms/teachers/import', ['text' => "a\tb\n1\t2"])->assertSessionHasErrors('file');
        $this->staff()->get('/staff/lms/teachers/import/empty')->assertDownload();
    }
}
