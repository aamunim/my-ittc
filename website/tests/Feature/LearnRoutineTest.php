<?php

namespace Tests\Feature;

use App\Models\Learn\Batch;
use App\Models\Learn\ClassOff;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Subject;

class LearnRoutineTest extends LearnTestCase
{
    public function test_the_calendar_shows_clashes_and_a_class_is_dragged(): void
    {
        $this->travelTo('2027-01-05 10:15:00'); // a Tuesday
        [$a, $b] = [Batch::named('B.Ed', '2026'), Batch::named('B.Ed', '2025')];
        $teacher = $this->teacher();
        $one = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $two = Subject::create(['name' => 'অন্য', 'name_en' => 'Elsewhere']);
        $class = fn (array $of) => ClassTime::create($of + ['weekday' => 2, 'starts_at' => '10:00', 'ends_at' => '11:00']);
        $x = $class(['subject_id' => $one->id, 'batch_id' => $a->id, 'teacher_id' => $teacher->id, 'room' => '204']);
        $y = $class(['subject_id' => $two->id, 'batch_id' => $b->id, 'starts_at' => '10:30', 'ends_at' => '11:30', 'room' => '205']);
        $seen = fn (string $query = '') => collect($this->staff()->get("/staff/lms/routine$query")->assertOk()->viewData('clashes'))->pluck('what')->all();
        $this->assertSame([], $seen());
        $y->update(['room' => ' 204']);
        $this->assertSame(['কক্ষ ২০৪'], $seen());
        // The one in the way is seen from either batch, and not on another day.
        $this->assertCount(1, $seen("?batch=$b->id"));
        $this->assertSame([], $seen('?day=2027-01-06'));
        $this->assertCount(1, $seen('?day=2027-01-05'));
        $y->update(['room' => null, 'teacher_id' => $teacher->id]);
        $this->assertSame([$teacher->t('name')], $seen());
        $y->update(['teacher_id' => null, 'batch_id' => null]);
        $this->assertSame([$a->label()], $seen());
        ClassOff::create(['class_id' => $y->id, 'day' => '2027-01-05']);
        $this->assertSame([], $seen());

        $move = "/staff/lms/routine/class/$x->id/move";
        $save = ['X-Beside' => 'save', 'Accept' => 'application/json'];
        $off = ClassOff::create(['class_id' => $x->id, 'day' => '2027-01-12']);
        $this->staff()->put($move, ['day' => '2027-01-07', 'starts_at' => '13:35'], $save)->assertOk()->assertJsonPath('said', 'মনোবিজ্ঞান এখন প্রতি বৃহস্পতিবার ১:৩৫ PM-এ।');
        $x->refresh();
        $this->assertSame([4, '13:35', '14:35'], [$x->weekday, $x->starts_at, $x->ends_at]);
        $this->assertNotNull($off->fresh());
        $this->staff()->put($move, ['day' => '2027-01-07', 'starts_at' => '23:30'], $save)->assertStatus(422);
        $extra = ClassTime::create(['subject_id' => $one->id, 'on_day' => '2027-01-06', 'starts_at' => '09:00', 'ends_at' => '09:45']);
        $this->staff()->put("/staff/lms/routine/class/$extra->id/move", ['day' => '2027-01-08', 'starts_at' => '08:00'], $save)->assertOk();
        $extra->refresh();
        $this->assertSame(['2027-01-08', null, '08:45'], [$extra->on_day->toDateString(), $extra->weekday, $extra->ends_at]);
        // Friday is drawn once something is held on it.
        $this->assertSame(7, $this->staff()->get('/staff/lms/routine')->viewData('days')->count());
        $this->assertSame(6, $this->staff()->get('/staff/lms/routine?from=2027-01-12')->viewData('days')->count());

        $beside = ['X-Requested-With' => 'XMLHttpRequest'];
        $this->staff()->get('/staff/lms/routine/class?on=2027-01-06&at=14:30', $beside)->assertOk()->assertSee('value="14:30"', false)->assertSee('value="15:30"', false)->assertDontSee('<html', false);
        $this->staff()->get('/staff/lms/routine/holiday?day=2027-01-06', $beside)->assertOk()->assertSee('value="2027-01-06"', false);
    }

    public function test_the_routine_of_a_batch_and_a_teacher(): void
    {
        $this->travelTo('2027-01-05 10:15:00'); // a Tuesday
        $batch = Batch::named('B.Ed', '2026');
        $me = $this->trainee(['batch_id' => $batch->id]);
        $teacher = $this->teacher();
        $subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $other = Subject::create(['name' => 'অন্য', 'name_en' => 'Elsewhere']);
        $form = ['subject_id' => $subject->id, 'every' => 'week', 'weekday' => 2, 'starts_at' => '10:00', 'ends_at' => '11:00', 'room' => '204', 'teacher_id' => $teacher->id];
        $this->staff()->post('/staff/lms/routine/class', ['ends_at' => '09:00'] + $form)->assertSessionHasErrors('ends_at');
        $this->staff()->post('/staff/lms/routine/class', $form)->assertSessionHasNoErrors();
        $this->staff()->post('/staff/lms/routine/class', ['subject_id' => $other->id, 'batch_id' => Batch::named('B.Ed', '2025')->id, 'teacher_id' => null] + $form);
        $this->staff()->post('/staff/lms/routine/class', ['every' => 'once', 'on_day' => '2027-01-07', 'room' => '', 'link' => 'https://meet.example.com/x'] + $form)->assertSessionHasNoErrors();
        $class = ClassTime::first();

        $this->as($me)->get('/learn')->assertOk()->assertSee('Psychology')->assertSee('10:00 AM')->assertSee('Room 204')->assertSee('>Now<', false)->assertViewHas('classes', fn ($c) => $c->count() === 1);
        $this->get('/learn/routine')->assertOk()->assertSee('2 January to 8 January')->assertSee('Thursday')->assertSee('Online');
        $this->get('/learn/routine?from=2027-01-12')->assertSee('Tuesday')->assertDontSee('Thursday');
        $this->get('/bn/learn/routine')->assertSee('কক্ষ ২০৪');
        $this->as($teacher)->get('/learn')->assertSee('Psychology')->assertDontSee('Elsewhere');

        $off = "/staff/lms/routine/class/$class->id/off";
        $this->staff()->get("/staff/lms/routine/class/$class->id?day=2027-01-05")->assertOk()->assertSee('শুধু এই দিনের');
        $this->staff()->post($off, ['day' => '2027-01-06'])->assertSessionHas('notice');
        $this->staff()->post($off, ['day' => '2027-01-05', 'why' => 'Meeting'])->assertSessionHas('ok');
        $this->as($me)->get('/learn')->assertSee('Cancelled')->assertSee('Meeting')->assertDontSee('>Now<', false);
        $this->get('/learn/routine?from=2027-01-12')->assertDontSee('Cancelled');
        $this->staff()->get('/staff/lms/routine')->assertOk()->assertSee('বাতিল: Meeting');
        $this->staff()->post($off, ['day' => '2027-01-05', 'back' => 1]);
        $this->assertSame(0, ClassOff::count());

        $this->staff()->post('/staff/lms/routine/holiday', ['day' => '2027-01-12', 'why' => 'Holiday'])->assertSessionHas('ok');
        $this->assertSame(2, ClassOff::count());
        $this->staff()->post("/staff/lms/routine/class/$class->id", ['weekday' => 3] + $form);
        $this->assertSame(1, ClassOff::count());
        $this->staff()->get("/staff/lms/routine?batch=$batch->id")->assertSee('মনোবিজ্ঞান');
        $this->staff()->delete("/staff/lms/subjects/$subject->id")->assertSessionHas('notice');
        $this->staff()->delete("/staff/lms/routine/class/$class->id")->assertSessionHas('ok');
    }
}
