<?php

namespace Tests\Feature;

use App\Http\Middleware\PageLanguage;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Support\Overview;

/** The LMS's frame in Staff only, its search and its first page. */
class LearnPanelTest extends LearnTestCase
{
    private Student $me;

    private Student $mate;

    private Subject $subject;

    protected function setUp(): void
    {
        parent::setUp();
        app()->setLocale('en');
        $this->withUnencryptedCookie(PageLanguage::STAFF, '');
        $this->travelTo(now()->setTime(11, 45));
        $this->me = $this->trainee();
        $this->mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002', 'name' => 'Second Trainee']);
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology', 'is_published' => true]);
    }

    private function called(int $ago, string $me, string $mate): void
    {
        RollCall::create(['subject_id' => $this->subject->id, 'day' => today()->subDays($ago), 'starts_at' => '09:30', 'who' => 'x'])->students()->attach([$this->me->id => ['state' => $me], $this->mate->id => ['state' => $mate]]);
    }

    private function due(int $ago, array $of = []): Task
    {
        return Task::create($of + ['subject_id' => $this->subject->id, 'title' => 'Work', 'due_on' => today()->subDays($ago), 'rubric' => Task::RUBRIC, 'is_published' => true]);
    }

    private function hand(Task $task, Student ...$who): void
    {
        foreach ($who as $s) {
            $task->papers()->create(['student_id' => $s->id, 'state' => 'sent', 'sent_at' => now(), 'first_at' => now()]);
        }
    }

    public function test_the_lms_has_its_own_menu_and_the_rest_keeps_the_old(): void
    {
        $this->staff()->get('/staff/lms/students')->assertNotFound();
        $this->staff()->get('/staff/lms/trainees')->assertOk()->assertSee('css/lms.css')->assertSee('id="rail"', false)->assertSee('Search the LMS');
        $this->staff()->get('/staff')->assertOk()->assertDontSee('css/lms.css')->assertDontSee('id="rail"', false)->assertSee('Staff only menu');
    }

    public function test_attendance_goes_by_weeks(): void
    {
        $this->assertSame([null, null, []], array_values((array) Overview::attendance()));
        $this->called(0, 'p', 'l');
        $this->called(6, 'p', 'a');
        $this->called(7, 'a', 'a');
        $this->called(20, 'p', 'p');
        $of = Overview::attendance();
        $this->assertSame([75, 0, [100, 0, 75]], [$of->now, $of->before, $of->line]);
        $this->staff()->get('/staff/lms')->assertSee('75 points more than last week');
    }

    public function test_work_handed_in_counts_only_those_who_were_to_hand_it_in(): void
    {
        $batch = Batch::create(['course' => 'B.Ed', 'name' => '2026']);
        $this->me->update(['batch_id' => $batch->id]);
        $this->hand($this->due(0), $this->me); // its last day is not over
        $this->hand($this->due(1), $this->me);
        $this->hand($this->due(7, ['batch_id' => $batch->id]), $this->me, $this->mate);
        $this->hand($this->due(8), $this->me, $this->mate);
        $this->due(1, ['is_published' => false]);
        $of = Overview::handedIn();
        $this->assertSame([67, 100], [$of->now, $of->before]);
        $this->mate->update(['is_active' => false]);
        $this->assertSame(100, Overview::handedIn()->now);
    }

    public function test_the_classes_of_today_and_the_panel_beside_them(): void
    {
        $at = fn (string $from, string $to) => ClassTime::create(['subject_id' => $this->subject->id, 'weekday' => today()->dayOfWeek, 'starts_at' => $from, 'ends_at' => $to]);
        [$called, $missed, $now, $later] = [$at('08:00', '08:50'), $at('09:00', '09:50'), $at('11:30', '12:20'), $at('15:00', '15:50')];
        $off = $at('16:00', '16:50');
        $off->offs()->create(['day' => today()->toDateString(), 'why' => 'Rain']);
        RollCall::create(['class_id' => $called->id, 'subject_id' => $this->subject->id, 'day' => today(), 'starts_at' => '08:00', 'who' => 'Sample Teacher'])->students()->attach($this->me->id, ['state' => 'l']);
        $this->assertSame(['called', 'missed', 'now', 'later', 'off'], Overview::today()->pluck('state')->all());

        $this->staff()->get('/staff/lms')->assertOk()->assertSee('5 classes today. 1 has no roll call yet.')->assertSee('class without a roll call')->assertSee('Now, ');
        $pane = fn (ClassTime $c) => $this->staff()->get("/staff/lms/today/$c->id", ['X-Requested-With' => 'XMLHttpRequest'])->assertOk()->assertDontSee('<html', false);
        $pane($called)->assertSee('Test Trainee')->assertSee('Called by Sample Teacher')->assertDontSee('Second Trainee');
        $pane($missed)->assertSee('2 trainees are in this class.');
        $pane($off)->assertSee('Rain')->assertDontSee('are in this class');
        $this->staff()->get("/staff/lms/today/$now->id")->assertRedirect("/staff/lms/routine/class/$now->id?day=".today()->toDateString());
        $later->update(['weekday' => (today()->dayOfWeek + 1) % 7]);
        $this->staff()->get("/staff/lms/today/$later->id", ['X-Requested-With' => 'XMLHttpRequest'])->assertNotFound();
        $this->flushSession()->get("/staff/lms/today/$now->id")->assertRedirect('/staff/login');
    }

    public function test_the_search_finds_what_is_in_the_lms(): void
    {
        $chapter = $this->subject->chapters()->create(['title' => 'এক', 'position' => 1]);
        $lesson = $chapter->lessons()->create(['title' => 'পাঠ', 'title_en' => 'How we learn', 'kind' => 'text', 'position' => 1]);
        $this->teacher();
        $task = $this->due(1, ['title' => 'Learners at work']);
        $search = fn (string $q) => $this->staff()->get('/staff/lms/search?q='.rawurlencode($q), ['X-Requested-With' => 'XMLHttpRequest'])->assertOk()->assertDontSee('<html', false);
        $search('learn')->assertSee("/subjects/{$this->subject->id}/lesson/$lesson->id")->assertSee("/tasks/form/$task->id")->assertSee('Search the whole panel');
        $search('0002')->assertSee('Second Trainee')->assertDontSee('Test Trainee');
        $search('sample')->assertSee('Sample Teacher');
        $search('psych')->assertSee('Psychology');
        $search('routine')->assertSee('/staff/lms/routine');
        $search('')->assertSee('New: Assignment')->assertDontSee('Search the whole panel');
        $this->staff()->get('/staff/lms/search?q=second')->assertOk()->assertSee('<html', false)->assertSee('Second Trainee');
    }

    public function test_the_scale_of_the_chart_is_in_four_round_steps(): void
    {
        $this->assertSame([4, 4, 8, 40, 200, 1000, 2000], array_map(Overview::top(...), [0, 4, 5, 39, 101, 801, 1001]));
    }
}
