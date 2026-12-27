<?php

namespace Tests\Feature;

use App\Models\Learn\Batch;
use App\Models\Learn\File;
use App\Models\Learn\Notice;
use App\Models\Learn\Paper;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Teacher;
use App\Support\Learn;
use Illuminate\Http\UploadedFile;

class LearnWorkTest extends LearnTestCase
{
    private Student $me;

    private Teacher $teacher;

    private Subject $subject;

    protected function setUp(): void
    {
        parent::setUp();
        $this->me = $this->trainee(['batch_id' => Batch::named('B.Ed', '2026')->id]);
        $this->teacher = $this->teacher();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->teachers()->attach($this->teacher);
    }

    private function task(array $of = []): Task
    {
        return Task::create($of + ['subject_id' => $this->subject->id, 'title' => 'কেস স্টাডি', 'title_en' => 'Case study', 'due_on' => today()->addDays(3), 'rubric' => [['বিষয়', 10], ['ভাষা', 5]]]);
    }

    private function pages(string ...$names): array
    {
        return ['pages' => array_map(fn ($n) => str_ends_with($n, 'pdf') ? UploadedFile::fake()->createWithContent($n, '%PDF-1.4 '.$n) : UploadedFile::fake()->image($n, 60, 80), $names)];
    }

    public function test_a_teacher_gives_an_assignment_in_their_own_subject(): void
    {
        $other = Subject::create(['name' => 'অন্য']);
        $form = ['title' => 'নতুন কাজ', 'subject_id' => $this->subject->id, 'due_on' => today()->addWeek()->toDateString(), 'body' => 'যা করতে হবে', 'rubric' => [['বিষয়', 10], ['', ''], ['ভাষা', 5]], 'counts' => 1, 'is_published' => 1, 'file' => UploadedFile::fake()->createWithContent('Form.docx', "PK\x03\x04")];
        $this->as($this->teacher)->get('/learn/work/edit')->assertOk();
        $this->post('/learn/work/edit', ['subject_id' => $other->id] + $form)->assertSessionHasErrors('subject_id');
        $this->post('/learn/work/edit', ['rubric' => []] + $form)->assertSessionHasErrors('rubric');
        $this->post('/learn/work/edit', $form)->assertSessionHasNoErrors();
        $task = Task::sole();
        $this->assertSame([15, 'Form'], [$task->points(), $task->file->name]);
        $this->get('/learn/work')->assertOk()->assertSee('নতুন কাজ');
        $this->get("/learn/work/$task->id")->assertOk()->assertSee('Test Trainee');
        $this->get("/learn/work/edit/$task->id")->assertOk();
        $this->as($this->me)->get("/learn/work/$task->id")->assertOk()->assertSee('নতুন কাজ')->assertSee('Form.docx');
        $this->get("/learn/work/$task->id/file")->assertDownload('Form.docx');
        $this->get('/learn/work/edit')->assertNotFound();
        $foreign = $this->task(['subject_id' => $other->id]);
        $this->as($this->teacher)->get("/learn/work/$foreign->id")->assertNotFound();
        $this->delete("/learn/work/$foreign->id")->assertNotFound();
        $this->delete("/learn/work/$task->id")->assertSessionHas('ok');
        $this->emptyBin();
        $this->assertSame(0, File::count());
    }

    public function test_a_trainee_hands_in_pages_and_changes_them(): void
    {
        $task = $this->task();
        $this->task(['title_en' => 'For another batch', 'batch_id' => Batch::named('B.Ed', '2025')->id]);
        $this->task(['title_en' => 'Kept hidden', 'is_published' => false]);
        $url = "/learn/work/$task->id";
        $this->as($this->me)->get('/learn')->assertSee('Case study')->assertSee('3 days left');
        $this->get('/learn/work')->assertSee('To do')->assertDontSee('For another batch')->assertDontSee('Kept hidden');
        $this->post($url)->assertSessionHasErrors('pages');
        $this->post($url, ['pages' => [UploadedFile::fake()->createWithContent('a.docx', "PK\x03\x04")]])->assertSessionHasErrors('pages');
        $this->post($url, $this->pages('1.jpg', '2.pdf', '3.png'))->assertSessionHasNoErrors()->assertRedirect($url);
        $paper = Paper::sole();
        $this->assertSame([['webp', 'pdf', 'webp'], 0, 'sent'], [$paper->files->pluck('ext')->all(), $paper->lateDays(), $paper->state]);
        $page = "/learn/work/paper/$paper->id/{$paper->files[1]->id}";
        $this->get($url)->assertOk()->assertSee($paper->number())->assertSee($page, false)->assertSee('Submit again');
        $this->get($page)->assertStreamedContent('%PDF-1.4 2.pdf');
        $this->get('/learn')->assertDontSee('Case study');

        $this->post($url, $this->pages('4.pdf'))->assertSessionHas('ok');
        $this->assertSame([1, 1, 2], [Paper::count(), File::count(), $paper->refresh()->times]);
        $page = "/learn/work/paper/$paper->id/{$paper->files()->first()->id}";

        $another = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002', 'batch_id' => $this->me->batch_id]);
        $this->as($another)->get($page)->assertNotFound();
        $this->as($this->teacher(['phone' => '01800000000']))->get($page)->assertNotFound();
        $this->as($this->teacher)->get('/learn')->assertSee('1 paper to mark');
        $this->get("/learn/work/paper/$paper->id")->assertOk()->assertSee('Test Trainee');
        $this->get($page)->assertOk();
        $this->delete($url)->assertSessionHas('notice');

        // Sent back, it is taken again, also after the last day; being marked it is not.
        $paper->update(['state' => 'back']);
        $this->travel(10)->days();
        $this->as($this->me)->get('/learn')->assertSee('Do it again');
        $this->post($url, $this->pages('5.pdf'))->assertSessionHas('ok');
        $this->assertSame([0, 'sent'], [$paper->refresh()->lateDays(), $paper->state]);
        $this->post($url, $this->pages('6.pdf'))->assertSessionHas('notice');
        $this->assertSame(1, File::count());
    }

    public function test_pages_that_come_as_the_teacher_marks_are_not_said_to_be_taken(): void
    {
        $url = '/learn/work/'.$this->task()->id;
        $this->as($this->me)->post($url, $this->pages('1.pdf'))->assertSessionHas('ok');
        $first = Paper::sole()->files->modelKeys();
        File::created(fn () => Paper::sole()->update(['state' => 'draft']));
        $this->post($url, $this->pages('2.pdf'))->assertRedirect($url)->assertSessionHas('notice')->assertSessionMissing('ok');
        $this->assertSame([$first, 1, 1], [Paper::sole()->files->modelKeys(), Paper::sole()->times, File::count()]);
    }

    public function test_the_late_rule_the_size_and_the_fee(): void
    {
        $task = $this->task(['due_on' => today()->subDays(2)]);
        $url = "/learn/work/$task->id";
        $this->as($this->me)->get($url)->assertSee('5% is cut');
        $this->setting('late', 'no');
        $this->get($url)->assertSee('not taken any more');
        $this->get('/learn/work')->assertSee('Not submitted');
        $this->post($url, $this->pages('1.pdf'))->assertSessionHas('notice');
        $this->setting('late', 'ok');
        $this->setting('cap', '1');
        $this->post($url, ['pages' => [UploadedFile::fake()->create('big.pdf', 1500)]])->assertSessionHasErrors('pages');
        $this->fee('limit', ['lesson']);
        $this->me->update(['overdue' => 3000, 'overdue_since' => today()->subDays(20)]);
        $this->get($url)->assertOk()->assertSee('Closed until the fee is paid');
        $this->post($url, $this->pages('1.pdf'))->assertForbidden();
        $this->fee('limit', ['submit']);
        $this->post($url, $this->pages('1.pdf'))->assertSessionHasNoErrors();
        $this->assertSame(2, Paper::sole()->lateDays());
        $this->as($this->teacher)->get($url)->assertSee('2 days late');
    }

    public function test_staff_see_all_assignments_and_set_the_rules(): void
    {
        $task = $this->task();
        $this->as($this->me)->post("/learn/work/$task->id", $this->pages('1.pdf'));
        $paper = Paper::sole();
        $this->staff()->get('/staff/lms/tasks')->assertOk()->assertSee('কেস স্টাডি');
        $this->staff()->get("/staff/lms/tasks/$task->id")->assertOk()->assertSee('Test Trainee');
        $this->staff()->get("/staff/lms/tasks/form/$task->id")->assertOk();
        $this->staff()->get("/staff/lms/papers/$paper->id/{$paper->files[0]->id}")->assertOk();
        $this->staff()->get('/staff/lms/tasks/form')->assertOk();
        $form = ['title' => 'বদলানো', 'subject_id' => $this->subject->id, 'due_on' => today()->toDateString(), 'rubric' => [['সব', 20]]];
        $this->staff()->post("/staff/lms/tasks/form/$task->id", $form)->assertSessionHasNoErrors();
        $this->assertSame(['বদলানো', 20, false], [$task->refresh()->title, $task->points(), $task->is_published]);
        $paper->update(['state' => 'draft']);
        $this->staff()->post("/staff/lms/tasks/form/$task->id", ['rubric' => [['x', 1]]] + $form);
        $this->assertSame(20, $task->refresh()->points());
        $this->staff()->delete("/staff/lms/tasks/$task->id")->assertSessionHas('notice');
        $this->staff()->delete("/staff/lms/subjects/{$this->subject->id}")->assertSessionHas('notice');
        $this->staff()->get('/staff/lms')->assertOk()->assertSee('খাতা দেখা বাকি');
        $this->staff()->put('/staff/lms/settings', ['state' => 'on', 'act' => 'remind', 'days' => 15, 'min' => 1000, 'late' => 'no', 'cap' => 12])->assertSessionHasNoErrors();
        $this->app->forgetScopedInstances();
        $this->assertSame(['no', 12], [Learn::late(), Learn::cap()]);
    }

    public function test_the_board_shows_where_each_assignment_stands(): void
    {
        $task = $this->task(['is_published' => false, 'due_on' => today()->addDay()]);
        $stage = fn () => Task::withCount(Task::counts())->find($task->id)->stage();
        $this->assertSame('draft', $stage());
        $this->staff()->post("/staff/lms/tasks/$task->id/flip", ['on' => 1], ['X-Beside' => 'save'])->assertOk();
        $this->assertSame(['open', 1], [$stage(), Notice::where('kind', 'task')->count()]);
        $this->as($this->me)->post("/learn/work/$task->id", $this->pages('1.pdf'));
        $this->travel(3)->days();
        $this->assertSame('mark', $stage());
        $this->staff()->get('/staff/lms/tasks')->assertOk()->assertSee('১টির মধ্যে ০টি দেখা হয়েছে');
        $this->staff()->get('/staff/lms/tasks?view=list')->assertOk()->assertSee('১-এর মধ্যে ১');
        Paper::sole()->update(['state' => 'done', 'score' => 15, 'marks' => [15]]);
        $this->assertSame('done', $stage());
        $this->staff()->get('/staff/lms/tasks')->assertSee('গড় ১৫');
    }

    public function test_a_teacher_marks_sends_back_and_publishes(): void
    {
        $task = $this->task(['due_on' => today()->subDays(2)]);
        $url = "/learn/work/$task->id";
        $this->as($this->me)->post($url, $this->pages('1.jpg', '2.pdf'));
        $paper = Paper::sole();
        [$one, $two] = $paper->files->modelKeys();
        $mark = "/learn/work/paper/$paper->id";
        $form = ['sent' => $paper->sent_at->timestamp, 'marks' => [8, 4], 'comment' => 'ভালো', 'do' => 'save', 'pins' => json_encode([
            ['f' => $one, 'p' => 0, 'x' => 0.25, 'y' => 0.5, 'k' => 'ok', 't' => ''], ['f' => $two, 'p' => 1, 'x' => 0.7, 'y' => 0.1, 'k' => 'c', 't' => '<b>look</b>'],
            ['f' => 999, 'p' => 1, 'x' => 0.7, 'y' => 0.1, 'k' => 'ok'], ['f' => $one, 'p' => 0, 'x' => 5, 'y' => 0.1, 'k' => 'ok'],
        ])];
        $this->post($mark, $form)->assertNotFound();
        $this->as($this->teacher)->get($mark)->assertOk()->assertSee('10% is cut')->assertHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
        $this->post($mark, ['marks' => [8, 9]] + $form)->assertSessionHasErrors('marks.1');
        $this->post($mark, ['marks' => [8]] + $form)->assertSessionHasErrors('marks.1');
        $voice = UploadedFile::fake()->createWithContent('voice.webm', "\x1A\x45\xDF\xA3sound");
        $this->post($mark, ['voice' => $voice] + $form)->assertSessionHasNoErrors()->assertRedirect($url);
        $paper->refresh();
        $this->assertSame([10.8, 10, 'draft', 2], [$paper->score, $paper->cut, $paper->state, count($paper->pins)]);

        // Nothing is seen until it is published.
        $this->as($this->me)->get($url)->assertDontSee('10.8')->assertDontSee('ভালো')->assertDontSee('look')->assertSee('when the teacher publishes');
        $this->get("$mark/voice")->assertNotFound();
        $this->post("$url/publish")->assertNotFound();
        $this->as($this->teacher)->get($url)->assertSee('1 mark is ready');
        $this->post("$url/publish")->assertSessionHas('ok');
        $this->as($this->me)->get($url)->assertOk()->assertSee('10.8')->assertSee('ভালো')->assertSee('look')->assertDontSee('<b>look</b>', false);
        $this->get('/learn/work')->assertSee('10.8 / 15');
        $this->get("$mark/voice")->assertOk()->assertHeader('Content-Type', 'audio/webm');
        $this->post($url, $this->pages('9.pdf'))->assertSessionHas('notice');

        // The fee rule closes the marks, not the pages.
        $this->fee('limit', ['submit']);
        $this->me->update(['overdue' => 3000, 'overdue_since' => today()->subDays(20)]);
        $this->get($url)->assertOk()->assertDontSee('10.8')->assertDontSee('ভালো');
        $this->get("$mark/voice")->assertNotFound();
        $this->get('/learn/work')->assertDontSee('10.8');
        $this->me->update(['overdue' => 0]);

        // A changed mark leaves a trace.
        $this->as($this->teacher)->post($mark, ['marks' => [9, 5]] + $form)->assertRedirect($url);
        $this->assertDatabaseHas('learn_mark_changes', ['student_id' => $this->me->id, 'was' => '10.8', 'now' => '12.6', 'who' => $this->teacher->name]);

        $this->post("/learn/work/edit/$task->id", ['title' => 'x', 'subject_id' => $this->subject->id, 'due_on' => today()->toDateString(), 'is_published' => 1])->assertSessionHasNoErrors();
        $this->assertSame([14.0, 0], [$paper->refresh()->score, $paper->cut]);

        // Sent back: the trainee sees why, does it again, and the marking starts anew.
        $this->post($mark, ['do' => 'back', 'comment' => ''] + $form)->assertSessionHasErrors('comment');
        $this->post($mark, ['do' => 'back', 'comment' => 'আবার করুন'] + $form)->assertSessionHas('ok');
        $this->as($this->me)->get($url)->assertSee('আবার করুন')->assertSee('look');
        $this->travel(1)->minutes();
        $this->post($url, $this->pages('3.pdf'))->assertSessionHas('ok');
        $paper->refresh();
        $this->assertSame(['sent', null, null, null, 1], [$paper->state, $paper->score, $paper->comment, $paper->voice_id, File::count()]);
        $this->as($this->teacher)->post($mark, $form)->assertRedirect($mark)->assertSessionHas('notice');
        $this->assertSame('sent', $paper->refresh()->state);
    }
}
