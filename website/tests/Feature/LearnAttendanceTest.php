<?php

namespace Tests\Feature;

use App\Models\Learn\Batch;
use App\Models\Learn\ClassOff;
use App\Models\Learn\ClassTime;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Teacher;
use App\Support\AtRisk;

class LearnAttendanceTest extends LearnTestCase
{
    private Student $me;

    private Student $mate;

    private Teacher $teacher;

    private Subject $subject;

    private ClassTime $class;

    protected function setUp(): void
    {
        parent::setUp();
        $batch = Batch::create(['course' => 'B.Ed', 'name' => '2026']);
        $this->me = $this->trainee(['batch_id' => $batch->id]);
        $this->mate = $this->trainee(['batch_id' => $batch->id, 'ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002', 'name' => 'Second Trainee']);
        $this->trainee(['ittc_id' => '33333333-3333-4333-8333-333333333333', 'code' => 'ITTC-0003', 'name' => 'Other Batch']);
        $this->teacher = $this->teacher();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->teachers()->attach($this->teacher);
        $this->class = ClassTime::create(['subject_id' => $this->subject->id, 'batch_id' => $batch->id, 'weekday' => today()->dayOfWeek, 'starts_at' => '09:30', 'ends_at' => '10:20']);
    }

    public function test_a_wrong_day_in_the_address_does_not_go_round_in_circles(): void
    {
        foreach (['attendance?batch=1&month=-1' => 'attendance?batch=1', 'attendance?from=x&to=y' => 'attendance', 'log?day=-1&q=a' => 'log?q=a'] as $asked => $opened) {
            $this->staff()->get("/staff/lms/$asked")->assertRedirect("/staff/lms/$opened")->assertSessionHasErrors();
            $this->staff()->get("/staff/lms/$opened")->assertOk();
        }
        $this->staff()->get('/staff/lms/portfolios')->assertRedirect('/staff/lms/schools');
        $this->staff()->get('/staff/lms/portfolios?batch=x')->assertRedirect('/staff/lms/portfolios');
    }

    public function test_a_teacher_calls_the_roll(): void
    {
        $day = today()->toDateString();
        $url = "/learn/attendance/{$this->class->id}/$day";
        $this->as($this->teacher)->get('/learn')->assertOk()->assertSee($url);
        $this->get($url)->assertOk()->assertSee('Second Trainee')->assertDontSee('Other Batch');
        $this->post($url, ['state' => [$this->me->id => 'p']])->assertSessionHasErrors('state');
        $this->post($url, ['state' => [$this->me->id => 'p', $this->mate->id => 'x']])->assertSessionHasErrors('state');
        $this->post($url, ['state' => [$this->me->id => 'p', $this->mate->id => 'a']])->assertSessionHas('ok');
        $this->post($url, ['state' => [$this->me->id => 'l', $this->mate->id => 'a']])->assertSessionHas('ok');
        $this->assertSame(['l', 'a'], RollCall::sole()->students()->orderBy('code')->pluck('state')->all());
        // What it was before is kept, only for the one that changed.
        $change = RollCall::sole()->changes()->sole();
        $this->assertSame([$this->me->id, 'p', 'l', ''], [$change->student_id, $change->was, $change->now, $change->why]);
        $this->staff()->get('/staff/lms/attendance/'.RollCall::sole()->id)->assertOk()->assertSee('পরে বদলানো')->assertDontSee('কারণ:');
        $this->as($this->teacher);

        // Not on another weekday, not before it comes, not when it is called off.
        $this->get("/learn/attendance/{$this->class->id}/".today()->subDay()->toDateString())->assertNotFound();
        $this->get("/learn/attendance/{$this->class->id}/".today()->addWeek()->toDateString())->assertNotFound();
        $this->get("/learn/attendance/{$this->class->id}/2026-02-31")->assertNotFound();
        ClassOff::create(['class_id' => $this->class->id, 'day' => today()->subWeek()]);
        $this->get("/learn/attendance/{$this->class->id}/".today()->subWeek()->toDateString())->assertNotFound();
        $this->as($this->teacher(['phone' => '01800000000']))->get($url)->assertNotFound();

        $this->as($this->mate)->get('/learn/attendance')->assertOk()->assertSee('Here in 0 of 1 classes')->assertSee('Classes missed');
        $this->as($this->me)->get('/learn/attendance')->assertSee('late once')->assertDontSee('Classes missed');
        $this->get($url)->assertNotFound();

        $this->staff()->get('/staff/lms/attendance')->assertOk()->assertSee('Second Trainee')->assertSee('১০০%')->assertSee('১ / ২ জন');
        $this->staff()->get("/staff/lms/attendance?from=$day&to=$day")->assertSee('Second Trainee');
        $this->staff()->get('/staff/lms/attendance?to='.today()->subDay()->toDateString())->assertDontSee('Second Trainee');
        $this->staff()->get('/staff/lms/attendance?excel=1')->assertOk()->assertDownload();
        // Two classes on a day, one of them missed; a month of its own; and one roll call.
        RollCall::create(['subject_id' => $this->subject->id, 'day' => today(), 'starts_at' => '12:00', 'who' => 'x'])->students()->attach([$this->mate->id => ['state' => 'p']]);
        $page = $this->staff()->get('/staff/lms/attendance');
        $this->assertSame(['l', 's'], [$page->viewData('cells')[$this->me->id][$day][0], $page->viewData('cells')[$this->mate->id][$day][0]]);
        $this->assertSame([$this->mate->id], $page->viewData('low')->keys()->all());
        $this->staff()->get('/staff/lms/attendance?month=2020-01')->assertOk()->assertDontSee('Second Trainee');
        $this->staff()->get('/staff/lms/attendance?month=all')->assertOk()->assertSee('Second Trainee');
        $this->staff()->get('/staff/lms/attendance?month=x')->assertSessionHasErrors('month');
        $this->staff()->get('/staff/lms/attendance/'.RollCall::first()->id, ['X-Requested-With' => 'XMLHttpRequest'])->assertOk()->assertSee('Second Trainee')->assertDontSee('<html', false);
        $this->class->delete();
        $this->assertNull(RollCall::orderBy('id')->first()->class_id);
    }

    public function test_no_class_or_work_waits_for_who_completed_the_course(): void
    {
        $url = "/learn/attendance/{$this->class->id}/".today()->toDateString();
        $some = array_map(fn ($i) => Task::create(['subject_id' => $this->subject->id, 'title' => "কাজ $i", 'due_on' => today()->subDays($i), 'rubric' => [['সব', 20]], 'is_published' => true]), [1, 2]);
        $this->as($this->teacher)->post($url, ['state' => [$this->me->id => 'p', $this->mate->id => 'a']])->assertSessionHas('ok');
        $this->mate->update(['is_finished' => true]);
        $this->get($url)->assertOk()->assertDontSee('Second Trainee');
        // What was marked before stays.
        $this->post($url, ['state' => [$this->me->id => 'l']])->assertSessionHas('ok');
        $this->assertSame(['l', 'a'], RollCall::sole()->students()->orderBy('code')->pluck('state')->all());
        $this->get('/learn/work/'.$some[0]->id)->assertOk()->assertSee('Test Trainee')->assertDontSee('Second Trainee');
        $this->assertNotContains('ITTC-0002', AtRisk::all()->pluck('code'));
        // Who handed it in is still counted, and the teacher can still mark the subject.
        $some[0]->papers()->create(['student_id' => $this->mate->id, 'state' => 'sent', 'sent_at' => now(), 'first_at' => now()]);
        $this->assertSame([3, 2], array_map(fn ($t) => $t->students()->count(), $some));
        $this->assertSame(3, $this->subject->students()->count());
        $this->staff()->get("/staff/lms/trainees/{$this->mate->id}")->assertOk()->assertSee('কোর্স শেষ করেছেন');
    }

    public function test_who_is_worth_a_call(): void
    {
        app()->setLocale('bn');
        $this->assertTrue(AtRisk::all()->isEmpty());
        for ($i = 1; $i <= 2; $i++) {
            Task::create(['subject_id' => $this->subject->id, 'batch_id' => $this->me->batch_id, 'title' => "কাজ $i", 'due_on' => today()->subDays($i), 'rubric' => [['সব', 20]], 'is_published' => true])
                ->papers()->create(['student_id' => $this->me->id, 'state' => 'sent', 'sent_at' => now(), 'first_at' => now()]);
        }
        for ($i = 0; $i < 4; $i++) {
            RollCall::create(['subject_id' => $this->subject->id, 'day' => today()->subDays($i), 'starts_at' => '09:30', 'who' => 'x'])->students()->attach([$this->me->id => ['state' => $i ? 'p' : 'a'], $this->mate->id => ['state' => $i < 2 ? 'a' : 'p']]);
        }
        $this->mate->update(['seen_at' => now()->subDays(20)]);
        $list = AtRisk::all();
        $this->assertSame(['ITTC-0002'], $list->pluck('code')->all());
        $this->assertSame(['২০ দিন LMS-এ ঢোকেননি', '২টা অ্যাসাইনমেন্ট জমা দেননি', 'উপস্থিতি ৫০%'], $list[0]->why);
        $this->staff()->get('/staff/lms')->assertOk()->assertSee('উপস্থিতি ৫০%');
        $this->staff()->get('/staff/lms/risk')->assertRedirect('/staff/lms/trainees?show=call');
        $this->staff()->get('/staff/lms/trainees?show=call')->assertOk()->assertSee('Second Trainee')->assertSee('২টা অ্যাসাইনমেন্ট জমা দেননি');
    }
}
