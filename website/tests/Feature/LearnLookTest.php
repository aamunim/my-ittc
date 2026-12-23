<?php

namespace Tests\Feature;

use App\Models\Learn\Attempt;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Chapter;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Lesson;
use App\Models\Learn\Paper;
use App\Models\Learn\Progress;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Support\Visits;
use Illuminate\Support\Carbon;

/** What the first pages of the LMS show, and the pillars that fill. */
class LearnLookTest extends LearnTestCase
{
    private Student $me;

    private Subject $subject;

    /** @var list<Lesson> */
    private array $lessons = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2027-01-05 10:20'); // a Tuesday
        $this->me = $this->trainee();
        $this->subject = Subject::create(['name' => 'Psychology', 'name_en' => 'Psychology']);
        foreach (['One', 'Two', 'Three'] as $i => $name) {
            $chapter = Chapter::create(['subject_id' => $this->subject->id, 'title' => $name, 'title_en' => $name, 'position' => $i]);
            foreach ([1, 2] as $n) {
                $this->lessons[] = Lesson::create(['chapter_id' => $chapter->id, 'title' => "$name $n", 'title_en' => "$name $n", 'kind' => 'text', 'body' => 'x', 'position' => $n, 'is_published' => true, 'opens_on' => $name === 'Three' ? today()->addDay() : null]);
            }
        }
    }

    public function test_a_pillar_for_each_chapter(): void
    {
        foreach ([0, 1, 2] as $i) {
            Progress::create(['student_id' => $this->me->id, 'lesson_id' => $this->lessons[$i]->id, 'opened_at' => now(), 'done_at' => now()->subDays(2)]);
        }
        $mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002']);
        $got = Subject::progress($this->me, collect([$this->subject]))[$this->subject->id];
        $this->assertSame([75, [100, 50, 0]], [$got->share, $got->parts]);
        $this->assertSame([0, [0, 0, 0]], array_values((array) Subject::progress($mate, collect([$this->subject]))[$this->subject->id]));

        $this->as($this->me)->get('/learn')->assertOk()->assertSee('75% done')->assertSee('Two 2')
            ->assertViewHas('week', fn ($w) => array_map(fn ($d) => $d[1], $w) === [false, true, false, true, false, false, false]);
        $page = $this->get("/learn/subjects/{$this->subject->id}")->assertOk()->assertSee('2 lessons, finished', false)->assertSee('1 finished');
        // Only the chapter to go on with is open.
        $this->assertSame(1, preg_match_all('/<details[^>]*\sopen/', $page->content()));
        $this->get("/learn/subjects/lesson/{$this->lessons[2]->id}")->assertOk()->assertSee('Next lesson')->assertSee('Two 2');
    }

    public function test_a_wrong_answer_leads_back_to_its_lesson(): void
    {
        $q = fn ($chapter) => BankQuestion::create(['subject_id' => $this->subject->id, 'chapter_id' => $chapter, 'body' => 'Q', 'options' => ['a', 'b'], 'in_practice' => true]);
        $one = $q($this->lessons[2]->chapter_id);
        $later = $q($this->lessons[4]->chapter_id);
        $try = Attempt::create(['subject_id' => $this->subject->id, 'student_id' => $this->me->id, 'sheet' => Attempt::sheet(collect([$one, $later])), 'out_of' => 2]);
        $try->update(['answers' => [0 => 1 - $try->sheet[0]['right']]]);
        $try->finish();
        $this->as($this->me)->get("/learn/quizzes/practice/$try->id")->assertOk()->assertSee('Read the lesson again: Two 1')->assertDontSee('again: Three');
        $try->update(['answers' => [0 => $try->sheet[0]['right'], 1 => $try->sheet[1]['right']]]);
        $this->get("/learn/quizzes/practice/$try->id")->assertDontSee('Read the lesson again');
    }

    public function test_a_teacher_sees_what_waits(): void
    {
        $teacher = $this->teacher();
        $this->subject->teachers()->attach($teacher);
        $class = ClassTime::create(['subject_id' => $this->subject->id, 'weekday' => 2, 'starts_at' => '10:00', 'ends_at' => '10:50', 'room' => '201']);
        ClassTime::create(['subject_id' => $this->subject->id, 'weekday' => 2, 'starts_at' => '11:00', 'ends_at' => '11:50']);
        $task = Task::create(['subject_id' => $this->subject->id, 'title' => 'Case', 'due_on' => today(), 'rubric' => Task::RUBRIC, 'is_published' => true]);
        Paper::create(['task_id' => $task->id, 'student_id' => $this->me->id, 'state' => 'sent', 'sent_at' => now()->subDays(4), 'first_at' => now()]);

        $this->as($teacher)->get('/learn')->assertOk()->assertSee('Call the roll')->assertViewHas('rolls', fn ($r) => $r->count() === 1)->assertSee('4 days')->assertSee('starts in 40 minutes');
        $this->post("/learn/attendance/$class->id/2027-01-05", ['state' => [$this->me->id => 'p']])->assertSessionHasNoErrors();
        $this->get('/learn')->assertDontSee('Call the roll')->assertSee('Begin marking');
        $this->travel(40)->minutes();
        $this->as($this->me)->get('/learn')->assertSee('Here');
    }

    public function test_staff_see_the_steps_and_how_many_came(): void
    {
        $this->setting('state', 'off');
        $this->withUnencryptedCookie('staff_language', 'en');
        $this->staff()->get('/staff/lms')->assertOk()->assertSee('2 of 6 steps done')->assertSee('Give each teacher a sign-in.');
        $this->setting('state', 'on');
        $this->as($this->me)->get('/learn');
        $this->get('/learn/subjects');
        $this->travel(1)->days();
        $this->as($this->me)->get('/learn');
        $this->as($this->teacher())->get('/learn');
        $this->assertSame([0, 0, 0, 0, 0, 1, 1], Visits::trainees(7)->values()->all());
        $this->assertSame([], Visits::pages(7, 9)->filter(fn ($p) => str_contains($p[0], '*'))->all());
        $this->staff()->get('/staff/lms')->assertOk()->assertDontSee('steps done')->assertSee('1 of 1 trainees came this week.');
    }
}
