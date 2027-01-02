<?php

namespace Tests\Feature;

use App\Models\Learn\BankQuestion;
use App\Models\Learn\ClassTime;
use App\Models\Learn\File;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\Notice;
use App\Models\Learn\Paper;
use App\Models\Learn\Question;
use App\Models\Learn\Quiz;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Taught;
use App\Support\LearnSync;
use Illuminate\Http\UploadedFile;

/** The same pages as data, for the app. */
class LearnJsonTest extends LearnTestCase
{
    private Student $me;

    private Subject $subject;

    private Lesson $lesson;

    protected function setUp(): void
    {
        parent::setUp();
        $this->me = $this->trainee();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->teachers()->attach($this->teacher());
        $chapter = $this->subject->chapters()->create(['title' => 'অধ্যায়', 'title_en' => 'Chapter one']);
        $this->lesson = $chapter->lessons()->create(['title' => 'পাঠ', 'title_en' => 'Lesson one', 'kind' => 'video', 'link' => 'https://youtu.be/abcdefghijk', 'length' => 12]);
        $chapter->lessons()->create(['title' => 'পরে', 'title_en' => 'Lesson two', 'kind' => 'text', 'opens_on' => today()->addDays(2)]);
        $this->as($this->me);
    }

    private function task(array $of = []): Task
    {
        return Task::create($of + ['subject_id' => $this->subject->id, 'title' => 'কেস স্টাডি', 'title_en' => 'Case study', 'body' => 'Write.', 'due_on' => today()->addDays(3), 'rubric' => [['Content', 10], ['Language', 5]]]);
    }

    private function quiz(): Quiz
    {
        $quiz = Quiz::create(['subject_id' => $this->subject->id, 'title' => 'কুইজ', 'title_en' => 'Quiz one', 'opens_at' => now()->subHour(), 'closes_at' => now()->addDay(), 'minutes' => 10, 'tells_now' => true]);
        $quiz->questions()->attach(BankQuestion::create(['subject_id' => $this->subject->id, 'chapter_id' => $this->lesson->chapter_id, 'body' => 'Which?', 'options' => ['The right one', 'Another'], 'why' => 'Because', 'in_practice' => true]));

        return $quiz;
    }

    public function test_the_first_page_has_all_that_waits(): void
    {
        $this->travelTo(today()->setTime(10, 0));
        $this->as($this->me);
        $task = $this->task();
        $quiz = $this->quiz();
        ClassTime::create(['subject_id' => $this->subject->id, 'weekday' => today()->dayOfWeek, 'starts_at' => '10:30', 'ends_at' => '11:20', 'room' => '201']);
        $day = $this->getJson('/learn')->assertOk()->assertJson([
            'page' => 'today', 'name' => 'Test Trainee', 'fee' => null, 'unread' => 0,
            'next' => ['go' => ['lesson', $this->lesson->id], 'title' => 'Lesson one', 'sub' => 'Video, 12 min', 'subject' => ['name' => 'Psychology', 'part' => 0]],
            'tasks' => ['count' => 1, 'rows' => [['go' => ['task', $task->id], 'title' => 'Case study', 'sub' => 'Psychology, 3 days left', 'tag' => 'To do', 'tone' => 'y']]],
            'quizzes' => ['count' => 1, 'rows' => [['go' => ['quiz', $quiz->id], 'tag' => 'Start']]],
            'classes' => [['title' => 'Psychology', 'from' => '10:30 AM', 'to' => '11:20 AM', 'sub' => 'Sample Teacher, Room 201, starts in 30 minutes', 'off' => false, 'past' => false]],
            'attendance' => ['part' => null, 'need' => 75], 'finished' => ['done' => 0], 'news' => null,
        ])->assertJsonCount(7, 'week');
        $this->assertGreaterThan(0, $day->json('finished.all'));
        $this->assertFalse($day->json('tasks.rows.0.late'));
        $this->assertNotEmpty($day->json('csrf'));
        $this->getJson('/bn/learn')->assertJson(['next' => ['title' => 'পাঠ'], 'classes' => [['from' => '১০:৩০ AM']]]);
        // The page itself is as it was.
        $this->get('/learn')->assertOk()->assertSee('<!doctype html>', false)->assertSee('Case study');
        $this->getJson('/learn/routine')->assertJson(['days' => [['today' => true, 'classes' => [['title' => 'Psychology']]]]]);
    }

    public function test_subjects_lessons_and_materials(): void
    {
        $id = $this->lesson->id;
        $file = File::keep(UploadedFile::fake()->createWithContent('Notes.pdf', '%PDF-1.4 x'), ['pdf']);
        $pdf = Material::create(['subject_id' => $this->subject->id, 'lesson_id' => $id, 'kind' => 'pdf', 'title' => 'নোট', 'title_en' => 'Notes', 'file_id' => $file->id, 'is_downloadable' => false]);
        $note = Material::create(['subject_id' => $this->subject->id, 'kind' => 'note', 'title' => 'Read', 'body' => 'Words']);
        $this->getJson('/learn/subjects')->assertJson(['subjects' => [['id' => $this->subject->id, 'by' => 'Sample Teacher', 'lessons' => '1 lesson', 'done' => '0% done']]]);
        $this->getJson("/learn/subjects/{$this->subject->id}")->assertJson(['tab' => 'lessons', 'chapters' => [['title' => 'Chapter one', 'here' => true, 'done' => 0, 'lessons' => [['id' => $id, 'here' => true, 'opens' => null], ['done' => false, 'opens' => 'Opens on '.today()->addDays(2)->format('j F')]]]]]);
        $this->getJson("/learn/subjects/{$this->subject->id}?show=materials")->assertJsonCount(2, 'rows');
        $this->getJson("/learn/subjects/lesson/$id")->assertJson(['video' => 'abcdefghijk', 'done' => false, 'note' => null, 'next' => null, 'subject' => ['name' => 'Psychology'], 'materials' => [['go' => ['material', $pdf->id], 'badge' => 'PDF']]]);
        $this->postJson("/learn/subjects/lesson/$id/done", ['done' => 1])->assertOk();
        $this->putJson("/learn/subjects/lesson/$id/note", ['note' => 'Mine'])->assertOk();
        $this->getJson("/learn/subjects/lesson/$id")->assertJson(['done' => true, 'note' => 'Mine']);
        $this->getJson('/learn/subjects/lesson/'.($id + 1))->assertNotFound();

        $this->postJson("/learn/materials/$note->id/star", ['on' => 1])->assertOk();
        $this->getJson('/learn/materials')->assertJsonCount(2, 'rows')->assertJson(['next' => null, 'rows' => [['title' => 'Read', 'starred' => true], ['title' => 'Notes', 'starred' => false]], 'kinds' => [['', 'All'], ['pdf', 'PDF']]]);
        $this->getJson("/learn/materials/$note->id")->assertJson(['body' => 'Words', 'file' => null, 'starred' => true, 'wait' => null]);
        // Not to be kept: it can be read, and there is nothing to download.
        $this->getJson("/learn/materials/$pdf->id")->assertJson(['file' => ['kind' => 'pdf', 'name' => 'Notes.pdf', 'keep' => false], 'download' => null]);
    }

    public function test_an_assignment_from_beginning_to_end(): void
    {
        $task = $this->task();
        $this->getJson("/learn/work/$task->id")->assertJson(['state' => 'none', 'points' => '15', 'sent' => null, 'result' => null, 'submit' => ['open' => true, 'shut' => false, 'most' => 20], 'rubric' => [['name' => 'Content', 'most' => '10', 'got' => null]]]);
        $this->postJson("/learn/work/$task->id")->assertUnprocessable()->assertJsonValidationErrors('pages');
        $this->post("/learn/work/$task->id", ['pages' => [UploadedFile::fake()->createWithContent('a.pdf', '%PDF-1.4 x')]], ['Accept' => 'application/json'])->assertOk()->assertExactJson(['ok' => 'Your work is submitted.', 'notice' => null, 'to' => "learn/work/$task->id"]);
        $sent = $this->getJson("/learn/work/$task->id")->assertJson(['state' => 'sent', 'submit' => ['open' => true]])->assertJsonCount(1, 'sent.pages');
        $this->get($sent->json('sent.pages.0.url'))->assertOk()->assertHeader('content-type', 'application/pdf');
        // A draft of the teacher's is nobody's business yet.
        $paper = Paper::sole();
        $paper->update(['state' => 'draft', 'marks' => [9, 4], 'score' => 13, 'comment' => 'Secret']);
        $this->getJson("/learn/work/$task->id")->assertJson(['state' => 'sent', 'result' => null])->assertDontSee('Secret')->assertDontSee('"13"', false);
        $paper->update(['state' => 'done', 'published_at' => now(), 'comment' => 'Good', 'pins' => [['f' => 1, 'p' => 1, 'x' => .5, 'y' => .5, 'k' => 'ok', 't' => '']]]);
        $this->getJson("/learn/work/$task->id")->assertJson(['state' => 'done', 'result' => ['score' => '13', 'comment' => 'Good', 'pins' => [['k' => 'ok']]], 'rubric' => [['got' => '9', 'part' => 90]]]);
        $this->getJson('/learn/work')->assertJson(['waiting' => [], 'rows' => [['tag' => '13 / 15', 'tone' => 'g']], 'next' => null]);
        $this->getJson('/learn/marks')->assertJson(['grades' => [], 'tasks' => [['tag' => '13 / 15']]]);
        // Marked, but the marks are closed until the fee is paid.
        $this->fee('limit', ['lesson']);
        $this->me->update(['overdue' => 4000, 'overdue_since' => today()->subDays(30)]);
        $this->getJson("/learn/work/$task->id")->assertJson(['state' => 'hidden', 'result' => null, 'fee' => ['act' => 'limit']])->assertDontSee('Good')->assertDontSee('"13"', false);
        $this->getJson('/learn/marks')->assertJson(['page' => 'closed', 'shut' => true]);
    }

    public function test_a_quiz_never_says_what_is_right_before_its_end(): void
    {
        $quiz = $this->quiz();
        $this->getJson('/learn/quizzes')->assertJson(['open' => [['go' => ['quiz', $quiz->id]]], 'practice' => [['id' => $this->subject->id, 'sub' => '1 question']], 'rows' => []]);
        $this->getJson("/learn/quizzes/$quiz->id")->assertJson(['page' => 'quiz', 'open' => true])->assertDontSee('Which?');
        $this->postJson("/learn/quizzes/$quiz->id/start")->assertJson(['to' => "learn/quizzes/$quiz->id"]);
        $on = $this->getJson("/learn/quizzes/$quiz->id")->assertJson(['page' => 'answer', 'questions' => [['body' => 'Which?', 'mine' => null]]])->assertDontSee('Because');
        $this->assertSame(['body', 'options', 'mine'], array_keys($on->json('questions.0')));
        $this->assertGreaterThan(590, $on->json('left'));
        $right = array_search('The right one', $on->json('questions.0.options'));
        $id = $on->json('attempt');
        $this->postJson("/learn/quizzes/answers/$id", ['save' => 1, 'a' => [$right]])->assertOk()->assertJsonStructure(['left']);
        $this->getJson("/learn/quizzes/$quiz->id")->assertJson(['questions' => [['mine' => $right]]]);
        $this->postJson("/learn/quizzes/answers/$id")->assertJson(['to' => "learn/quizzes/$quiz->id"]);
        $this->getJson("/bn/learn/quizzes/$quiz->id")->assertJson(['page' => 'result', 'score' => '১', 'part' => 100, 'practice' => null, 'answers' => [['ok' => true, 'mine' => 'The right one', 'why' => 'Because']]]);

        $to = $this->postJson("/bn/learn/quizzes/practice/{$this->subject->id}")->assertOk()->json('to');
        $this->assertStringStartsWith('learn/quizzes/practice/', $to);
        $try = $this->getJson("/$to")->assertJson(['page' => 'answer', 'left' => null])->json('attempt');
        $this->postJson("/learn/quizzes/answers/$try", ['a' => []]);
        $this->getJson("/$to")->assertJson(['page' => 'result', 'score' => '0', 'practice' => $this->subject->id, 'answers' => [['ok' => false, 'mine' => null, 'right' => 'The right one', 'lesson' => ['id' => $this->lesson->id]]]]);

        // Its answers are told only when it has closed.
        $quiz->update(['tells_now' => false]);
        $this->getJson("/learn/quizzes/$quiz->id")->assertJson(['page' => 'result', 'answers' => []])->assertDontSee('The right one');
    }

    public function test_questions_attendance_and_teaching(): void
    {
        $this->getJson("/learn/questions/ask?lesson={$this->lesson->id}")->assertJson(['subject' => $this->subject->id, 'lesson' => ['name' => 'Lesson one'], 'anonymous' => true, 'subjects' => [['name' => 'Psychology']]]);
        $to = $this->postJson('/learn/questions/ask', ['subject_id' => $this->subject->id, 'body' => 'Why?', 'is_anonymous' => 1])->json('to');
        $this->assertSame('learn/questions/'.($q = Question::sole())->id, $to);
        // The answer was lost on the way and Send pressed again: the same question.
        $this->assertSame($to, $this->postJson('/learn/questions/ask', ['subject_id' => $this->subject->id, 'body' => 'Why?', 'is_anonymous' => 1])->json('to'));
        $this->assertSame(1, Question::count());
        $this->getJson("/$to")->assertJson(['can_delete' => true, 'question' => ['body' => 'Why?', 'mine' => true, 'answers' => []]]);
        // A classmate does not get the hidden name.
        $mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002', 'name' => 'Mate']);
        $this->as($mate)->getJson('/learn/questions')->assertJson(['rows' => [['mine' => false, 'same' => false, 'others' => 0]]])->assertDontSee('Test Trainee');
        $this->postJson("/learn/questions/$q->id/same")->assertOk();
        $this->postJson("/learn/questions/$q->id", ['body' => 'So.'])->assertJson(['ok' => 'Your answer is sent.']);
        $this->postJson("/learn/questions/$q->id", ['body' => 'So.'])->assertJson(['ok' => 'Your answer is sent.']);
        $this->assertSame(1, $q->answers()->count());
        $this->getJson("/learn/questions/$q->id")->assertJson(['can_delete' => false, 'question' => ['same' => true, 'others' => 1, 'answers' => [['body' => 'So.', 'best' => false, 'voice' => null]]]]);
        $this->as($this->me)->getJson('/learn')->assertJson(['unread' => 1, 'news' => ['go' => ['question', $q->id], 'icon' => 'chat', 'new' => true]]);
        $this->as($this->me)->getJson('/learn/notices')->assertJson(['unread' => 0, 'rows' => [['go' => ['question', $q->id], 'icon' => 'chat', 'new' => true]]]);
        $this->assertSame(0, Notice::of($this->me)->whereNull('read_at')->count());

        $this->getJson('/learn/attendance')->assertJson(['part' => null, 'subjects' => []]);
        $class = ClassTime::create(['subject_id' => $this->subject->id, 'weekday' => 0, 'starts_at' => '10:30', 'ends_at' => '11:20']);
        RollCall::create(['class_id' => $class->id, 'subject_id' => $this->subject->id, 'day' => today(), 'starts_at' => '10:30', 'who' => 'x'])->students()->attach($this->me->id, ['state' => 'a']);
        $this->getJson('/learn')->assertJson(['attendance' => ['part' => 0], 'news' => null]);
        $this->getJson('/learn/attendance')->assertJson(['part' => 0, 'low' => true, 'subjects' => [['name' => 'Psychology', 'percent' => '0']], 'missed' => [['name' => 'Psychology']]]);

        $this->getJson('/learn/teaching/edit')->assertJson(['id' => null, 'day' => today()->toDateString(), 'fixed' => false])->assertJsonCount(5, 'plan');
        $this->postJson('/learn/teaching/edit', ['topic' => ''])->assertUnprocessable();
        $to = $this->postJson('/learn/teaching/edit', ['topic' => 'Nouns', 'class' => 'Six', 'day' => today()->toDateString(), 'steps' => 'One'])->json('to');
        $this->getJson("/$to")->assertJson(['title' => 'Nouns', 'can_delete' => true, 'seen' => null, 'plan' => [['text' => 'One']]]);
        Taught::sole()->update(['observed_at' => now(), 'points' => [8, 7, 9, 8, 9], 'score' => 41, 'teacher_id' => 1]);
        $this->getJson("/$to")->assertJson(['can_delete' => false, 'seen' => ['score' => '41', 'most' => '50', 'lines' => [['got' => '8', 'part' => 80]]]]);
        $this->deleteJson('/learn/teaching/'.Taught::sole()->id)->assertJson(['ok' => null, 'notice' => 'It was observed, so it stays.']);
        $this->getJson('/learn/teaching/portfolio')->assertJson(['college' => "Ideal Teachers' Training College", 'file' => 'Practice Teaching, Test Trainee, ITTC-0001', 'classes' => [['title' => 'Nouns', 'plan' => [['text' => 'One']], 'seen' => ['score' => '41']]]])->assertJsonFragment(['name' => 'Classes taught', 'text' => '1 / 40'])->assertJsonFragment(['name' => 'Average of 1 observations', 'text' => '41 / 50']);
        $this->getJson('/learn/teaching')->assertJson(['count' => '1', 'goal' => '40', 'rows' => [['tag' => '41 / 50', 'tone' => 'g']]]);
    }

    public function test_it_is_as_closed_as_the_pages(): void
    {
        $task = $this->task();
        $this->fee('lock');
        $this->me->update(['overdue' => 4000, 'overdue_since' => today()->subDays(30)]);
        foreach (['/learn', '/learn/subjects', "/learn/work/$task->id"] as $page) {
            $this->getJson($page)->assertOk()->assertJson(['shut' => true, 'fee' => ['act' => 'lock', 'title' => '৳4,000 is 30 days overdue']])->assertDontSee('Case study');
        }
        // The amounts covered by MY ITTC: none is told here either, in the app or on the pages.
        $home = $this->home(4000, 30);
        $home['fees']['hide_fees'] = true;
        LearnSync::fromApp($home);
        $this->getJson('/learn')->assertJson(['fee' => ['title' => 'Your fee is 30 days overdue']])->assertDontSee('4,000');
        $this->get('/learn')->assertSee('Your fee is overdue.')->assertSee('Pay now')->assertDontSee('4,000');
        $this->postJson("/learn/work/$task->id")->assertForbidden();
        $this->flushSession();
        $this->getJson('/learn')->assertUnauthorized();
    }
}
