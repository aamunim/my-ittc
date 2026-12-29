<?php

namespace Tests\Feature;

use App\Models\Activity;
use App\Models\Learn\Answer;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Batch;
use App\Models\Learn\Binned;
use App\Models\Learn\Faq;
use App\Models\Learn\File;
use App\Models\Learn\Grade;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\Notice;
use App\Models\Learn\Post;
use App\Models\Learn\Progress;
use App\Models\Learn\Question;
use App\Models\Learn\Quiz;
use App\Models\Learn\RollCall;
use App\Models\Learn\School;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Taught;
use App\Models\Learn\Teacher;
use Illuminate\Support\Facades\Storage;

/** The office's answers, common questions, many portfolios, the log, and bringing back what was deleted. */
class LearnKeepTest extends LearnTestCase
{
    private Subject $subject;

    private Student $me;

    private Teacher $teacher;

    protected function setUp(): void
    {
        parent::setUp();
        $this->me = $this->trainee(['batch_id' => Batch::named('B.Ed', '2026')->id]);
        $this->teacher = $this->teacher();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->teachers()->attach($this->teacher);
    }

    private function mate(int $n): Student
    {
        return $this->trainee(['ittc_id' => "22222222-2222-4222-8222-22222222222$n", 'code' => "M$n", 'name' => "Mate $n", 'batch_id' => $this->me->batch_id]);
    }

    private function file(string $name): File
    {
        Storage::disk('local')->put($path = "learn/$name.pdf", 'x');

        return File::create(['path' => $path, 'name' => $name, 'ext' => 'pdf', 'size' => 1]);
    }

    public function test_the_office_answers_and_makes_it_a_common_question(): void
    {
        $question = Question::create(['subject_id' => $this->subject->id, 'student_id' => $this->me->id, 'body' => 'When is the exam?']);
        $question->others()->attach($mate = $this->mate(1));
        $to = "/staff/lms/questions/$question->id";
        $this->staff()->post($to, ['body' => ''])->assertSessionHasErrors('body');
        $this->staff()->post($to, ['body' => 'In June.'])->assertSessionHas('ok');
        $this->assertSame([1, 1], [Notice::of($this->me)->where('kind', 'answer')->count(), Notice::of($mate)->count()]);
        $this->as($this->me)->get("/learn/questions/$question->id")->assertOk()->assertSee('In June.')->assertSee('The office')->assertDontSee('Staff Member');
        $this->getJson("/learn/questions/$question->id")->assertJsonPath('question.answers.0.body', 'In June.');
        $this->staff()->get('/staff/lms/questions?show=done')->assertOk()->assertSee('অফিস');

        $this->staff()->get("/staff/lms/faqs/form?from=$question->id")->assertOk()->assertSee('When is the exam?')->assertSee('In June.');
        $other = Subject::create(['name' => 'অন্য']);
        $other->batches()->attach(Batch::named('B.Ed', '2020'));
        foreach ([[$this->subject->id, 'exam'], [$this->subject->id, 'books'], [null, 'office'], [$other->id, 'secret']] as [$subject, $title]) {
            $this->staff()->post('/staff/lms/faqs/form', ['title' => "Q $title", 'body' => "- A $title\n- B", 'subject_id' => $subject, 'is_published' => 1])->assertSessionHasNoErrors();
        }
        $this->as($this->me)->get('/learn/questions/common')->assertOk()->assertSeeInOrder(['Q office', 'Q exam', 'Q books'])->assertDontSee('Q secret')->assertSee('<li>A exam</li>', false);
        $this->get('/learn/questions/common?q=books')->assertSee('Q books')->assertDontSee('Q exam');
        $this->getJson('/learn/questions/common')->assertJsonPath('groups.1.title', 'Psychology')->assertJsonPath('groups.1.rows.0.title', 'Q exam');
        $this->get('/learn/questions')->assertSee('/learn/questions/common');
        $this->get('/learn/questions/ask')->assertSee('/learn/questions/common');
        $books = Faq::firstWhere('title', 'Q books');
        $this->staff()->post("/staff/lms/faqs/$books->id/move", ['to' => 'up']);
        $this->as($this->teacher)->get('/learn/questions/common')->assertOk()->assertSeeInOrder(['Q books', 'Q exam']);
        $this->staff()->post("/staff/lms/faqs/form/$books->id", ['title' => 'Q books', 'body' => 'x', 'subject_id' => $this->subject->id]);
        $this->as($this->me)->get('/learn/questions/common')->assertDontSee('Q books');
        $this->staff()->get('/staff/lms/faqs?subject='.$this->subject->id)->assertOk()->assertSee('Q books')->assertDontSee('Q office');
        $this->staff()->delete("/staff/lms/faqs/$books->id")->assertSessionHas('ok');
        $this->assertSame(3, Faq::count());
    }

    public function test_a_lesson_comes_back_with_all_that_went_with_it(): void
    {
        $chapter = $this->subject->chapters()->create(['title' => 'এক']);
        $file = $this->file('one');
        [$a, $b] = [$chapter->lessons()->create(['title' => 'ক', 'kind' => 'file', 'file_id' => $file->id, 'position' => 1]), $chapter->lessons()->create(['title' => 'খ', 'kind' => 'text', 'body' => 'x', 'position' => 2])];
        $gone = $this->mate(1);
        foreach ([$this->me, $gone] as $one) {
            Progress::create(['student_id' => $one->id, 'lesson_id' => $a->id, 'done_at' => now()]);
        }
        $material = $this->subject->materials()->create(['lesson_id' => $a->id, 'kind' => 'link', 'title' => 'ম', 'link' => 'https://x.test']);
        $bank = BankQuestion::create(['subject_id' => $this->subject->id, 'chapter_id' => $chapter->id, 'body' => '?', 'options' => ['a', 'b']]);
        $this->staff()->delete("/staff/lms/lessons/$a->id");
        $this->staff()->delete("/staff/lms/lessons/$b->id");
        $this->assertSame([0, 0, null, null], [Lesson::count(), $this->subject->chapters()->count(), $material->refresh()->lesson_id, $bank->refresh()->chapter_id]);
        Storage::disk('local')->assertExists($file->path);
        $gone->delete();

        [$first, $last] = [Binned::firstWhere('title', 'ক'), Binned::firstWhere('title', 'খ')];
        $this->staff()->get('/staff/lms/trash')->assertOk()->assertSee('ক')->assertSee('আর ৩০ দিন');
        $this->staff()->post('/staff/lms/trash', ['ids' => [$first->id]])->assertSessionHas('notice', 'ক: আগে “খ” ফিরিয়ে আনুন, এটি তার ভেতরের।');
        $this->staff()->post('/staff/lms/trash', ['ids' => [$first->id, $last->id]])->assertSessionHas('ok');
        $this->assertSame([$a->id, $b->id], $this->subject->lessons()->get()->modelKeys());
        $this->assertSame([[$this->me->id], $a->id, $chapter->id, $file->id], [Progress::pluck('student_id')->all(), $material->refresh()->lesson_id, $bank->refresh()->chapter_id, $a->refresh()->file_id]);
        $this->assertSame(0, Binned::count());

        // For good, and by itself after thirty days.
        $this->staff()->delete("/staff/lms/lessons/$a->id");
        $this->staff()->delete('/staff/lms/trash', ['ids' => [Binned::sole()->id]]);
        Storage::disk('local')->assertMissing($file->path);
        $this->staff()->delete("/staff/lms/lessons/$b->id");
        $this->travel(31)->days();
        $this->artisan('site:empty-trash');
        $this->assertSame([0, 0], [Binned::count(), File::count()]);
    }

    public function test_other_things_come_back_too(): void
    {
        // A question whose teacher is gone, a quiz with its questions, a school with its trainees, and a whole subject.
        $question = Question::create(['subject_id' => $this->subject->id, 'student_id' => $this->me->id, 'body' => 'Why?']);
        $answer = $question->answers()->create(['teacher_id' => $this->teacher->id, 'body' => 'So.', 'voice_id' => $this->file('voice')->id]);
        $question->others()->attach($this->mate(1));
        $bank = BankQuestion::create(['subject_id' => $this->subject->id, 'body' => '?', 'options' => ['a', 'b']]);
        $quiz = Quiz::create(['subject_id' => $this->subject->id, 'title' => 'কুইজ', 'opens_at' => now()->subDays(2), 'closes_at' => now()->subDay()]);
        $quiz->questions()->attach($bank);
        $school = School::create(['name' => 'স্কুল']);
        $this->me->update(['school_id' => $school->id]);
        $this->as($this->teacher)->delete("/learn/questions/$question->id")->assertSessionHas('ok');
        $this->assertSame($this->teacher->name, Binned::sole()->by);
        $this->staff()->delete("/staff/lms/quiz/$quiz->id")->assertSessionHas('ok');
        $this->staff()->delete("/staff/lms/school/$school->id");
        $this->assertNull($this->me->refresh()->school_id);
        $this->teacher->delete();
        $this->staff()->post('/staff/lms/trash', ['ids' => Binned::pluck('id')->all()])->assertSessionHas('ok');
        $this->assertSame([1, null, 1, [$bank->id], $school->id], [$question->fresh()->others()->count(), Answer::find($answer->id)->teacher_id, File::count(), $quiz->fresh()->questions->modelKeys(), $this->me->refresh()->school_id]);

        $this->staff()->delete("/staff/lms/subjects/{$this->subject->id}")->assertSessionHas('ok');
        $this->assertSame([0, 0, 0], [Question::count(), Quiz::count(), BankQuestion::count()]);
        $this->staff()->post('/staff/lms/trash', ['ids' => [Binned::sole()->id]])->assertSessionHas('ok');
        $this->assertSame([1, 1, 1, [$bank->id]], [Question::count(), Answer::count(), Quiz::count(), $quiz->fresh()->questions->modelKeys()]);
        // A notice whose time went by does not go out by itself.
        $post = Post::create(['title' => 'T', 'body' => 'x', 'to' => ['all'], 'who' => 'All', 'goes_at' => now()->addHour()]);
        $this->staff()->delete("/staff/lms/notices/$post->id");
        $this->travel(2)->hours();
        $this->staff()->post('/staff/lms/trash', ['ids' => [Binned::sole()->id]])->assertSessionHas('ok');
        $this->assertSame('draft', $post->fresh()->state());
        // What a trainee takes back is not kept.
        $own = Question::create(['subject_id' => $this->subject->id, 'student_id' => $this->me->id, 'body' => 'Mine']);
        $this->as($this->me)->delete("/learn/questions/$own->id/mine");
        $this->assertSame(0, Binned::count());
    }

    public function test_a_subject_with_trainees_records_is_not_deleted(): void
    {
        $address = "/staff/lms/subjects/{$this->subject->id}";
        $quiz = Quiz::create(['subject_id' => $this->subject->id, 'title' => 'কুইজ', 'opens_at' => now()->subDays(2), 'closes_at' => now()->subDay()]);
        $attempt = $quiz->attempts()->create(['student_id' => $this->me->id, 'subject_id' => $this->subject->id, 'sheet' => [], 'out_of' => 1]);
        $this->staff()->delete($address)->assertSessionHas('notice');
        $attempt->delete();
        $grade = Grade::create(['subject_id' => $this->subject->id, 'student_id' => $this->me->id]);
        $this->staff()->delete($address)->assertSessionHas('notice');
        $grade->delete();
        $roll = RollCall::create(['subject_id' => $this->subject->id, 'day' => today(), 'starts_at' => '10:00', 'who' => 'All']);
        $this->staff()->delete($address)->assertSessionHas('notice');
        $roll->delete();
        $this->staff()->delete($address)->assertSessionHas('ok');
    }

    public function test_many_portfolios_on_one_page(): void
    {
        $mate = $this->mate(1);
        $school = School::create(['name' => 'School']);
        $mate->update(['school_id' => $school->id]);
        foreach ([$this->me, $mate] as $one) {
            Taught::create(['student_id' => $one->id, 'day' => today(), 'class' => '6', 'topic' => "Topic of $one->name"]);
        }
        $this->mate(2);
        $this->staff()->get('/staff/lms/schools/portfolios')->assertOk()->assertSee("portfolios?batch={$this->me->batch_id}")->assertSee("portfolios?school=$school->id");
        $this->staff()->get("/staff/lms/portfolios?batch={$this->me->batch_id}")->assertOk()->assertSee('Topic of Mate 1')->assertSee("Topic of {$this->me->name}")->assertDontSee('Mate 2');
        $this->staff()->get("/staff/lms/portfolios?school=$school->id")->assertOk()->assertDontSee("Topic of {$this->me->name}");
        $this->staff()->get('/staff/lms/portfolios?batch=999')->assertNotFound();
    }

    public function test_the_log_of_the_lms(): void
    {
        Activity::create(['staff_id' => 'x', 'staff_name' => 'Old One', 'action' => 'changed', 'subject' => 'LMS বিষয়: পুরোনো']);
        Activity::create(['staff_id' => 'x', 'staff_name' => 'Other', 'action' => 'changed', 'subject' => 'খবর: নয়']);
        $material = $this->subject->materials()->create(['kind' => 'link', 'title' => 'লিংক', 'link' => 'https://x.test']);
        $this->staff()->delete("/staff/lms/materials/$material->id");
        $this->assertTrue((bool) Activity::latest('id')->first()->is_lms);
        $this->staff()->get('/staff/lms/log')->assertOk()->assertSee('পুরোনো')->assertSee('লিংক')->assertDontSee('খবর: নয়');
        $this->staff()->get('/staff/lms/log?did=deleted')->assertSee('লিংক')->assertDontSee('পুরোনো');
        $this->staff()->get('/staff/lms/log?who=Old+One')->assertSee('পুরোনো')->assertDontSee('লিংক');
        $this->staff()->get('/staff/lms/log?q='.urlencode('লিংক').'&day='.today()->toDateString())->assertSee('লিংক')->assertDontSee('পুরোনো');
        $this->assertSame(0, Material::count());
    }
}
