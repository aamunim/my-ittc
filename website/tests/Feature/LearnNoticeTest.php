<?php

namespace Tests\Feature;

use App\Http\Middleware\PageLanguage;
use App\Models\Learn\Attempt;
use App\Models\Learn\Batch;
use App\Models\Learn\File;
use App\Models\Learn\Notice;
use App\Models\Learn\Post;
use App\Models\Learn\Question;
use App\Models\Learn\Quiz;
use App\Models\Learn\School;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Taught;
use App\Models\Learn\Teacher;
use App\Support\Reminders;
use Illuminate\Http\UploadedFile;

/** Notices staff write for the LMS, and reminders to those who are late. */
class LearnNoticeTest extends LearnTestCase
{
    private Batch $batch;

    private Student $me;

    private Student $mate;

    private Teacher $teacher;

    private Subject $subject;

    protected function setUp(): void
    {
        parent::setUp();
        app()->setLocale('en');
        $this->withUnencryptedCookie(PageLanguage::STAFF, '');
        $this->travelTo(now()->setTime(10, 0));
        $this->batch = Batch::create(['course' => 'B.Ed', 'name' => '2026']);
        $this->me = $this->trainee(['batch_id' => $this->batch->id]);
        $this->mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002', 'name' => 'Second Trainee']);
        $this->trainee(['ittc_id' => '33333333-3333-4333-8333-333333333333', 'code' => 'ITTC-0003', 'name' => 'Left Trainee', 'batch_id' => $this->batch->id, 'is_active' => false]);
        $this->teacher = $this->teacher();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology', 'is_published' => true]);
        $this->subject->teachers()->attach($this->teacher);
    }

    private function write(array $of = [], ?Post $post = null)
    {
        return $this->staff()->post('/staff/lms/notices/form'.($post ? "/$post->id" : ''), $of + ['title' => 'Mid-term routine', 'body' => 'It begins on Sunday.', 'to' => ['all'], 'when' => 'now', 'as' => 'send']);
    }

    public function test_a_notice_reaches_each_of_them_once_and_is_read_when_opened(): void
    {
        $this->write(['to' => ['all', "b{$this->batch->id}", "s{$this->subject->id}", 'teachers']])->assertRedirect('/staff/lms/notices?show=sent')->assertSessionHas('ok', 'Sent to 3 people.');
        $post = Post::sole();
        $this->assertSame([3, 3], [$post->readers()->count(), Notice::where('kind', 'post')->count()]);

        // In a list, also of a phone, it is not read yet.
        $row = $this->as($this->me)->getJson('/learn/notices')->assertOk()->json('rows.0');
        $this->assertSame(['Mid-term routine', "learn/notices/$post->id"], [$row['title'], $row['to']]);
        $this->assertSame(0, $post->readers()->whereNotNull('read_at')->count());
        $this->as($this->me)->get("/learn/notices/$post->id")->assertOk()->assertSee('It begins on Sunday.');
        $this->as($this->teacher)->get("/learn/notices/$post->id")->assertOk();
        $this->assertSame(2, $post->readers()->whereNotNull('read_at')->count());
        $this->staff()->get("/staff/lms/notices/$post->id")->assertSee('67%')->assertSee('Not read yet: 1')->assertSee('Second Trainee')->assertDontSee('Test Trainee');
        $this->staff()->get('/staff/lms/notices')->assertSee('2 of 3 have read it')->assertSee('All trainees, B.Ed, 2026, Psychology, Teachers');
    }

    public function test_only_those_it_was_sent_to_open_it_and_its_file(): void
    {
        $this->write(['to' => ["b{$this->batch->id}"], 'file' => UploadedFile::fake()->createWithContent('routine.pdf', '%PDF-1.4 x')]);
        $post = Post::sole();
        $this->as($this->me)->get("/learn/notices/$post->id/file")->assertOk()->assertDownload('routine.pdf');
        // The app gets the whole notice as data, and one who may not see it gets the reason.
        $this->as($this->me)->getJson("/learn/notices/$post->id")->assertOk()->assertJsonPath('page', 'notice')->assertJsonPath('title', $post->title)->assertJsonPath('body', $post->body)
            ->assertJsonPath('file.name', 'routine.pdf')->assertJsonPath('file.kind', 'pdf')->assertJsonPath('file.url', url("/learn/notices/$post->id/file"));
        $this->as($this->mate)->getJson("/learn/notices/$post->id")->assertOk()->assertJsonPath('notice', 'This notice is not here any more.')->assertJsonMissingPath('page');
        $this->as($this->mate)->get("/learn/notices/$post->id/file")->assertNotFound();
        $this->as($this->mate)->get("/learn/notices/$post->id")->assertRedirect('/learn/notices');
        $this->write(['to' => [], 'title' => ''])->assertSessionHasErrors(['to', 'title']);
        $this->write(['to' => ['b999']])->assertSessionHasErrors('to.0');
    }

    public function test_one_for_later_goes_out_with_the_first_visit_after_its_time(): void
    {
        $this->write(['when' => 'later', 'goes_at' => now()->subHour()->format('Y-m-d\TH:i')])->assertSessionHasErrors('goes_at');
        $this->write(['when' => 'later', 'goes_at' => now()->addHours(2)->format('Y-m-d\TH:i')])->assertRedirect('/staff/lms/notices?show=later');
        $post = Post::sole();
        $this->as($this->me)->get('/learn')->assertOk();
        $this->assertNull($post->refresh()->told_at);
        $post->send();
        $this->assertNull($post->refresh()->told_at);
        $this->travel(121)->minutes();
        $this->as($this->me)->getJson('/learn/news?after=0')->assertJsonPath('news.0.text', 'Mid-term routine')->assertJsonPath('news.0.url', route('learn.notice', $post->id));
        $this->assertNotNull($post->refresh()->told_at);
        $this->as($this->mate)->get('/learn')->assertOk();
        $this->assertSame(2, Notice::where('kind', 'post')->count());
        // It has gone: the form shows it as sent, and saving an old form changes nothing.
        $this->staff()->get("/staff/lms/notices/form/$post->id")->assertSee('Take it back')->assertDontSee('data-post', false);
        $this->write(['title' => 'Other'], $post)->assertSessionHasErrors('title');
        $this->assertSame('Mid-term routine', $post->refresh()->title);
    }

    public function test_a_draft_is_changed_sent_taken_back_and_deleted_with_its_file(): void
    {
        $this->write(['as' => 'draft', 'to' => null, 'file' => UploadedFile::fake()->createWithContent('routine.pdf', '%PDF-1.4 x')])->assertRedirect('/staff/lms/notices?show=draft');
        $post = Post::sole();
        $this->assertSame([], $post->to);
        $this->staff()->get("/staff/lms/notices/form/$post->id")->assertOk()->assertSee('routine.pdf');
        $this->write(['is_pinned' => '1'], $post);
        $this->assertSame([1, 1], [Post::count(), File::count()]);
        $this->as($this->me)->get('/learn')->assertSee('ontop', false)->assertSee('Mid-term routine');
        $this->staff()->delete("/staff/lms/notices/$post->id")->assertSessionHas('notice');

        $this->staff()->post("/staff/lms/notices/$post->id/back")->assertRedirect('/staff/lms/notices?show=draft');
        $this->assertSame([0, 0], [$post->readers()->count(), Notice::count()]);
        $this->as($this->me)->get('/learn')->assertDontSee('Mid-term routine');
        $this->as($this->me)->get("/learn/notices/$post->id")->assertRedirect('/learn/notices');
        $this->write([], $post);
        $this->assertSame(2, Notice::where('kind', 'post')->count());

        $this->staff()->post("/staff/lms/notices/$post->id/back");
        $this->staff()->delete("/staff/lms/notices/$post->id")->assertRedirect('/staff/lms/notices?show=draft');
        $this->emptyBin();
        $this->assertSame([0, 0], [Post::count(), File::count()]);
    }

    public function test_it_leaves_the_top_after_a_week(): void
    {
        $this->write(['is_pinned' => '1', 'to' => ['teachers']]);
        $this->as($this->teacher)->get('/learn')->assertSee('ontop', false);
        $this->as($this->me)->get('/learn')->assertDontSee('ontop', false);
        $this->travel(8)->days();
        $this->as($this->teacher)->get('/learn')->assertDontSee('ontop', false);
    }

    public function test_those_who_have_not_read_it_are_told_again_once_a_day(): void
    {
        $this->write(['to' => ['all', 'teachers']]);
        $post = Post::sole();
        $this->as($this->me)->get("/learn/notices/$post->id");
        $again = fn () => $this->staff()->post("/staff/lms/notices/$post->id/again");
        $again()->assertSessionHas('ok', '2 people are reminded.');
        $again()->assertSessionHas('ok', 'All of them have been reminded today. Nobody is reminded twice in a day.');
        $this->assertSame([1, 1, 1], [Notice::of($this->me)->count(), Notice::of($this->mate)->count(), Notice::of($this->teacher)->count()]);
        $this->travel(1)->days();
        $again()->assertSessionHas('ok', '2 people are reminded.');
        $this->assertSame(1, Notice::of($this->teacher)->count());
    }

    public function test_the_late_are_found_and_reminded_once_a_day(): void
    {
        $task = fn (array $of) => Task::create($of + ['subject_id' => $this->subject->id, 'title' => 'কাজ', 'title_en' => 'Observe a class', 'rubric' => Task::RUBRIC, 'is_published' => true]);
        $soon = $task(['due_on' => today()->addDay()]);
        $soon->papers()->create(['student_id' => $this->me->id, 'state' => 'sent', 'sent_at' => now()->subDays(9), 'first_at' => now()]);
        $task(['due_on' => today()->addDays(9)]);
        $task(['due_on' => today(), 'is_published' => false]);
        $quiz = Quiz::create(['subject_id' => $this->subject->id, 'title' => 'Levels', 'title_en' => 'Levels', 'opens_at' => now()->subDay(), 'closes_at' => now()->addDay(), 'minutes' => 10, 'is_published' => true]);
        Attempt::create(['quiz_id' => $quiz->id, 'subject_id' => $this->subject->id, 'student_id' => $this->me->id, 'sheet' => [], 'answers' => [], 'score' => 0, 'out_of' => 0, 'ends_at' => now(), 'done_at' => now()]);
        $school = School::create(['name' => 'School']);
        Student::query()->update(['school_id' => $school->id]);
        Taught::create(['student_id' => $this->mate->id, 'day' => today()->subDays(2), 'topic' => 'Nouns', 'class' => 'Six']);
        Question::create(['subject_id' => $this->subject->id, 'student_id' => $this->me->id, 'body' => 'Why?'])->forceFill(['created_at' => now()->subDays(3)])->save();

        $rows = Reminders::all()->keyBy('key');
        $this->assertSame(["task-$soon->id", "quiz-$quiz->id", "diary-{$this->batch->id}", 'papers', 'questions'], $rows->keys()->all());
        $this->assertSame([[$this->mate->id], [$this->mate->id], [$this->me->id], [$this->teacher->id], [$this->teacher->id]], $rows->map(fn ($r) => $r->ids->all())->values()->all());
        $this->staff()->get('/staff/lms/notices?show=remind')->assertOk()->assertSee('Observe a class')->assertSee('the oldest 3 days')->assertSee('Remind them');

        foreach ($rows->keys() as $key) {
            $this->staff()->post('/staff/lms/notices/remind', ['key' => $key])->assertSessionHas('ok', '1 person is reminded.');
            $this->staff()->post('/staff/lms/notices/remind', ['key' => $key])->assertSessionHas('ok', 'All of them have been reminded today. Nobody is reminded twice in a day.');
        }
        $this->staff()->get('/staff/lms/notices?show=remind')->assertSee('Reminded today')->assertDontSee('Remind them');
        $this->assertSame([2, 1, 2], [Notice::of($this->mate)->count(), Notice::of($this->me)->count(), Notice::of($this->teacher)->count()]);
        $this->as($this->teacher)->get('/learn/notices')->assertSee('Papers are waiting for you to mark them.')->assertSee('Questions are waiting for your answer.');
        $this->as($this->me)->getJson('/learn/notices')->assertJsonPath('rows.0.to', 'learn/teaching');

        // Handed in meanwhile: nobody is left to remind.
        $soon->papers()->create(['student_id' => $this->mate->id, 'state' => 'sent', 'sent_at' => now(), 'first_at' => now()]);
        $this->staff()->post('/staff/lms/notices/remind', ['key' => "task-$soon->id"])->assertSessionHas('notice');
    }
}
