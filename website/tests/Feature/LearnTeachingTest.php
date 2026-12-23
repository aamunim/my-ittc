<?php

namespace Tests\Feature;

use App\Models\Learn\Batch;
use App\Models\Learn\MarkChange;
use App\Models\Learn\Notice;
use App\Models\Learn\School;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Taught;
use App\Models\Learn\Teacher;
use App\Support\Gradebook;

class LearnTeachingTest extends LearnTestCase
{
    private Student $me;

    private Teacher $teacher;

    private School $school;

    protected function setUp(): void
    {
        parent::setUp();
        $this->teacher = $this->teacher();
        $this->school = School::create(['name' => 'নমুনা বিদ্যালয়', 'name_en' => 'Sample School', 'teacher_id' => $this->teacher->id]);
        $this->me = $this->trainee(['school_id' => $this->school->id]);
    }

    public function test_a_trainee_keeps_a_diary(): void
    {
        $form = ['day' => today()->toDateString(), 'topic' => 'Nouns', 'class' => 'Class 6, English', 'outcomes' => 'Find nouns', 'steps' => "- ask\n- tell"];
        $this->as($this->me)->get('/learn/teaching')->assertOk()->assertSee('Sample School')->assertSee('0 of 40 classes');
        $this->get('/learn/teaching/edit')->assertOk();
        $this->post('/learn/teaching/edit', ['topic' => ''] + $form)->assertSessionHasErrors('topic');
        $this->post('/learn/teaching/edit', ['day' => today()->addYear()->toDateString()] + $form)->assertSessionHasErrors('day');
        $this->post('/learn/teaching/edit', $form)->assertSessionHasNoErrors();
        $one = Taught::sole();
        $this->assertSame([$this->school->id, 'Nouns'], [$one->school_id, $one->topic]);
        $this->get("/learn/teaching/$one->id")->assertOk()->assertSee('<li>ask</li>', false);
        $this->get('/learn/teaching/portfolio')->assertOk()->assertSee('Find nouns')->assertSee('1 / 40');
        $this->get("/learn/teaching/observe/{$this->me->id}/$one->id")->assertNotFound();

        $one->update(['points' => [8, 8, 8, 8, 8], 'score' => 40, 'observed_at' => now()]);
        $this->post("/learn/teaching/edit/$one->id", ['topic' => 'Other', 'reflection' => 'Slower next time'] + $form)->assertSessionHasNoErrors();
        $this->assertSame(['Nouns', 'Slower next time'], [$one->refresh()->topic, $one->reflection]);
        $this->delete("/learn/teaching/$one->id")->assertSessionHas('notice');
        $this->assertSame(1, Taught::count());

        $mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002']);
        $this->as($mate)->get("/learn/teaching/$one->id")->assertNotFound();
        $this->post("/learn/teaching/edit/$one->id", $form)->assertNotFound();
        $this->delete("/learn/teaching/$one->id");
        $this->assertSame(1, Taught::count());
    }

    public function test_the_observer_gives_points(): void
    {
        $one = Taught::create(['student_id' => $this->me->id, 'day' => today(), 'topic' => 'Nouns', 'class' => 'Six']);
        $url = "/learn/teaching/observe/{$this->me->id}";
        $this->as($this->teacher)->get('/learn/teaching')->assertOk()->assertSee('Nouns');
        $this->get("$url/$one->id")->assertOk();
        $this->post("$url/$one->id", ['points' => [8, 9, 7, 8]])->assertSessionHasErrors('points');
        $this->post("$url/$one->id", ['points' => [8, 9, 7, 8, 11]])->assertSessionHasErrors('points.4');
        $this->post("$url/$one->id", ['points' => [8, 9, 7, 8, 9], 'comment' => 'Good'])->assertSessionHas('ok');
        $this->assertSame([41, $this->teacher->id], [$one->refresh()->score, $one->teacher_id]);
        $this->assertSame(1, Notice::of($this->me)->where('kind', 'observed')->count());
        $this->post("$url/$one->id", ['points' => [8, 9, 7, 8, 10]]);
        $this->assertEquals([41, 42], [MarkChange::sole()->was, MarkChange::sole()->now]);

        // One the trainee has not written yet, sent twice by a phone with a poor line.
        for ($i = 0; $i < 2; $i++) {
            $this->postJson($url, ['points' => ['5', '5', '5', '5', '5'], 'topic' => 'Verbs', 'class' => 'Seven', 'day' => today()->toDateString(), 'comment' => ''])->assertNoContent();
        }
        $this->assertSame(2, Taught::count());
        $this->get("/learn/teaching/portfolio/{$this->me->id}")->assertOk()->assertSee('33.5 / 50');
        $this->as($this->me)->get('/learn/teaching')->assertSee('42 / 50');

        // The average goes into the in-course marks.
        $batch = Batch::create(['course' => 'B.Ed', 'name' => '2026']);
        $this->me->update(['batch_id' => $batch->id]);
        $subject = Subject::create(['name' => 'বিষয়']);
        $this->assertSame(26.8, Gradebook::rows($subject, Gradebook::students($subject, $batch))->first()->parts['practice']);

        $other = $this->teacher(['phone' => '01800000000']);
        $this->as($other)->get("$url/$one->id")->assertNotFound();
        $this->get("/learn/teaching/$one->id")->assertNotFound();
        $this->get("/learn/teaching/portfolio/{$this->me->id}")->assertNotFound();
        $this->get('/learn/teaching/portfolio')->assertNotFound();
    }

    public function test_the_office_sets_the_schools(): void
    {
        $mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002']);
        $this->staff()->get('/staff/lms/schools')->assertOk()->assertSee('নমুনা বিদ্যালয়')->assertSee('১ জনের স্কুল এখনো ঠিক হয়নি।');
        $this->staff()->get('/staff/lms/school')->assertOk();
        $this->staff()->post('/staff/lms/school', ['name' => 'নতুন স্কুল', 'teacher_id' => $this->teacher->id, 'students' => [$this->me->id, $mate->id]])->assertSessionHasNoErrors();
        $new = School::latest('id')->first();
        $this->assertSame([$new->id, $new->id], [$this->me->refresh()->school_id, $mate->refresh()->school_id]);
        $this->staff()->post("/staff/lms/school/$new->id", ['name' => 'নতুন স্কুল', 'students' => [$mate->id]]);
        $this->assertNull($this->me->refresh()->school_id);
        Taught::create(['student_id' => $mate->id, 'school_id' => $new->id, 'day' => today(), 'topic' => 'Nouns', 'class' => 'Six']);
        $this->staff()->get("/staff/lms/school/$new->id")->assertOk()->assertSee('১টা ক্লাস');
        $this->staff()->get('/staff/lms/schools')->assertOk()->assertSee('পোর্টফোলিও');
        $this->staff()->get("/staff/lms/portfolio/$mate->id")->assertOk()->assertSee('Nouns');
        $this->staff()->delete("/staff/lms/school/$new->id")->assertSessionHas('ok');
        $this->assertNull(Taught::sole()->school_id);
        // Only those who have none are given one.
        $this->staff()->get('/staff/lms/schools/give')->assertOk()->assertSee('ITTC-০০০২');
        $this->staff()->post('/staff/lms/schools/give', ['school_id' => $this->school->id])->assertSessionHasErrors('students');
        $this->me->update(['school_id' => $this->school->id]);
        $last = School::create(['name' => 'শেষ স্কুল']);
        $this->staff()->post('/staff/lms/schools/give', ['school_id' => $last->id, 'students' => [$this->me->id, $mate->id]])->assertSessionHas('ok', '১ জন প্রশিক্ষণার্থীর স্কুল ঠিক হলো।');
        $this->assertSame([$this->school->id, $last->id], [$this->me->refresh()->school_id, $mate->refresh()->school_id]);
        $list = fn (string $query) => $this->staff()->get("/staff/lms/schools?$query")->assertOk()->viewData('students')->pluck('id')->all();
        $this->assertSame([$mate->id], $list("school=$last->id"));
        $this->assertSame([$mate->id], $list('q='.urlencode('০০০২')));
        $this->staff()->put('/staff/lms/schools', ['classes' => 30])->assertSessionHas('ok');
        $this->assertSame(30, Taught::goal());
    }
}
