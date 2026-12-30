<?php

namespace Tests\Feature;

use App\Models\Learn\Answer;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
use App\Models\Learn\File;
use App\Models\Learn\Notice;
use App\Models\Learn\Question;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Teacher;
use Illuminate\Http\UploadedFile;

class LearnQuestionTest extends LearnTestCase
{
    private Student $me;

    private Student $mate;

    private Teacher $teacher;

    private Subject $subject;

    protected function setUp(): void
    {
        parent::setUp();
        $batch = Batch::named('B.Ed', '2026')->id;
        $this->me = $this->trainee(['batch_id' => $batch]);
        $this->mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002', 'name' => 'Class Mate', 'batch_id' => $batch]);
        $this->teacher = $this->teacher();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->teachers()->attach($this->teacher);
    }

    public function test_a_question_is_asked_and_answered(): void
    {
        $lesson = $this->subject->chapters()->create(['title' => 'এক'])->lessons()->create(['title' => 'পাঠ', 'title_en' => 'Lesson A', 'kind' => 'text', 'body' => 'x']);
        $this->as($this->me)->get("/learn/questions/ask?lesson=$lesson->id")->assertOk()->assertSee('Hide my name');
        $this->post('/learn/questions/ask', ['subject_id' => 99, 'body' => 'x'])->assertSessionHasErrors('subject_id');
        $this->post('/learn/questions/ask', ['subject_id' => $this->subject->id, 'lesson_id' => $lesson->id, 'body' => 'ZPD কী?', 'is_anonymous' => 1])->assertSessionHasNoErrors();
        $question = Question::sole();
        $url = "/learn/questions/$question->id";
        $this->get($url)->assertOk()->assertSee('You (your name is hidden)')->assertSee('Lesson A');
        $this->get("/learn/subjects/lesson/$lesson->id")->assertSee('ZPD');
        $this->get("/learn/subjects/{$this->subject->id}?show=questions")->assertSee('ZPD');

        // Classmates do not see who asks, teachers do.
        $this->as($this->mate)->get('/learn/questions')->assertSee('A classmate')->assertDontSee('Test Trainee');
        $this->get($url)->assertDontSee('Test Trainee');
        $this->post("$url/same");
        $this->get($url)->assertSee('(1)');
        $this->post($url, ['body' => 'আমার মনে হয়…'])->assertSessionHas('ok');
        $this->delete("$url/mine")->assertNotFound();
        $this->post("$url/pin")->assertNotFound();
        $this->as($this->teacher)->get('/learn')->assertOk()->assertSee('(1)');
        $this->get($url)->assertSee('Test Trainee (hidden from classmates)');
        $this->get('/learn/notices')->assertSee('A new question in Psychology');
        $this->post($url, [])->assertSessionHasErrors('body');
        $this->post($url, ['voice' => UploadedFile::fake()->createWithContent('voice.webm', "\x1A\x45\xDF\xA3sound")])->assertSessionHasNoErrors();
        $answer = Answer::latest('id')->first();
        $this->post("$url/best/$answer->id");
        $this->post("$url/pin");
        $this->assertTrue($answer->refresh()->is_best && $question->refresh()->is_pinned);

        // The asker is told, and the one with the same question.
        $this->as($this->me)->get('/learn')->assertSee('What is new (2)');
        $this->get('/learn/notices')->assertOk()->assertSee('Your question has an answer: ZPD');
        $this->get('/learn')->assertDontSee('What is new (');
        $this->get("/learn/questions/answer/$answer->id/voice")->assertOk();
        $this->delete("$url/mine")->assertSessionHas('notice');
        $this->assertSame(1, Notice::of($this->mate)->count());

        $other = $this->teacher(['phone' => '01800000000']);
        $this->as($other)->get($url)->assertNotFound();
        $this->get("/learn/questions/answer/$answer->id/voice")->assertNotFound();
        $this->delete($url)->assertNotFound();
        $this->staff()->get('/staff/lms/questions')->assertOk()->assertSee('ZPD')->assertSee('Test Trainee');
        $this->staff()->get("/staff/lms/questions/$question->id", ['X-Requested-With' => 'XMLHttpRequest'])->assertOk()->assertSee('<audio', false)->assertDontSee('<html', false);
        $this->staff()->get('/staff/lms/questions?show=wait')->assertOk()->assertSee('কোনো প্রশ্ন উত্তরের অপেক্ষায় নেই');
        $this->staff()->delete("/staff/lms/answers/$answer->id")->assertSessionHas('ok');
        $this->emptyBin();
        $this->assertSame(0, File::count());
        $this->as($this->teacher)->delete($url)->assertSessionHas('ok');
        $this->assertSame(0, Question::count());
        $page = '/staff/lms/questions/'.Question::create(['subject_id' => $this->subject->id, 'student_id' => $this->me->id, 'body' => 'ZPD'])->id;
        $this->staff()->from($page)->delete($page)->assertRedirect('/staff/lms/questions');
        $this->assertSame(0, Question::count());
    }

    public function test_what_is_new_is_told_once(): void
    {
        $form = ['title' => 'কাজ', 'title_en' => 'Work', 'subject_id' => $this->subject->id, 'due_on' => today()->addDay()->toDateString(), 'rubric' => [['সব', 10]]];
        $this->as($this->teacher)->post('/learn/work/edit', $form);
        $task = Task::sole();
        $this->assertSame(0, Notice::count());
        $this->post("/learn/work/edit/$task->id", ['is_published' => 1] + $form);
        $this->post("/learn/work/edit/$task->id", ['is_published' => 1] + $form);
        $this->assertSame(2, Notice::where('kind', 'task')->count());
        $this->as($this->me)->get('/learn')->assertOk();
        $this->get('/learn/notices')->assertSee('New assignment: Work')->assertSee('Last day tomorrow: Work');
        $this->get('/bn/learn/notices')->assertSee('আগামীকাল শেষ দিন: কাজ');
        $this->assertSame(1, Notice::where('kind', 'due')->count());

        $class = ClassTime::create(['subject_id' => $this->subject->id, 'weekday' => today()->dayOfWeek, 'starts_at' => '10:00', 'ends_at' => '11:00']);
        $day = today()->addWeek()->toDateString();
        $this->staff()->post("/staff/lms/routine/class/$class->id/off", ['day' => $day]);
        $this->staff()->post("/staff/lms/routine/class/$class->id/off", ['day' => $day]);
        $this->assertSame([2, 1], [Notice::where('kind', 'off')->whereNotNull('student_id')->count(), Notice::of($this->teacher)->where('kind', 'off')->count()]);
        $this->as($this->teacher)->get('/learn/notices')->assertSee('Class cancelled: Psychology');
    }

    public function test_a_lock_closes_every_page_and_the_office_sees_who_owes_what(): void
    {
        Question::create(['subject_id' => $this->subject->id, 'student_id' => $this->me->id, 'body' => 'গোপন প্রশ্ন']);
        $task = Task::create(['subject_id' => $this->subject->id, 'title' => 'x', 'due_on' => today(), 'rubric' => [['সব', 10]]]);
        foreach ([$this->me, $this->mate] as $one) {
            $task->papers()->create(['student_id' => $one->id, 'first_at' => now()->subDays(9), 'sent_at' => now()->subDays(9)]);
        }
        $this->staff()->get('/staff/lms')->assertOk()->assertSee('কার কী বাকি')->assertSee($this->teacher->name)->assertSee('৯ দিন');
        // One of today waits too, also where nobody teaches.
        $task->papers()->update(['sent_at' => now()->subHour()]);
        $this->get('/staff/lms')->assertSee('এক দিনের মধ্যে জমা পড়েছে')->assertDontSee('কিছু জমে নেই');
        $task->papers()->update(['sent_at' => now()->subDays(9)]);
        $this->subject->teachers()->detach();
        $this->get('/staff/lms')->assertOk()->assertSee('৯ দিন');
        $this->subject->teachers()->attach($this->teacher);
        $this->fee('lock');
        $this->me->update(['overdue' => 3000, 'overdue_since' => today()->subDays(20)]);
        $this->as($this->me);
        foreach (['questions', 'work', 'routine', 'notices', 'questions/ask'] as $page) {
            $this->get("/learn/$page")->assertOk()->assertSee('Closed until the fee is paid')->assertDontSee('গোপন');
        }
        $this->post('/learn/questions/ask', ['subject_id' => $this->subject->id, 'body' => 'x'])->assertForbidden();
        $this->setting('anonymous', '0');
        $this->as($this->mate)->get('/learn/questions/ask')->assertDontSee('Hide my name');
    }
}
