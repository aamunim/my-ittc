<?php

namespace Tests\Feature;

use App\Models\Learn\Batch;
use App\Models\Learn\ClassOff;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Subject;

class LearnRoutineTest extends LearnTestCase
{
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
