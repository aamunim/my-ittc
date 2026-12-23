<?php

namespace Tests\Feature;

use App\Models\Learn\BankQuestion;
use App\Models\Learn\Batch;
use App\Models\Learn\File;
use App\Models\Learn\Lesson;
use App\Models\Learn\Notice;
use App\Models\Learn\Progress;
use App\Models\Learn\Quiz;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use Illuminate\Support\Facades\Storage;

/** A whole subject at once: copied, shown and hidden, where its trainees stop; and the space of the files. */
class LearnStudyTest extends LearnTestCase
{
    private Subject $subject;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2027-06-01 10:00:00');
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology', 'split' => ['task' => 20]]);
        $this->subject->teachers()->attach($this->teacher());
        $this->subject->batches()->attach(Batch::named('B.Ed', '2026'));
    }

    private function file(string $name, int $size = 10): File
    {
        Storage::disk('local')->put($path = "learn/$name.pdf", str_repeat('x', $size));

        return File::create(['path' => $path, 'name' => $name, 'ext' => 'pdf', 'size' => $size]);
    }

    private function lesson(string $title, array $of = []): Lesson
    {
        $chapter = $this->subject->chapters()->firstOrCreate(['title' => 'এক']);

        return $chapter->lessons()->create($of + ['title' => $title, 'kind' => 'text', 'body' => 'x', 'position' => 1 + $chapter->lessons()->count()]);
    }

    public function test_a_subject_is_copied_for_a_new_session(): void
    {
        $lesson = $this->lesson('ক', ['kind' => 'file', 'file_id' => $this->file('one')->id, 'opens_on' => '2026-01-10']);
        $this->lesson('খ', ['opens_on' => '2026-01-20']);
        $material = $this->subject->materials()->create(['lesson_id' => $lesson->id, 'kind' => 'pdf', 'title' => 'ম', 'file_id' => $this->file('two')->id]);
        $task = Task::create(['subject_id' => $this->subject->id, 'title' => 'কাজ', 'due_on' => '2026-02-10', 'rubric' => [['x', 10]], 'batch_id' => $this->subject->batches[0]->id]);
        $question = BankQuestion::create(['subject_id' => $this->subject->id, 'chapter_id' => $lesson->chapter_id, 'body' => '?', 'options' => ['a', 'b'], 'fine_at' => now()]);
        $quiz = Quiz::create(['subject_id' => $this->subject->id, 'title' => 'কুইজ', 'opens_at' => '2026-03-01 10:00', 'closes_at' => '2026-03-01 12:00']);
        $quiz->questions()->attach($question);
        Progress::create(['student_id' => $this->trainee()->id, 'lesson_id' => $lesson->id, 'done_at' => now()]);
        $to = "/staff/lms/subjects/{$this->subject->id}/copy";
        $this->staff()->get($to)->assertOk()->assertSee('১০ জানুয়ারি ২০২৬');
        $batch = Batch::named('B.Ed', '2027');
        $this->staff()->post($to, ['name' => '', 'name_en' => ''])->assertSessionHasErrors('name');
        $this->staff()->post($to, ['name' => 'মনোবিজ্ঞান ২০২৭', 'batches' => [$batch->id], 'what' => ['materials', 'tasks', 'bank'], 'begins' => '2027-01-10'])->assertSessionHas('ok');

        $new = Subject::where('name', 'মনোবিজ্ঞান ২০২৭')->sole();
        $this->assertSame([false, [$batch->id], 1, ['task' => 20]], [$new->is_published, $new->batches()->pluck('learn_batches.id')->all(), $new->teachers()->count(), $new->split]);
        $this->assertSame(['2027-01-10', '2027-01-20'], $new->lessons()->get()->map(fn ($l) => $l->opens_on->toDateString())->all());
        $first = $new->lessons()->with('file')->first();
        $this->assertSame([0, $first->id], [Progress::where('lesson_id', $first->id)->count(), $new->materials()->sole()->lesson_id]);
        $copy = Task::where('subject_id', $new->id)->sole();
        $this->assertSame([false, null, '2027-02-10'], [$copy->is_published, $copy->batch_id, $copy->due_on->toDateString()]);
        $quizCopy = Quiz::where('subject_id', $new->id)->sole();
        $this->assertSame(['2027-03-01 12:00', false, [$new->bank()->sole()->id]], [$quizCopy->closes_at->format('Y-m-d H:i'), $quizCopy->is_published, $quizCopy->questions->modelKeys()]);
        $this->assertSame($new->chapters()->sole()->id, $new->bank()->sole()->chapter_id);
        $this->assertNull($new->bank()->sole()->fine_at);

        // Each has its own file: deleting the old one leaves the new.
        $old = $lesson->file;
        $this->staff()->delete("/staff/lms/lessons/$lesson->id");
        $this->emptyBin();
        Storage::disk('local')->assertMissing($old->path);
        Storage::disk('local')->assertExists($first->file->path);

        // Without dates and extras.
        $this->staff()->post($to, ['name' => 'আরেকটি'])->assertSessionHas('ok');
        $bare = Subject::where('name', 'আরেকটি')->sole();
        $this->assertSame([1, null, 0, 0, 0], [$bare->lessons()->count(), $bare->lessons()->first()->opens_on, $bare->materials()->count(), Task::where('subject_id', $bare->id)->count(), $bare->bank()->count()]);
        $this->assertSame(0, Notice::count());
    }

    public function test_many_lessons_are_shown_or_hidden_at_once(): void
    {
        [$a, $b, $c, $d] = [$this->lesson('ক'), $this->lesson('খ', ['is_published' => false]), $this->lesson('গ', ['is_published' => false, 'body' => null]), $this->lesson('ঘ')];
        $to = "/staff/lms/subjects/{$this->subject->id}/shown";
        $this->staff()->get($to)->assertOk()->assertSee('এখনো অসম্পূর্ণ');
        // Someone else hid the last one meanwhile: it was not touched here, so it stays as it is.
        $d->update(['is_published' => false]);
        $this->staff()->post($to, ['was' => [$a->id, $d->id], 'on' => [$b->id, $c->id, $d->id]])->assertSessionHas('notice', '১টি দেখানো হলো, ১টি লুকানো হলো। অসম্পূর্ণ, তাই লুকানোই আছে: গ');
        $this->assertSame([false, true, false, false], array_map(fn ($l) => $l->refresh()->is_published, [$a, $b, $c, $d]));
        $other = Subject::create(['name' => 'অন্য'])->chapters()->create(['title' => 'x'])->lessons()->create(['title' => 'x', 'kind' => 'text', 'body' => 'x']);
        $this->staff()->post($to, ['was' => [$other->id]]);
        $this->assertTrue($other->refresh()->is_published);
    }

    public function test_where_the_trainees_stop(): void
    {
        $lessons = [$this->lesson('ক'), $this->lesson('খ'), $this->lesson('গ')];
        $this->lesson('পরে', ['opens_on' => '2027-12-01']);
        $batch = $this->subject->batches[0]->id;
        $people = array_map(fn ($i) => $this->trainee(['ittc_id' => sprintf('11111111-1111-4111-8111-%012d', $i), 'code' => "T$i", 'name' => "Trainee $i", 'batch_id' => $batch]), range(1, 5));
        $did = function (int $who, int $lesson, bool $done, int $ago) use ($people, $lessons) {
            Progress::insert(['student_id' => $people[$who]->id, 'lesson_id' => $lessons[$lesson]->id, 'opened_at' => now()->subDays($ago), 'done_at' => $done ? now()->subDays($ago) : null, 'updated_at' => now()->subDays($ago)]);
        };
        // Two stopped before the second, one is at it since yesterday, one is done, and one has not begun.
        $did(0, 0, true, 20);
        $did(0, 1, false, 19);
        $did(1, 0, true, 9);
        $did(2, 0, true, 1);
        foreach ([0, 1, 2] as $i) {
            $did(3, $i, true, 30);
        }
        $page = $this->staff()->get("/staff/lms/subjects/{$this->subject->id}/progress?batch=$batch")->assertOk()->assertSee('বেশির ভাগ আটকে আছেন “খ” পাঠে।');
        $stops = $page->viewData('stops');
        $this->assertSame([5, 4, 1, 2], [$stops->all, $stops->begun, $stops->done, $stops->worst->stopped]);
        $this->assertSame([[4, 4, 0], [2, 1, 3], [1, 1, 0]], $stops->lessons->map(fn ($l) => [$l->opened, $l->finished, $l->here->count()])->all());
        $this->staff()->get('/staff/lms/subjects/'.Subject::create(['name' => 'খালি'])->id.'/progress')->assertOk();
    }

    public function test_the_space_of_the_files(): void
    {
        $this->staff()->get('/staff/lms/materials/space')->assertOk()->assertSee('এখনো কোনো ফাইল নেই।');
        $lesson = $this->lesson('ক', ['kind' => 'file', 'file_id' => $this->file('one', 3000)->id]);
        $seen = $this->subject->materials()->create(['kind' => 'pdf', 'title' => 'দেখা', 'file_id' => $this->file('two', 2000)->id]);
        $not = $this->subject->materials()->create(['kind' => 'pdf', 'title' => 'না দেখা', 'file_id' => $this->file('three', 1000)->id, 'original_id' => $this->file('four', 500)->id]);
        $seen->readers()->create(['student_id' => $this->trainee()->id, 'is_opened' => true]);
        $this->file('alone', 10);
        $this->travel(20)->days();
        $new = $this->subject->materials()->create(['kind' => 'pdf', 'title' => 'নতুন', 'file_id' => $this->file('five', 50)->id]);
        $page = $this->staff()->get('/staff/lms/materials/space')->assertOk();
        $this->assertSame(['material' => 3550, 'lesson' => 3000], $page->viewData('used')->map->size->all());
        $this->assertSame([$not->id], $page->viewData('unopened')->modelKeys());
        $this->assertSame(['ক', 'দেখা', 'না দেখা', 'না দেখা', 'নতুন', null], $page->viewData('largest')->map(fn ($f) => $f->page[0] ?? null)->all());
        $this->assertSame([6560, 6], [$page->viewData('total'), $page->viewData('count')]);
    }

    public function test_an_assignment_begins_as_an_old_one(): void
    {
        $old = Task::create(['subject_id' => $this->subject->id, 'title' => 'পুরোনো', 'body' => 'করুন', 'due_on' => '2026-02-10', 'rubric' => [['বিষয়', 7]], 'file_id' => $this->file('one')->id]);
        $this->staff()->get("/staff/lms/tasks/form?from=$old->id")->assertOk()->assertSee('করুন')->assertSee('value="7"', false)->assertSee("name=\"from\" value=\"$old->id\"", false)->assertDontSee('2026-02-10');
        $form = ['from' => $old->id, 'title' => 'নতুন', 'subject_id' => $this->subject->id, 'rubric' => [['বিষয়', 7]]];
        $this->staff()->post('/staff/lms/tasks/form', $form)->assertSessionHasErrors('due_on');
        $this->assertSame(1, File::count());
        $this->staff()->post('/staff/lms/tasks/form', $form + ['due_on' => '2027-07-01'])->assertSessionHasNoErrors();
        $new = Task::where('title', 'নতুন')->sole();
        $this->assertNotSame($old->file_id, $new->file_id);
        $this->assertSame('one', $new->file->name);
        $this->staff()->delete("/staff/lms/tasks/$old->id");
        Storage::disk('local')->assertExists($new->file->path);
    }
}
