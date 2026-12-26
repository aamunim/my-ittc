<?php

namespace Tests\Feature;

use App\Http\Middleware\PageLanguage;
use App\Models\Learn\Batch;
use App\Models\Learn\Binned;
use App\Models\Learn\ClassOff;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Holiday;
use App\Models\Learn\Material;
use App\Models\Learn\Notice;
use App\Models\Learn\Post;
use App\Models\Learn\Recording;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use App\Support\Bin;
use Illuminate\Http\UploadedFile;

/** The recordings of the classes, and what staff do for the LMS in the app. */
class LearnRecordingTest extends LearnTestCase
{
    private const LINK = 'https://youtu.be/abcdefghijk';

    private Batch $batch;

    private Student $one;

    private Teacher $me;

    private Subject $subject;

    private ClassTime $class;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2027-01-05 12:15:00'); // a Tuesday
        $this->withUnencryptedCookie(PageLanguage::STAFF, 'en');
        $this->batch = Batch::named('B.Ed', '2026');
        $this->one = $this->trainee(['batch_id' => $this->batch->id]);
        $this->me = $this->teacher();
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->teachers()->attach($this->me);
        $this->class = $this->online(['weekday' => 2]);
    }

    private function online(array $of = []): ClassTime
    {
        return ClassTime::forceCreate($of + ['subject_id' => $this->subject->id, 'batch_id' => $this->batch->id, 'starts_at' => '10:00', 'ends_at' => '11:00', 'link' => 'https://meet.example.com/a', 'created_at' => '2026-12-01']);
    }

    private function app(): static
    {
        return $this->staff()->withHeaders(['User-Agent' => 'MyIttcApp/2.0', 'Accept' => 'application/json']);
    }

    private function missing(): array
    {
        return Recording::missing(ClassTime::query())->map(fn ($c) => "$c->id $c->on")->all();
    }

    public function test_which_classes_still_need_one(): void
    {
        $id = $this->class->id;
        $this->assertSame(["$id 2027-01-05", "$id 2026-12-29"], $this->missing());
        // Not before it is over, nor when it was off or not online, nor from before it was in the routine.
        $this->online(['weekday' => 2, 'starts_at' => '12:00', 'ends_at' => '13:00', 'created_at' => '2027-01-02']);
        $this->online(['weekday' => 1, 'link' => null]);
        ClassOff::create(['class_id' => $id, 'day' => '2026-12-29']);
        $this->assertSame(["$id 2027-01-05"], $this->missing());
        Recording::for($this->class, today()->toImmutable())->fill(['link' => self::LINK])->save();
        $this->assertSame([], $this->missing());
    }

    public function test_one_that_was_not_recorded_is_not_asked_for(): void
    {
        $id = $this->class->id;
        $this->staff()->post('/staff/lms/recordings/none', ['class' => $id, 'day' => '2027-01-06'])->assertNotFound();
        $this->staff()->post('/staff/lms/recordings/none', ['class' => $id, 'day' => '2027-01-05'])->assertRedirect('/staff/lms/recordings');
        $this->assertSame(["$id 2026-12-29"], $this->missing());
        $this->setting('teachers_add', '1');
        $this->as($this->me)->delete('/learn/subjects/'.$this->subject->id."/no-recording?class=$id&day=2026-12-29")->assertRedirect();
        $this->assertSame([], $this->missing());
        // It is no recording to anyone.
        $this->assertSame(0, Recording::newest()->count());
        $this->as($this->one)->get('/learn/recordings/'.Recording::value('id'))->assertNotFound();
        Recording::query()->delete();
        $this->app()->delete("/staff/app/lms/recordings/$id/2027-01-05")->assertOk()->assertJson(['to' => 'staff/app/lms/recordings']);
        $this->assertSame(1, Recording::whereNull('link')->count());
    }

    public function test_staff_add_one_and_the_trainees_see_it(): void
    {
        $other = $this->trainee(['ittc_id' => '2', 'code' => 'ITTC-0002', 'batch_id' => Batch::named('B.Ed', '2025')->id]);
        $form = ['class' => $this->class->id, 'day' => '2027-01-05', 'link' => self::LINK, 'about' => 'Good questions', 'parts' => "0:00 Start\n\n১২:৩০ প্রশ্নের ৩ ধরন\n1:02:05 - End", 'tell' => 1];
        $this->staff()->get('/staff/lms/recordings')->assertOk()->assertSee('Not added yet')->assertSee('Psychology');
        $this->staff()->get('/staff/lms/recordings/form?class='.$this->class->id.'&day=2027-01-05')->assertOk()->assertSee('name="class"', false);
        $this->staff()->get('/staff/lms/recordings/form?class='.$this->class->id.'&day=2027-01-06')->assertNotFound();
        $this->staff()->post('/staff/lms/recordings/form', ['link' => 'https://example.com/v'] + $form)->assertSessionHasErrors('link');
        $this->staff()->post('/staff/lms/recordings/form', ['parts' => 'Start'] + $form)->assertSessionHasErrors('parts');
        $this->staff()->post('/staff/lms/recordings/form', $form)->assertSessionHasNoErrors();
        $r = Recording::sole();
        $this->assertSame([[0, 'Start'], [750, 'প্রশ্নের ৩ ধরন'], [3725, 'End']], $r->parts);
        $this->assertSame([$this->batch->id, '10:00', "0:00 Start\n12:30 প্রশ্নের ৩ ধরন\n1:02:05 End"], [$r->batch_id, $r->starts_at, $r->partsText()]);
        // Only those of its batch are told, once.
        $this->staff()->post("/staff/lms/recordings/form/$r->id", ['about' => 'Better'] + $form)->assertSessionHasNoErrors();
        $this->assertSame([$this->one->id], Notice::where('kind', 'recording')->pluck('student_id')->all());

        $this->as($this->one)->get('/learn/subjects/'.$this->subject->id.'?show=recordings')->assertOk()->assertSee('Better');
        $this->as($this->one)->get("/learn/recordings/$r->id?at=750")->assertOk()->assertSee('abcdefghijk?rel=0&amp;start=750', false)->assertSee('1:02:05');
        $this->get("/learn/recordings/$r->id")->assertOk();
        $this->assertSame(1, (int) Recording::newest()->sole()->opened);
        $this->get('/learn/notices')->assertOk()->assertSee('/learn/recordings/'.$r->id, false);
        $this->as($other)->get('/learn/subjects/'.$this->subject->id.'?show=recordings')->assertOk()->assertDontSee('Better');
        $this->as($other)->get("/learn/recordings/$r->id")->assertNotFound();
        $this->as($this->one)->getJson("/learn/recordings/$r->id")->assertJson(['page' => 'recording', 'video' => 'abcdefghijk', 'title' => 'Better', 'parts' => [1 => ['at' => 750, 'clock' => '12:30']]]);
        $this->getJson('/learn/subjects/'.$this->subject->id.'?show=recordings')->assertJsonPath('rows.0.go', ['recording', $r->id]);
        $this->one->update(['is_active' => true, 'overdue' => 5000]);

        // Into the bin and back, with who opened it.
        $this->staff()->delete("/staff/lms/recordings/$r->id")->assertRedirect('/staff/lms/recordings');
        $this->assertSame([0, 0], [Recording::count(), Notice::where('kind', 'recording')->count()]);
        $this->assertNull(Bin::restore(Binned::sole()));
        $this->assertSame(1, (int) Recording::newest()->sole()->opened);
    }

    public function test_one_of_no_class_finds_its_class_in_the_routine(): void
    {
        $this->staff()->post('/staff/lms/recordings/form', ['subject_id' => $this->subject->id, 'batch_id' => $this->batch->id, 'day' => '2027-01-05', 'link' => self::LINK])->assertSessionHasNoErrors();
        $this->assertSame($this->class->id, Recording::sole()->class_id);
        $this->assertSame(0, Notice::where('kind', 'recording')->count());
        // A second of that day, and one of a day without a class, stand by themselves.
        foreach (['2027-01-05', '2027-01-04'] as $day) {
            $this->staff()->post('/staff/lms/recordings/form', ['subject_id' => $this->subject->id, 'batch_id' => $this->batch->id, 'day' => $day, 'link' => self::LINK])->assertSessionHasNoErrors();
        }
        $this->assertSame(2, Recording::whereNull('class_id')->count());
        $this->staff()->post('/staff/lms/recordings/form', ['subject_id' => $this->subject->id, 'day' => '2027-01-09', 'link' => self::LINK])->assertSessionHasErrors('day');
        // The class goes from the routine, its recordings stay.
        $this->class->delete();
        $this->assertSame(3, Recording::count());
    }

    public function test_a_teacher_adds_the_recording_of_an_own_class(): void
    {
        $id = $this->subject->id;
        $edit = "/learn/subjects/$id/edit-recording?class={$this->class->id}&day=2027-01-05";
        $this->setting('teachers_add', '0');
        $this->as($this->me)->get("/learn/subjects/$id?show=recordings")->assertOk()->assertSee('Recording not added yet')->assertDontSee('edit-recording');
        $this->get($edit)->assertNotFound();
        $this->setting('teachers_add', '1');
        $this->get('/learn')->assertOk()->assertSee('Recordings to add');
        $this->getJson('/learn')->assertJsonCount(2, 'recordings')->assertJsonPath('recordings.0.to', ltrim($edit, '/'));
        $this->getJson("/learn/subjects/$id?show=recordings")->assertJsonCount(2, 'missing')->assertJsonPath('add.to', "learn/subjects/$id/edit-recording");
        $this->get($edit)->assertOk();
        $form = $this->getJson($edit)->assertOk()->assertJsonPath('page', 'teacher.edit-recording')->json();
        $this->assertSame(['link', 'about', 'parts', 'tell'], array_column($form['fields'], 'name'));
        $this->postJson('/'.$form['send'], ['link' => self::LINK, 'tell' => '1'])->assertOk()->assertJson(['to' => 'learn/recordings/'.Recording::sole()->id]);
        $r = Recording::sole();
        $this->assertSame([$this->me->name, $this->class->id], [$r->who, $r->class_id]);
        $this->getJson("/learn/recordings/$r->id")->assertJsonPath('edit', "learn/subjects/$id/edit-recording/$r->id");
        $this->get("/learn/recordings/$r->id")->assertOk();
        $this->get("/learn/subjects/$id/edit-recording/$r->id")->assertOk()->assertDontSee('name="tell"', false);
        // Not that of somebody else's subject.
        $not = Subject::create(['name' => 'অন্য', 'name_en' => 'Elsewhere']);
        $far = $this->online(['subject_id' => $not->id, 'weekday' => 2]);
        $this->get("/learn/subjects/$id/edit-recording?class=$far->id&day=2027-01-05")->assertNotFound();
        $this->get("/learn/subjects/$not->id/edit-recording")->assertNotFound();
    }

    public function test_the_office_keeps_recordings_in_the_app(): void
    {
        $home = $this->app()->get('/staff/app')->assertOk()->json();
        $this->assertSame(['staff/app/lms/recordings', '2'], [$home['todo'][0]['to'], $home['todo'][0]['tag']]);
        $this->assertSame('LMS', $home['groups'][1]['title']);
        $board = $this->app()->get('/staff/app/lms/recordings')->assertOk()->json();
        $this->assertSame('staff/app/lms/recordings/'.$this->class->id.'/2027-01-05', $board['rows'][0]['to']);
        $form = $this->app()->get('/'.$board['rows'][0]['to'])->assertOk()->json();
        $this->assertSame(['link', 'about', 'parts', 'tell'], array_column($form['fields'], 'name'));
        $this->app()->post('/'.$form['send'], ['link' => 'no'])->assertUnprocessable();
        $this->app()->post('/'.$form['send'], ['link' => self::LINK, 'about' => 'Good questions', 'parts' => '', 'tell' => '1'])->assertOk()->assertJson(['to' => 'staff/app/lms/recordings']);
        $r = Recording::sole();
        $this->assertSame(1, Notice::where('kind', 'recording')->count());
        $this->app()->get("/staff/app/lms/recordings/$r->id")->assertOk()->assertJsonPath('fields.0.value', self::LINK);
        $this->app()->delete("/staff/app/lms/recordings/$r->id")->assertOk()->assertJson(['to' => 'staff/app/lms/recordings']);
        $this->app()->get('/staff/app/lms/recordings/new')->assertOk()->assertJsonPath('fields.0.name', 'subject_id');
        $this->app()->post('/staff/app/lms/recordings/new', ['subject_id' => $this->subject->id, 'batch_id' => '', 'day' => '2027-01-04', 'link' => self::LINK])->assertOk();
    }

    public function test_the_office_sets_links_and_cancels_classes_in_the_app(): void
    {
        $this->online(['weekday' => 3, 'link' => null]);
        $rows = $this->app()->get('/staff/app/lms/classes')->assertOk()->json('rows');
        $this->assertSame([['Over', null], ['No link', $to = 'staff/app/lms/classes/'.ClassTime::latest('id')->value('id').'/2027-01-06']], array_map(fn ($r) => [$r['tag'], $r['to']], $rows));
        $this->app()->get("/$to")->assertOk();
        $this->app()->post("/$to", ['link' => 'nothing', 'held' => '1'])->assertUnprocessable();
        $this->app()->post("/$to", ['link' => 'https://meet.example.com/b', 'held' => '1', 'why' => ''])->assertOk();
        $this->assertSame('https://meet.example.com/b', ClassTime::latest('id')->value('link'));
        // Another link of that day only is shown, and saved as it is changes nothing.
        ClassTime::latest('id')->first()->links()->create(['day' => '2027-01-06', 'link' => 'https://meet.example.com/day']);
        $this->app()->get("/$to")->assertJsonPath('fields.0.value', 'https://meet.example.com/day');
        $this->app()->post("/$to", ['link' => 'https://meet.example.com/day', 'held' => '1'])->assertOk();
        $this->assertSame('https://meet.example.com/b', ClassTime::latest('id')->value('link'));
        $this->app()->post("/$to", ['link' => 'https://meet.example.com/c', 'held' => '1'])->assertOk();
        $this->assertSame(0, ClassTime::latest('id')->first()->links()->count());
        $this->app()->post("/$to", ['link' => 'https://meet.example.com/b', 'held' => '1'])->assertOk();
        $this->app()->post("/$to", ['link' => 'https://meet.example.com/b', 'held' => '0', 'why' => 'Rain'])->assertOk()->assertJson(['ok' => 'The class is cancelled.']);
        $this->assertSame(['Rain', 2], [ClassOff::sole()->why, Notice::where('kind', 'off')->count()]);
        $this->app()->get('/staff/app/lms/classes')->assertJsonPath('rows.1.tag', 'Cancelled');
        $this->app()->post("/$to", ['link' => 'https://meet.example.com/b', 'held' => '1'])->assertOk();
        $this->assertSame(0, ClassOff::count());
        $this->app()->get('/staff/app/lms/classes/'.$this->class->id.'/2027-01-06')->assertNotFound();
    }

    public function test_the_office_keeps_holidays_and_notices_in_the_app(): void
    {
        $this->app()->post('/staff/app/lms/holidays/new', ['name_en' => 'Winter holiday', 'name' => '', 'from_day' => '2027-01-20', 'to_day' => ''])->assertOk()->assertJson(['to' => 'staff/app/lms/holidays']);
        $h = Holiday::sole();
        $this->app()->get('/staff/app/lms/holidays')->assertJsonPath('rows.0.title', 'Winter holiday');
        $this->app()->get("/staff/app/lms/holidays/$h->id")->assertOk()->assertJson(['send' => '', 'drop' => ['to' => "staff/app/lms/holidays/$h->id"]]);
        $this->app()->delete("/staff/app/lms/holidays/$h->id")->assertOk();
        $this->assertSame(0, Holiday::count());

        $this->app()->get('/staff/app/lms/posts/new')->assertOk()->assertJsonPath('fields.0.options.0.0', 'all');
        $this->app()->post('/staff/app/lms/posts/new', ['to' => 'nobody', 'title' => 'x'])->assertUnprocessable();
        $this->app()->post('/staff/app/lms/posts/new', ['to' => 'b'.$this->batch->id, 'title' => 'Library', 'body' => 'Open on Friday', 'is_pinned' => '1'])->assertOk()->assertJson(['to' => 'staff/app/lms/posts']);
        $p = Post::sole();
        $this->assertSame([true, true, 1], [$p->is_pinned, (bool) $p->told_at, $p->readers()->count()]);
        $this->app()->get('/staff/app/lms/posts')->assertJsonPath('rows.0.tag', '0 of 1 read it');
        $this->app()->get("/staff/app/lms/posts/$p->id")->assertOk()->assertJsonPath('fields.1.value', 'Open on Friday');
        $this->app()->delete("/staff/app/lms/posts/$p->id")->assertOk();
        $this->assertNull($p->fresh()->told_at);
        $this->app()->delete("/staff/app/lms/posts/$p->id")->assertOk();
        $this->assertSame(0, Post::count());
    }

    public function test_the_office_adds_materials_in_the_app(): void
    {
        $this->app()->get('/staff/app/lms/materials/new')->assertOk()->assertJsonPath('fields.0.options.0.1', 'Psychology');
        $this->app()->post('/staff/app/lms/materials/new', ['subject' => '', 'what' => 'file'])->assertUnprocessable();
        $this->app()->post('/staff/app/lms/materials/new', ['subject' => $this->subject->id, 'what' => 'file', 'title_en' => 'Week 6', 'title' => '', 'is_downloadable' => '1', 'files' => [UploadedFile::fake()->createWithContent('a.pdf', "%PDF-1.4\n")]])->assertOk()->assertJson(['to' => 'staff/app/lms/materials']);
        $m = Material::sole();
        $lesson = $this->subject->chapters()->create(['title' => 'x'])->lessons()->create(['title' => 'y', 'kind' => 'text', 'body' => 'z']);
        $m->update(['lesson_id' => $lesson->id]);
        $this->app()->get('/staff/app/lms/materials')->assertJsonPath('rows.0.title', 'Week 6');
        $this->app()->get("/staff/app/lms/materials/$m->id")->assertOk();
        $this->app()->post("/staff/app/lms/materials/$m->id", ['title_en' => 'Week 7', 'title' => '', 'is_published' => '', 'is_downloadable' => ''])->assertOk();
        $m->refresh();
        $this->assertSame(['Week 7', false, false, $lesson->id, 'pdf'], [$m->title_en, $m->is_published, $m->is_downloadable, $m->lesson_id, $m->kind]);
        $this->app()->post('/staff/app/lms/materials/new', ['subject' => $this->subject->id, 'what' => 'link', 'title_en' => 'Site', 'link' => 'https://example.com/a'])->assertOk();
        $this->app()->delete("/staff/app/lms/materials/$m->id")->assertOk();
        $this->assertSame('link', Material::sole()->kind);
    }
}
