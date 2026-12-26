<?php

namespace Tests\Feature;

use App\Models\Learn\Answer;
use App\Models\Learn\Attempt;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassCover;
use App\Models\Learn\ClassLink;
use App\Models\Learn\ClassOff;
use App\Models\Learn\ClassTime;
use App\Models\Learn\File;
use App\Models\Learn\Grade;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\Question;
use App\Models\Learn\Quiz;
use App\Models\Learn\RollCall;
use App\Models\Learn\School;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Taught;
use App\Models\Learn\Teacher;
use Illuminate\Http\UploadedFile;

/** A teacher's pages as data, for the app: read, filled in and signed in to. */
class LearnTeacherJsonTest extends LearnTestCase
{
    private Teacher $me;

    private Student $one;

    private Subject $subject;

    protected function setUp(): void
    {
        parent::setUp();
        $batch = Batch::firstOrCreate(['course' => 'B.Ed', 'name' => '2026']);
        $this->one = $this->trainee(['batch_id' => $batch->id]);
        $this->me = $this->teacher();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->teachers()->attach($this->me);
        $this->subject->chapters()->create(['title' => 'অধ্যায়', 'title_en' => 'Chapter one'])->lessons()->create(['title' => 'পাঠ', 'title_en' => 'Lesson one', 'kind' => 'text', 'body' => 'Words', 'is_published' => false]);
        $this->travelTo(today()->setTime(11, 0));
        $this->as($this->me);
    }

    /** What the app sends back: every field as the form has it. */
    private function filled(array $form, array $with = []): array
    {
        $all = [];
        foreach ($form['fields'] as $f) {
            $all[$f['name']] = match ($f['kind']) {
                'points' => $f['rows'] ?? [], 'answers' => array_column($f['rows'] ?? [], 0), 'pick' => $f['picked'], 'file', 'files' => null, default => $f['value']
            };
        }

        return $with + array_filter($all, fn ($x) => $x !== null);
    }

    public function test_signing_in(): void
    {
        $this->flushSession();
        $this->getJson('/learn')->assertUnauthorized();
        $this->assertNotEmpty($this->getJson('/learn/login')->assertOk()->assertJson(['page' => 'login', 'open' => true])->json('csrf'));
        $this->postJson('/learn/login', ['who' => '01700000000', 'password' => 'wrong'])->assertUnprocessable()->assertJsonValidationErrors('who');
        // A trainee's own sign-in is on the app's first page: MY ITTC is not even asked here.
        $this->postJson('/learn/login', ['who' => 'ITTC-0001', 'password' => 'good-password'])->assertUnprocessable();
        $this->postJson('/learn/login', ['who' => '+88 01700-000000', 'password' => 'good-password'])->assertOk()->assertJson(['to' => 'learn']);
        $this->getJson('/learn')->assertJson(['page' => 'teacher.today', 'name' => 'Sample Teacher']);
        $this->getJson('/learn/login')->assertJson(['to' => 'learn']);
        $this->postJson('/learn/logout')->assertJson(['notice' => 'You have signed out.', 'to' => 'learn/login']);
        $this->getJson('/learn')->assertUnauthorized();

        // The office's password is for the first time only.
        $this->me->update(['must_change' => true]);
        $this->postJson('/learn/login', ['who' => '01700000000', 'password' => 'good-password'])->assertJson(['to' => 'learn/login/password']);
        $this->getJson('/learn/login/password')->assertJson(['page' => 'password']);
        $this->postJson('/learn/login/password', ['current' => 'good-password', 'new' => 'short', 'new_confirmation' => 'short'])->assertUnprocessable();
        $this->postJson('/learn/login/password', ['current' => 'good-password', 'new' => 'a-new-password', 'new_confirmation' => 'a-new-password'])->assertJson(['to' => 'learn']);
        $this->getJson('/learn')->assertOk();
        $this->flushSession();
        $this->getJson('/learn/login/password')->assertJson(['to' => 'learn/login']);
    }

    public function test_an_assignment_is_given_marked_and_published(): void
    {
        $form = $this->getJson("/learn/work/edit?subject={$this->subject->id}")->assertJson(['send' => 'learn/work/edit', 'press' => 'Give to the class', 'drop' => null])->json();
        $this->assertSame([['Content', '10'], ['Presentation', '5'], ['Language', '5']], collect($form['fields'])->firstWhere('name', 'rubric')['rows']);
        $this->postJson('/learn/work/edit', $this->filled($form))->assertUnprocessable()->assertJsonValidationErrors('title');
        $this->postJson('/learn/work/edit', $this->filled($form, ['title_en' => 'Case study', 'due_on' => today()->addDay()->toDateString()]))->assertJson(['ok' => 'Given to the class.', 'to' => 'learn/work/'.($task = Task::sole())->id]);
        $this->assertTrue($task->is_published && $task->counts);
        $this->assertSame($this->subject->id, $task->subject_id);

        $file = $this->pdf('a.pdf');
        $paper = $task->papers()->create(['student_id' => $this->one->id, 'state' => 'sent', 'first_at' => now(), 'sent_at' => now(), 'times' => 1]);
        $paper->files()->attach($file->id, ['position' => 0]);
        $this->getJson('/learn')->assertJson(['papers' => ['count' => 1, 'rows' => [['to' => "learn/work/paper/$paper->id", 'title' => 'Test Trainee', 'badge' => 'T', 'tag' => 'Today']]]]);
        $this->getJson('/learn/work')->assertJson(['rows' => [['go' => ['task', $task->id], 'tag' => '1 to mark', 'tone' => 'y']], 'next' => null]);
        $this->getJson("/learn/work/$task->id")->assertJson(['ready' => null, 'papers' => [['to' => "learn/work/paper/$paper->id"]], 'missing' => []]);
        $page = $this->getJson("/learn/work/paper/$paper->id")->assertJson(['title' => 'Test Trainee', 'state' => 'sent', 'points' => 20, 'cut' => 0, 'left' => null, 'pins' => [], 'rubric' => [['name' => 'Content', 'most' => 10, 'got' => null]]]);
        $this->get($page->json('pages.0.url'))->assertOk();
        $pin = ['f' => $file->id, 'p' => 1, 'x' => .5, 'y' => .25, 'k' => 'c', 't' => 'Why?'];
        $save = ['sent' => $page->json('sent'), 'marks' => ['8.5', '4', '5'], 'pins' => json_encode([$pin]), 'comment' => 'Good', 'do' => 'save'];
        $this->postJson("/learn/work/paper/$paper->id", ['marks' => ['11']] + $save)->assertUnprocessable();
        $this->postJson("/learn/work/paper/$paper->id", $save)->assertJson(['to' => "learn/work/$task->id"]);
        $this->getJson("/learn/work/paper/$paper->id")->assertJson(['state' => 'draft', 'tag' => 'Draft', 'pins' => [$pin], 'comment' => 'Good', 'rubric' => [['got' => 8.5]]]);
        $this->getJson("/learn/work/$task->id")->assertJson(['ready' => '1 mark is ready.', 'papers' => [['tag' => 'Draft']]]);
        $this->postJson("/learn/work/$task->id/publish")->assertJson(['ok' => '1 mark published.']);
        $this->assertSame('done', $paper->refresh()->state);
        $this->getJson("/learn/work/edit/$task->id")->assertJson(['drop' => ['to' => "learn/work/$task->id"]]);
        $this->deleteJson("/learn/work/$task->id")->assertJson(['ok' => null, 'notice' => 'Papers have come for it, so it cannot be deleted. You can hide it.']);
    }

    public function test_the_bank_and_a_quiz(): void
    {
        $of = $this->subject->id;
        $form = $this->getJson("/learn/quizzes/bank/$of")->assertJson(['send' => "learn/quizzes/bank/$of", 'many' => ['press' => 'Add them all', 'fields' => [['name' => 'many', 'kind' => 'area']]]])->json();
        $this->postJson("/learn/quizzes/bank/$of", $this->filled($form, ['body' => 'Which?', 'options' => ['Wrong', 'Right', '', ''], 'right' => 1]))->assertJson(['to' => "learn/quizzes/bank/$of"]);
        $q = BankQuestion::sole();
        $this->assertSame(['Right', 'Wrong'], $q->options);
        $this->postJson("/learn/quizzes/bank/$of", ['many' => "1. Two?\na) One\n*b) Two"])->assertJson(['ok' => '1 question is added.']);
        $this->getJson('/learn/quizzes/bank?q=Which')->assertJson(['of' => $of, 'rows' => [['to' => "learn/quizzes/bank/$of/$q->id", 'title' => 'Which?', 'sub' => 'Right']]])->assertJsonCount(1, 'rows');
        $this->getJson("/learn/quizzes/bank/$of/$q->id")->assertJson(['many' => null, 'drop' => ['to' => "learn/quizzes/bank/$of/$q->id"]]);

        $form = $this->getJson("/learn/quizzes/edit?subject=$of")->assertJson(['send' => "learn/quizzes/edit?subject=$of"])->json();
        $this->assertSame(['Without a chapter'], array_column(collect($form['fields'])->firstWhere('kind', 'pick')['groups'], 'title'));
        $this->postJson("/{$form['send']}", $this->filled($form, ['title_en' => 'Quiz one', 'questions' => [$q->id]]))->assertJson(['to' => 'learn/quizzes/'.($quiz = Quiz::sole())->id]);
        $this->getJson("/learn/quizzes/$quiz->id")->assertJson(['average' => 'Nobody has taken it yet.', 'attempts' => [], 'missing' => [['title' => 'Test Trainee']]]);
        Attempt::create(['quiz_id' => $quiz->id, 'subject_id' => $of, 'student_id' => $this->one->id, 'sheet' => $sheet = Attempt::sheet(collect([$q])), 'answers' => [$sheet[0]['right']], 'out_of' => 1, 'score' => 1, 'done_at' => now()]);
        $this->getJson("/learn/quizzes/$quiz->id")->assertJson(['part' => 100, 'attempts' => [['title' => 'Test Trainee', 'tag' => '1 / 1']], 'hard' => [['name' => 'Which?', 'part' => 100]], 'missing' => []]);
        // Someone has taken it: its questions stay.
        $kinds = array_column($this->getJson("/learn/quizzes/edit/$quiz->id")->json('fields'), 'kind');
        $this->assertNotContains('pick', $kinds);
        $this->getJson('/learn/quizzes')->assertJson(['rows' => [['tag' => '1 has taken it']], 'subjects' => [['id' => $of]]]);
    }

    public function test_lessons_materials_and_questions(): void
    {
        $of = $this->subject->id;
        $lesson = Lesson::sole();
        $this->getJson('/learn/subjects')->assertJson(['subjects' => [['name' => 'Psychology', 'lessons' => '1 lesson']]]);
        $this->getJson("/learn/subjects/$of")->assertJson(['add' => null, 'chapters' => [['lessons' => [['hidden' => true]]]]]);
        $this->getJson("/learn/subjects/$of/edit-lesson")->assertNotFound();
        $this->setting('teachers_add', '1');
        $this->getJson("/learn/subjects/$of")->assertJson(['add' => ['to' => "learn/subjects/$of/edit-lesson"]]);
        $this->getJson("/learn/subjects/lesson/$lesson->id")->assertJson(['done' => false, 'note' => null, 'edit' => "learn/subjects/$of/edit-lesson/$lesson->id", 'body' => 'Words']);
        $form = $this->getJson("/learn/subjects/$of/edit-lesson/$lesson->id")->assertJson(['title' => 'Change the lesson'])->json();
        $this->postJson("/{$form['send']}", $this->filled($form, ['title_en' => 'Another']))->assertJson(['ok' => 'Saved.', 'to' => "learn/subjects/lesson/$lesson->id"]);
        $this->assertSame('Another', $lesson->refresh()->title_en);

        $form = $this->getJson("/learn/subjects/$of/edit-material?lesson=$lesson->id")->json();
        $this->assertSame((string) $lesson->id, collect($form['fields'])->firstWhere('name', 'lesson')['value']);
        $this->post("/{$form['send']}", $this->filled($form, ['files' => [UploadedFile::fake()->createWithContent('Notes.pdf', '%PDF-1.4 x'), UploadedFile::fake()->createWithContent('More.pdf', '%PDF-1.4 y')]]), ['Accept' => 'application/json'])
            ->assertJson(['ok' => '2 materials added.', 'to' => "learn/subjects/$of?show=materials"]);
        $m = Material::first();
        $this->getJson("/learn/materials/$m->id")->assertJson(['starred' => false, 'edit' => "learn/subjects/$of/edit-material/$m->id", 'file' => ['keep' => true]]);
        $this->getJson('/learn/materials')->assertJsonCount(2, 'rows')->assertJsonMissing(['saved', 'Saved']);
        $form = $this->getJson("/learn/subjects/$of/edit-material/$m->id")->json();
        $this->assertSame('files[0]', collect($form['fields'])->firstWhere('kind', 'file')['name']);

        $q = Question::create(['subject_id' => $of, 'student_id' => $this->one->id, 'body' => 'Why?', 'is_anonymous' => false]);
        $this->getJson('/learn')->assertJson(['asked' => ['count' => 1, 'questions' => [['body' => 'Why?', 'mine' => false]]]]);
        $this->postJson("/learn/questions/$q->id", ['body' => 'So.'])->assertJson(['ok' => 'Your answer is sent.']);
        $a = Answer::sole();
        $this->postJson("/learn/questions/$q->id/pin")->assertOk();
        $this->postJson("/learn/questions/$q->id/best/$a->id")->assertOk();
        $this->getJson("/learn/questions/$q->id")->assertJson(['can_delete' => true, 'question' => ['pinned' => true, 'answers' => [['id' => $a->id, 'best' => true]]]]);
        $this->deleteJson("/learn/questions/$q->id/$a->id")->assertJson(['ok' => 'The answer is deleted.']);
        $this->deleteJson("/learn/questions/$q->id")->assertJson(['to' => 'learn/questions']);
    }

    public function test_the_roll_the_marks_and_observing(): void
    {
        $class = ClassTime::create(['subject_id' => $this->subject->id, 'weekday' => today()->dayOfWeek, 'starts_at' => '10:30', 'ends_at' => '11:20', 'room' => '201']);
        $to = "learn/attendance/$class->id/".today()->toDateString();
        $this->getJson('/learn')->assertJson(['rolls' => ['count' => 1, 'next' => ['to' => $to, 'title' => 'Psychology']], 'classes' => [['call' => $to, 'sub' => 'Room 201']]]);
        $this->getJson('/learn/routine')->assertJsonFragment(['call' => $to]);
        $this->getJson("/$to")->assertJson(['states' => [['p', 'Here'], ['l', 'Late'], ['a', 'Absent']], 'students' => [['id' => $this->one->id, 'title' => 'Test Trainee', 'state' => 'p']]]);
        $this->postJson("/$to", ['state' => [$this->one->id => 'x']])->assertUnprocessable();
        $this->postJson("/$to", ['state' => [$this->one->id => 'l']])->assertJson(['ok' => 'The attendance is saved.']);
        $this->assertSame('l', RollCall::sole()->students()->value('state'));
        $this->getJson("/$to")->assertJson(['students' => [['state' => 'l']]]);

        $batch = $this->one->batch_id;
        $page = $this->getJson('/learn/marks')->assertJson(['of' => $this->subject->id, 'batch' => $batch, 'parts' => [['key' => 'task', 'name' => 'Assignments', 'most' => 20]], 'rows' => [['id' => $this->one->id, 'typed' => ['', '', '', ''], 'total' => '–']]]);
        $this->putJson("/learn/marks/{$this->subject->id}/$batch", ['marks' => [$this->one->id => ['task' => '99']]])->assertUnprocessable();
        $this->putJson("/learn/marks/{$this->subject->id}/$batch", ['marks' => [$this->one->id => array_combine(array_column($page->json('parts'), 'key'), ['15.5', '8', '20', '30'])]])->assertJson(['ok' => 'Saved. The office publishes the result.']);
        $this->assertEquals(15.5, Grade::sole()->typed['task']);
        $this->getJson('/learn/marks')->assertJson(['rows' => [['typed' => ['15.5', '8', '20', '30'], 'total' => '73.5']]]);

        $this->getJson('/learn/teaching')->assertJson(['waiting' => [], 'trainees' => []]);
        $school = School::create(['name' => 'স্কুল', 'name_en' => 'School one', 'teacher_id' => $this->me->id]);
        $this->one->update(['school_id' => $school->id]);
        $taught = Taught::create(['student_id' => $this->one->id, 'school_id' => $school->id, 'day' => today(), 'topic' => 'Nouns', 'class' => 'Six', 'steps' => 'Ask']);
        $to = "learn/teaching/observe/{$this->one->id}";
        $this->getJson('/learn/teaching')->assertJson(['waiting' => [['to' => "$to/$taught->id", 'title' => 'Test Trainee']], 'trainees' => [['id' => $this->one->id]]]);
        $this->getJson("/$to")->assertJson(['id' => null, 'day' => today()->toDateString(), 'most' => 10, 'points' => []])->assertJsonCount(5, 'lines');
        $this->getJson("/$to/$taught->id")->assertJson(['id' => $taught->id, 'plan' => [['text' => 'Ask']]]);
        $this->postJson("/$to/$taught->id", ['points' => [8, 7, 9, 8]])->assertUnprocessable();
        $this->postJson("/$to/$taught->id", ['points' => [8, 7, 9, 8, 9], 'comment' => 'Clear'])->assertNoContent();
        $this->getJson("/learn/teaching/$taught->id")->assertJson(['observe' => "$to/$taught->id", 'can_delete' => false, 'seen' => ['score' => '41']]);
        $this->getJson("/learn/teaching/portfolio/{$this->one->id}")->assertJson(['classes' => [['title' => 'Nouns']]]);
    }

    private function pdf(string $name): File
    {
        return File::keep(UploadedFile::fake()->createWithContent($name, '%PDF-1.4 x'), ['pdf']);
    }

    public function test_a_teacher_gives_the_link_of_an_online_class(): void
    {
        $this->travelTo('2027-01-05 09:15:00'); // a Tuesday
        $class = ClassTime::create(['subject_id' => $this->subject->id, 'weekday' => 2, 'starts_at' => '10:00', 'ends_at' => '11:00', 'room' => '201']);
        $to = "learn/routine/$class->id/2027-01-05";
        $this->getJson('/learn')->assertJson(['classes' => [['link' => $to, 'linked' => false, 'join' => null]]]);
        $form = $this->getJson("/$to")->assertOk()->assertJson(['page' => 'teacher.edit-link', 'send' => $to, 'sub' => 'Psychology, Tuesday 5 January, 10:00 AM'])->json();
        $this->assertSame([['link', ''], ['for', 'week']], array_map(fn ($f) => [$f['name'], $f['value']], $form['fields']));
        $this->postJson("/$to", ['link' => 'the usual room', 'for' => 'week'])->assertUnprocessable()->assertJsonValidationErrors('link');
        $this->postJson("/$to", ['link' => 'http://meet.example.com/a', 'for' => 'week'])->assertUnprocessable();
        // Without its https://, for every week.
        $this->postJson("/$to", ['link' => ' meet.example.com/abc ', 'for' => 'week'])->assertOk()->assertJson(['ok' => 'The link is saved.', 'to' => 'learn/routine?from=2027-01-05']);
        $this->assertSame('https://meet.example.com/abc', $class->fresh()->link);
        // A whole invitation, for one day.
        $this->postJson("/$to", ['link' => "Join the meeting\nhttps://zoom.example.com/j/9?pwd=x.\nPasscode: 1", 'for' => 'day'])->assertOk();
        $this->assertSame('https://meet.example.com/abc', $class->fresh()->link);
        $this->getJson('/learn')->assertJson(['classes' => [['linked' => true, 'join' => 'https://zoom.example.com/j/9?pwd=x']]]);
        $this->getJson("/$to")->assertJsonPath('fields.1.value', 'day')->assertJsonPath('fields.0.value', 'https://zoom.example.com/j/9?pwd=x');
        $this->get('/learn/routine?from=2027-01-12')->assertOk()->assertSee('Change the class link');
        $this->getJson("/learn/routine/$class->id/2027-01-12")->assertJsonPath('fields.0.value', 'https://meet.example.com/abc')->assertJsonPath('fields.1.value', 'week');
        $this->as($this->one)->get('/learn')->assertSee('zoom.example.com')->assertDontSee('class link');
        $this->get("/$to")->assertNotFound();
        // Not online on that day, though it is on others; then as on the others again.
        $this->as($this->me)->postJson("/$to", ['link' => '', 'for' => 'day'])->assertJson(['ok' => 'The class is not online now.']);
        $this->getJson('/learn')->assertJson(['classes' => [['linked' => false, 'join' => null, 'sub' => 'Room 201, starts in 45 minutes']]]);
        $this->postJson("/$to", ['link' => 'https://meet.example.com/abc', 'for' => 'day'])->assertOk();
        $this->assertSame(0, ClassLink::count());

        // Who stands in gives a link for that day only, and it goes when the class is given back.
        $other = $this->teacher(['name_en' => 'Another Teacher', 'phone' => '01700000001']);
        ClassCover::put($class, today(), $other);
        $this->getJson("/$to")->assertNotFound();
        $this->as($other)->getJson("/$to")->assertJsonCount(1, 'fields')->assertJson(['note' => 'It is for this day only.']);
        $this->get("/$to")->assertOk()->assertSee('It is for this day only.')->assertDontSee('name="for"', false);
        $this->postJson("/$to", ['link' => 'https://meet.example.com/other', 'for' => 'week'])->assertOk();
        $this->assertSame(['https://meet.example.com/abc', 'https://meet.example.com/other'], [$class->fresh()->link, ClassLink::sole()->link]);
        $this->getJson("/learn/routine/$class->id/2027-01-12")->assertNotFound();
        ClassCover::put($class, today(), null);
        $this->assertSame(0, ClassLink::count());

        // The office's change is for every week, and for the days that had their own.
        $this->as($this->me)->postJson("/$to", ['link' => 'https://meet.example.com/day', 'for' => 'day'])->assertOk();
        $this->staff()->get("/staff/lms/routine/class/$class->id?day=2027-01-05")->assertOk()->assertSee('শিক্ষক আলাদা লিংক দিয়েছেন')->assertSee('meet.example.com/abc');
        $this->staff()->post("/staff/lms/routine/class/$class->id", ['subject_id' => $this->subject->id, 'every' => 'week', 'weekday' => 2, 'starts_at' => '10:00', 'ends_at' => '11:00', 'link' => 'https://meet.example.com/abc'])->assertSessionHasNoErrors();
        $this->assertSame(1, ClassLink::count());
        $this->staff()->post("/staff/lms/routine/class/$class->id", ['subject_id' => $this->subject->id, 'every' => 'week', 'weekday' => 2, 'starts_at' => '10:00', 'ends_at' => '11:00', 'link' => 'https://meet.example.com/new'])->assertSessionHasNoErrors();
        $this->assertSame(0, ClassLink::count());
        // Neither when it is cancelled nor when it is over.
        ClassOff::create(['class_id' => $class->id, 'day' => '2027-01-05']);
        $this->as($this->me)->getJson("/$to")->assertNotFound();
        ClassOff::query()->delete();
        $this->travelTo('2027-01-05 11:30:00');
        $this->postJson("/$to", ['link' => '', 'for' => 'week'])->assertNotFound();
        $this->getJson('/learn')->assertJson(['classes' => [['link' => null]]]);
    }
}
