<?php

namespace Tests\Feature;

use App\Models\Learn\Attempt;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Batch;
use App\Models\Learn\Grade;
use App\Models\Learn\MarkChange;
use App\Models\Learn\Notice;
use App\Models\Learn\Paper;
use App\Models\Learn\Quiz;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Teacher;
use App\Support\Gradebook;
use App\Support\Learn;
use App\Support\Sheet;

class LearnGradeTest extends LearnTestCase
{
    private Batch $batch;

    private Student $me;

    private Student $mate;

    private Teacher $teacher;

    private Subject $subject;

    protected function setUp(): void
    {
        parent::setUp();
        $this->batch = Batch::create(['course' => 'B.Ed', 'name' => '2026']);
        $this->me = $this->trainee(['batch_id' => $this->batch->id]);
        $this->mate = $this->trainee(['batch_id' => $this->batch->id, 'ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002', 'name' => 'Second Trainee']);
        $this->teacher = $this->teacher();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->teachers()->attach($this->teacher);
    }

    private function task(array $of = []): Task
    {
        return Task::create($of + ['subject_id' => $this->subject->id, 'title' => 'কাজ', 'title_en' => 'Task', 'due_on' => today()->subDay(), 'rubric' => [['সব', 20]], 'counts' => true, 'is_published' => true]);
    }

    private function paper(Task $task, Student $student, string $state, ?float $score = null): Paper
    {
        return Paper::create(['task_id' => $task->id, 'student_id' => $student->id, 'state' => $state, 'score' => $score, 'sent_at' => now()->subDays(2), 'first_at' => now()->subDays(2), 'published_at' => $state === 'done' ? now() : null]);
    }

    private function row(Student $student): object
    {
        return Gradebook::rows($this->subject->refresh(), Gradebook::students($this->subject, $this->batch))->firstWhere('student.id', $student->id);
    }

    public function test_assignments_and_quizzes_are_counted(): void
    {
        $this->assertSame(['task' => null, 'quiz' => null, 'mid' => null, 'practice' => null], $this->row($this->me)->parts);
        $a = $this->task();
        $b = $this->task();
        // Neither of these is counted: practice, hidden, another batch, or not due yet.
        $this->paper($this->task(['counts' => false]), $this->me, 'done', 1);
        $this->task(['is_published' => false]);
        $this->task(['batch_id' => Batch::create(['course' => 'M.Ed', 'name' => '2026'])->id]);
        $this->task(['due_on' => today()]);
        $this->paper($a, $this->me, 'done', 15);
        $this->paper($b, $this->me, 'sent');
        $this->paper($a, $this->mate, 'done', 20);
        $this->assertSame([15.0, 1], [$this->row($this->me)->parts['task'], $this->row($this->me)->waiting]);
        // The second was never handed in.
        $this->assertSame([10.0, 0], [$this->row($this->mate)->parts['task'], $this->row($this->mate)->waiting]);

        $quiz = Quiz::create(['subject_id' => $this->subject->id, 'title' => 'কুইজ', 'opens_at' => now()->subDay(), 'closes_at' => now()->addHour()]);
        $quiz->questions()->attach(BankQuestion::create(['subject_id' => $this->subject->id, 'body' => 'Q', 'options' => ['a', 'b']]));
        Attempt::create(['quiz_id' => $quiz->id, 'subject_id' => $this->subject->id, 'student_id' => $this->me->id, 'sheet' => [], 'score' => 3, 'out_of' => 4, 'done_at' => now()]);
        $this->assertSame([7.5, null], [$this->row($this->me)->parts['quiz'], $this->row($this->mate)->parts['quiz']]);
        $quiz->update(['closes_at' => now()->subMinute()]);
        $this->assertSame(0.0, $this->row($this->mate)->parts['quiz']);
    }

    public function test_marks_are_typed_published_and_changed(): void
    {
        $page = "/learn/marks/{$this->subject->id}/{$this->batch->id}";
        $this->as($this->teacher)->get('/learn/marks')->assertOk()->assertSee('Second Trainee');
        $this->put($page, ['marks' => [$this->me->id => ['mid' => '31']]])->assertSessionHasErrors('marks');
        $this->put($page, ['marks' => [$this->me->id => ['task' => '17', 'quiz' => '৮.৫', 'mid' => '24', 'practice' => '33'], $this->mate->id => ['mid' => '20'], 999 => ['mid' => '1']]])->assertSessionHasNoErrors();
        $this->assertSame(82.5, $this->row($this->me)->total);
        $this->assertNull($this->row($this->mate)->total);
        $this->assertSame(2, Grade::count());
        $this->as($this->me)->get('/learn/marks')->assertOk()->assertDontSee('82.5')->assertSee('No marks yet.');

        $office = "/staff/lms/grades/{$this->subject->id}/{$this->batch->id}";
        $this->staff()->get("/staff/lms/grades?subject={$this->subject->id}")->assertOk()->assertSee('<span class="count">১</span>', false);
        $this->staff()->post("$office/publish")->assertSessionHas('ok', '১ জনের ফল প্রকাশ হয়েছে। ১ জনের সব ঘর পূরণ হয়নি, তাঁদেরটা প্রকাশ হয়নি।');
        $this->staff()->post("$office/publish")->assertSessionHas('notice');
        $this->assertSame(1, Notice::of($this->me)->where('kind', 'result')->count());
        $this->as($this->me)->get('/learn/marks')->assertSee('82.5')->assertSee('8.5 / 10');

        // A change waits until it is published again, with its reason.
        $this->staff()->post("$office/open", ['open' => 1]);
        $this->staff()->put($office, ['marks' => [$this->me->id => ['task' => '17', 'quiz' => '9', 'mid' => '24', 'practice' => '33']]])->assertSessionHas('ok');
        $this->assertTrue($this->row($this->me)->changed);
        $this->as($this->me)->get('/learn/marks')->assertSee('82.5');
        $this->staff()->post("$office/publish")->assertSessionHasErrors('why');
        $this->staff()->post("$office/publish", ['why' => 'ভুল গোনা'])->assertSessionHas('ok');
        $change = MarkChange::whereNull('subject_id')->sole();
        // The box itself was kept too, when it was changed.
        $box = MarkChange::whereNotNull('subject_id')->sole();
        $this->assertSame([$this->me->id, '8.5', '9', 'নমুনা স্টাফ'], [$box->student_id, $box->was, $box->now, $box->who]);
        $this->assertEquals([82.5, 83, 'নমুনা স্টাফ', 'ভুল গোনা'], [$change->was, $change->now, $change->who, $change->why]);
        $this->staff()->get('/staff/lms/grades')->assertSee('ভুল গোনা');

        // Emptied boxes go back to what is counted: nothing here.
        $this->staff()->post("$office/open", ['open' => 1]);
        $this->staff()->put($office, ['marks' => [$this->me->id => ['task' => '', 'quiz' => '', 'mid' => '', 'practice' => '']]]);
        $this->assertNull($this->row($this->me)->total);
        $this->assertSame(4, MarkChange::whereNotNull('subject_id')->whereNull('now')->count());
        $this->staff()->get("/staff/lms/grades?subject={$this->subject->id}")->assertOk()->assertViewHas('boxes', fn ($all) => $all->count() === 5);
        $this->as($this->me)->get('/learn/marks')->assertSee('83');

        $this->fee('limit', ['lesson']);
        $this->me->update(['overdue' => 3000, 'overdue_since' => today()->subDays(20)]);
        $this->get('/learn/marks')->assertDontSeeText('83')->assertSee('Closed until the fee is paid');
        $this->as($this->teacher(['phone' => '01800000000']))->put($page, ['marks' => []])->assertNotFound();
    }

    public function test_the_page_sends_only_the_boxes_that_changed(): void
    {
        $url = "/staff/lms/grades/{$this->subject->id}/{$this->batch->id}";
        $save = ['X-Beside' => 'save', 'Accept' => 'application/json'];
        $this->staff()->put($url, ['some' => 1, 'marks' => [$this->me->id => ['mid' => '20']]], $save)->assertOk();
        $this->staff()->put($url, ['some' => 1, 'marks' => [$this->me->id => ['task' => '15', 'quiz' => '৮']]], $save)->assertOk();
        $this->assertEquals(['mid' => 20, 'task' => 15, 'quiz' => 8], Grade::sole()->typed);
        $this->staff()->put($url, ['some' => 1, 'marks' => [$this->me->id => ['quiz' => ''], $this->mate->id => ['mid' => '']]], $save)->assertOk();
        $this->assertEquals(['mid' => 20, 'task' => 15], Grade::sole()->typed);
        $this->staff()->put($url, ['some' => 1, 'marks' => [$this->me->id => ['mid' => '99']]], $save)->assertStatus(422)->assertJsonValidationErrors('marks');

        $this->staff()->put($url, ['some' => 1, 'marks' => [$this->me->id => ['quiz' => '5', 'practice' => '30']]], $save)->assertOk();
        $beside = ['X-Requested-With' => 'XMLHttpRequest'];
        $this->staff()->get("$url/publish", $beside)->assertOk()->assertSee('Second Trainee')->assertDontSee('name="why"', false);
        $this->staff()->post("$url/publish")->assertSessionHas('ok');
        $this->staff()->post("$url/open", ['open' => 1]);
        $this->staff()->put($url, ['some' => 1, 'marks' => [$this->me->id => ['mid' => '25']]], $save)->assertOk();
        $this->staff()->get("$url/publish", $beside)->assertSee('name="why"', false)->assertSee('২০ → ২৫')->assertSee('৭৫');
        $this->staff()->get("/staff/lms/grades/{$this->subject->id}", $beside)->assertOk()->assertSee('split[mid]', false);
    }

    public function test_the_split_and_the_excel_file(): void
    {
        $url = "/staff/lms/grades/{$this->subject->id}";
        $this->staff()->put($url, ['split' => ['task' => 50, 'quiz' => 0, 'mid' => 40, 'practice' => 0]])->assertSessionHasErrors('split');
        $this->staff()->put($url, ['split' => ['task' => 50, 'quiz' => 0, 'mid' => 50, 'practice' => 0]])->assertSessionHas('ok');
        $this->assertSame(['task' => 50, 'mid' => 50], Gradebook::split($this->subject->refresh()));
        $this->staff()->put("$url/{$this->batch->id}", ['marks' => [$this->me->id => ['task' => '40', 'mid' => '45']]]);
        $this->assertSame(85.0, $this->row($this->me)->total);
        // 45 would not fit the common split.
        $this->staff()->put($url, ['common' => 1])->assertSessionHasErrors('split');

        $file = $this->staff()->get("$url/{$this->batch->id}/excel")->assertOk()->assertDownload();
        $rows = Sheet::file($file->getFile()->getPathname());
        $this->assertSame(['ITTC-0001', 'Test Trainee', '40', '45', '85'], array_slice($rows[1], 0, 5));

        $form = ['state' => 'on', 'act' => 'none', 'days' => 1, 'min' => 1, 'late' => 'ok', 'cap' => 5];
        $this->staff()->put('/staff/lms/settings', $form + ['split' => ['task' => 10, 'quiz' => 10, 'mid' => 30, 'practice' => 40]])->assertSessionHasErrors('split');
        $this->staff()->put('/staff/lms/settings', $form + ['split' => ['task' => 20, 'quiz' => 20, 'mid' => 20, 'practice' => 40]])->assertSessionHasNoErrors();
        $this->assertSame(20, Gradebook::split()['mid']);
        $this->assertSame('ok', Learn::late());
    }
}
