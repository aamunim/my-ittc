<?php

namespace Tests\Feature;

use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\Chapter;
use App\Models\Learn\File;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\Progress;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

class LearnContentTest extends LearnTestCase
{
    private Student $me;

    private Subject $subject;

    protected function setUp(): void
    {
        parent::setUp();
        $batch = Batch::named('B.Ed', '2026');
        $this->me = $this->trainee(['batch_id' => $batch->id]);
        $this->subject = Subject::create(['name' => 'শিক্ষা মনোবিজ্ঞান', 'name_en' => 'Psychology']);
        $this->subject->batches()->attach($batch);
    }

    private function lesson(array $of = []): Lesson
    {
        $chapter = $this->subject->chapters()->firstOrCreate(['title' => 'এক', 'title_en' => 'One']);

        return $chapter->lessons()->create($of + ['title' => 'পাঠ', 'title_en' => 'Lesson A', 'kind' => 'text', 'body' => "First\n\n- a\n- b https://example.com/x."]);
    }

    private function upload(string $name, string $data): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, $data);
    }

    public function test_a_trainee_sees_only_the_subjects_of_their_batch(): void
    {
        $other = Subject::create(['name' => 'অন্য', 'name_en' => 'Other']);
        $other->batches()->attach(Batch::named('B.Ed', '2025'));
        Subject::create(['name' => 'সবার', 'name_en' => 'For all']);
        $hidden = Subject::create(['name' => 'লুকানো', 'name_en' => 'Not yet', 'is_published' => false]);
        $this->as($this->me)->get('/learn/subjects')->assertOk()->assertSee('Psychology')->assertSee('For all')->assertDontSee('Other')->assertDontSee('Not yet');
        $this->get("/learn/subjects/$other->id")->assertNotFound();
        $this->get("/learn/subjects/$hidden->id")->assertNotFound();
        $teacher = $this->teacher();
        $teacher2 = $this->teacher(['phone' => '01800000000']);
        $hidden->teachers()->attach($teacher);
        $this->as($teacher)->get('/learn/subjects')->assertSee('Not yet')->assertDontSee('Psychology');
        $this->as($teacher2)->get('/learn/subjects')->assertDontSee('Not yet');
    }

    public function test_lessons_open_on_their_day_and_are_finished(): void
    {
        $a = $this->lesson();
        $b = $this->lesson(['title_en' => 'Lesson B', 'kind' => 'video', 'link' => 'https://youtu.be/abcdefghijk']);
        $later = $this->lesson(['title_en' => 'Lesson C', 'opens_on' => today()->addDays(3)]);
        $hidden = $this->lesson(['title_en' => 'Lesson D', 'is_published' => false]);
        $this->as($this->me)->get('/learn')->assertOk()->assertSee('Lesson A')->assertSee('0% done');
        $this->get("/learn/subjects/{$this->subject->id}")->assertOk()->assertSee('Lesson C')->assertSee('Opens on')->assertDontSee('Lesson D');
        $this->get("/learn/subjects/lesson/$later->id")->assertNotFound();
        $this->get("/learn/subjects/lesson/$hidden->id")->assertNotFound();
        $this->get("/learn/subjects/lesson/$a->id")->assertOk()->assertSee('<li>a</li>', false)->assertSee('href="https://example.com/x"', false)->assertSee("/learn/subjects/lesson/$b->id", false);
        $this->post("/learn/subjects/lesson/$a->id/done", ['done' => 1])->assertRedirect();
        $this->get('/learn')->assertSee('Lesson B')->assertSee('50% done');
        $this->get("/learn/subjects/lesson/$b->id")->assertSee('youtube-nocookie.com/embed/abcdefghijk', false);
        $this->putJson("/learn/subjects/lesson/$b->id/note", ['note' => 'mine'])->assertOk();
        $this->get("/learn/subjects/lesson/$b->id")->assertSee('mine');
        $this->post("/learn/subjects/lesson/$a->id/done", ['done' => 0]);
        $this->assertNull(Progress::where('lesson_id', $a->id)->sole()->done_at);
        $this->putJson("/learn/subjects/lesson/$later->id/note", ['note' => 'x'])->assertNotFound();
        $this->get("/bn/learn/subjects/lesson/$a->id")->assertOk()->assertSee('শেষ করেছি');
    }

    public function test_staff_make_a_subject_with_lessons(): void
    {
        $teacher = $this->teacher();
        $this->staff()->post('/staff/lms/subjects', [])->assertSessionHasErrors('name');
        $this->staff()->post('/staff/lms/subjects', ['name' => 'বাংলা ব্যাকরণ', 'teachers' => [$teacher->id], 'batches' => [$this->me->batch_id]])->assertSessionHasNoErrors();
        $subject = Subject::latest('id')->first();
        $url = "/staff/lms/subjects/$subject->id";
        $this->staff()->get($url)->assertOk()->assertSee('বাংলা ব্যাকরণ');
        $video = ['title' => 'ভিডিও', 'new_chapter' => 'এক', 'kind' => 'video', 'link' => 'https://vimeo.com/1', 'is_published' => 1];
        $this->staff()->post("$url/lesson", $video)->assertSessionHasErrors('link');
        $this->staff()->post("$url/lesson", ['link' => 'https://youtu.be/abcdefghijk'] + $video)->assertSessionHasNoErrors();
        $chapter = Chapter::latest('id')->first();
        $pdf = ['title' => 'ফাইল', 'chapter' => $chapter->id, 'kind' => 'file', 'is_published' => 1];
        $this->staff()->post("$url/lesson", $pdf + ['file' => $this->upload('x.pdf', 'not a pdf')])->assertSessionHasErrors('file');
        $this->staff()->post("$url/lesson", $pdf + ['file' => $this->upload('x.pdf', '%PDF-1.4 one')])->assertSessionHasNoErrors();
        [$first, $second] = $subject->lessons()->get()->all();
        $this->assertSame(['ভিডিও', 'ফাইল'], [$first->title, $second->title]);
        $this->staff()->get("$url/lesson/$second->id")->assertRedirect("$url?lesson=$second->id");
        $this->staff()->get("$url?lesson=$second->id")->assertOk()->assertSee('x.pdf');

        // Another PDF takes the place of the old one, whose file goes.
        $old = $second->file;
        $this->staff()->post("$url/lesson/$second->id", $pdf + ['file' => $this->upload('y.pdf', '%PDF-1.4 two')])->assertSessionHasNoErrors();
        Storage::disk('local')->assertMissing($old->path);
        $this->assertSame(1, File::count());
        $this->as($this->me)->get("/learn/subjects/lesson/$second->id/file")->assertOk()->assertHeader('Content-Type', 'application/pdf')->assertStreamedContent('%PDF-1.4 two');
        $this->staff()->delete($url)->assertSessionHas('notice');
        $this->staff()->delete("/staff/lms/lessons/$second->id")->assertSessionHas('ok');
        $this->staff()->delete("/staff/lms/lessons/$first->id");
        $this->emptyBin();
        $this->assertSame([0, 0], [File::count(), $subject->chapters()->count()]);
        $this->staff()->delete($url)->assertSessionHas('ok');
        $this->staff()->get('/staff/lms/subjects')->assertOk()->assertDontSee('বাংলা ব্যাকরণ');
        $this->staff()->get("/staff/lms/subjects/{$this->subject->id}/lesson/999")->assertNotFound();
    }

    public function test_chapters_and_lessons_are_put_in_order(): void
    {
        $url = "/staff/lms/subjects/{$this->subject->id}";
        $save = ['X-Beside' => 'save', 'X-Requested-With' => 'XMLHttpRequest', 'Accept' => 'application/json'];
        $this->staff()->post("$url/add", ['what' => 'chapter'])->assertRedirect($url);
        $this->staff()->post("$url/add")->assertSessionHasNoErrors();
        $this->staff()->post("$url/add")->assertSessionHasNoErrors();
        $this->staff()->post("$url/add", ['what' => 'chapter']);
        [$a, $b] = $this->subject->chapters()->get()->all();
        [$one, $two] = $a->lessons()->get()->all();
        $this->assertSame(['অধ্যায় ১', 'Chapter 2', false], [$a->title, $b->title_en, $one->is_published]);

        $this->staff()->post("$url/order", ['order' => [$b->id => (string) $two->id, $a->id => (string) $one->id]], $save)->assertOk()->assertExactJson(['message' => null]);
        $this->assertSame([$two->id, $one->id], $this->subject->lessons()->pluck('learn_lessons.id')->all());
        $this->assertSame([$b->id, 1], [$two->refresh()->chapter_id, $two->position]);
        // Not the lessons that are there: someone else has added or deleted one.
        $this->staff()->post("$url/order", ['order' => [$b->id => "$two->id", $a->id => '']], $save)->assertStatus(409)->assertJsonStructure(['message']);
        $this->staff()->post("$url/order", ['order' => [$b->id => "$two->id,$one->id"]], $save)->assertStatus(409);
        $this->staff()->post("$url/order", ['order' => [$b->id => "$two->id,$one->id", $a->id => '']], $save)->assertOk();

        $this->staff()->delete("/staff/lms/chapters/$b->id")->assertStatus(409);
        $this->staff()->get($url)->assertSee('অধ্যায়টি মুছুন');
        $this->staff()->delete("/staff/lms/chapters/$a->id")->assertRedirect($url);
        $this->assertSame([$b->id], $this->subject->chapters()->pluck('id')->all());

        $other = Subject::create(['name' => 'দুই', 'position' => 9]);
        $this->staff()->post('/staff/lms/subjects/order', ['order' => ['all' => "$other->id,{$this->subject->id}"]], $save)->assertOk();
        $this->assertSame($other->id, Subject::orderBy('position')->first()->id);
        $this->staff()->post('/staff/lms/subjects/order', ['order' => ['all' => "$other->id"]], $save)->assertStatus(409);
    }

    public function test_a_hidden_lesson_saves_itself_before_it_is_complete(): void
    {
        $url = "/staff/lms/subjects/{$this->subject->id}";
        $save = ['X-Beside' => 'save', 'X-Requested-With' => 'XMLHttpRequest', 'Accept' => 'application/json'];
        $this->staff()->post("$url/add");
        $lesson = $this->subject->lessons()->sole();
        $form = ['title' => 'আলো', 'title_en' => 'Light', 'chapter' => $lesson->chapter_id, 'kind' => 'video'];
        $this->staff()->post("$url/lesson/$lesson->id", $form, $save)->assertOk()->assertSessionMissing('ok');
        $this->staff()->post("$url/lesson/$lesson->id", $form + ['body' => 'Look'], $save)->assertOk();
        $this->assertSame(['Light', 'video', null, 'Look'], [$lesson->refresh()->title_en, $lesson->kind, $lesson->link, $lesson->body]);
        $this->staff()->get("$url?lesson=$lesson->id")->assertOk();
        // Its teacher sees it too, as it is.
        $teacher = $this->teacher();
        $this->subject->teachers()->sync([$teacher->id]);
        $this->as($teacher)->get("/learn/subjects/lesson/$lesson->id")->assertOk();
        $lesson->update(['kind' => 'file']);
        $this->as($teacher)->get("/learn/subjects/lesson/$lesson->id")->assertOk();
        $this->as($this->me)->get("/learn/subjects/lesson/$lesson->id")->assertNotFound();
        // To be seen it must be whole.
        $this->staff()->post("$url/lesson/$lesson->id", $form + ['is_published' => 1], $save)->assertStatus(422)->assertJsonValidationErrorFor('link');
        $this->staff()->post("$url/lesson/$lesson->id", ['link' => 'https://vimeo.com/1'] + $form, $save)->assertStatus(422);
        $this->staff()->post("$url/lesson/$lesson->id", $form + ['is_published' => 1, 'link' => 'https://youtu.be/abcdefghijk'], $save)->assertOk();
        $this->assertTrue($lesson->refresh()->is_published);
        $this->assertSame(1, Activity::where('action', 'changed')->count());
        $this->as($this->me)->get("/learn/subjects/lesson/$lesson->id")->assertOk();
    }

    public function test_the_average_that_is_finished(): void
    {
        [$a, $b] = [$this->lesson(), $this->lesson()];
        $this->lesson(['is_published' => false]);
        $mate = $this->trainee(['ittc_id' => '22222222-2222-4222-8222-222222222222', 'code' => 'ITTC-0002', 'batch_id' => $this->me->batch_id]);
        $of = fn () => Subject::finished(Subject::with('batches')->get())->all();
        $this->assertSame([$this->subject->id => 0], $of());
        foreach ([[$a, $this->me], [$b, $this->me], [$a, $mate]] as [$lesson, $who]) {
            Progress::create(['lesson_id' => $lesson->id, 'student_id' => $who->id, 'done_at' => now()]);
        }
        $this->assertSame([$this->subject->id => 75], $of());
        $this->staff()->get('/staff/lms/subjects')->assertSee('গড়ে ৭৫% শেষ');
        $this->staff()->get('/staff/lms/subjects?show=hidden')->assertOk()->assertDontSee('গড়ে ৭৫% শেষ');
        $mate->update(['is_active' => false]);
        $this->assertSame([$this->subject->id => 100], $of());
    }

    public function test_many_materials_at_once_and_one_beside_the_page(): void
    {
        $beside = ['X-Requested-With' => 'XMLHttpRequest'];
        $go = $beside + ['X-Beside' => 'go', 'Accept' => 'application/json'];
        $lesson = $this->lesson();
        $this->staff()->post('/staff/lms/materials/form', ['place' => $this->subject->id.':'.$lesson->id, 'what' => 'file', 'files' => [$this->upload('One.pdf', '%PDF-1'), $this->upload('Two.pdf', '%PDF-2')]], $go)->assertOk()->assertJson(['to' => url('/staff/lms/materials')]);
        $this->staff()->post('/staff/lms/materials/form', ['what' => 'file'], $go)->assertStatus(422);
        [$one, $two] = Material::orderBy('id')->get()->all();
        $this->staff()->get("/staff/lms/materials/$one->id", $beside)->assertOk()->assertSee('One')->assertSee('১ জনের মধ্যে ০ জন')->assertDontSee('<html', false);
        $this->staff()->get("/staff/lms/materials/$one->id")->assertOk()->assertSee('<html', false);
        $this->staff()->get('/staff/lms/materials?view=list')->assertOk()->assertSee('One')->assertSee('data-all', false);

        $ids = ['ids' => [$one->id, $two->id]];
        $this->staff()->post('/staff/lms/materials/bulk', $ids + ['do' => 'hide'])->assertSessionHas('ok');
        $this->assertSame(0, Material::where('is_published', true)->count());
        $this->staff()->post('/staff/lms/materials/bulk', $ids + ['do' => 'move'])->assertSessionHasErrors('to');
        $this->staff()->post('/staff/lms/materials/bulk', $ids + ['do' => 'move', 'to' => $this->subject->id]);
        $this->assertSame($lesson->id, $one->refresh()->lesson_id);
        $other = Subject::create(['name' => 'দুই']);
        $this->staff()->post('/staff/lms/materials/bulk', $ids + ['do' => 'move', 'to' => $other->id]);
        $this->assertSame([$other->id, null], [$one->refresh()->subject_id, $one->lesson_id]);
        $this->staff()->post('/staff/lms/materials/bulk', $ids + ['do' => 'delete'])->assertSessionHas('ok');
        $this->emptyBin();
        $this->assertSame([0, 0, []], [Material::count(), File::count(), Storage::disk('local')->allFiles('learn')]);
    }

    public function test_materials_come_together_and_a_powerpoint_finds_its_pdf(): void
    {
        $lesson = $this->lesson();
        $this->staff()->get("/staff/lms/materials/form?subject={$this->subject->id}")->assertOk();
        $this->staff()->post('/staff/lms/materials/form', ['place' => $this->subject->id.':', 'what' => 'file', 'files' => [$this->upload('a.pdf', '%PDF-1'), $this->upload('b.exe', 'MZ')]])->assertSessionHasErrors('files');
        $this->assertSame([], Storage::disk('local')->allFiles('learn'));
        $files = [$this->upload('Slides one.pptx', "PK\x03\x04ppt"), $this->upload('slides one.pdf', '%PDF-1.4'), $this->upload('Form.docx', "PK\x03\x04doc"), $this->upload('Talk.mp3', 'ID3xx')];
        $this->staff()->post('/staff/lms/materials/form', ['place' => $this->subject->id.':'.$lesson->id, 'what' => 'file', 'files' => $files, 'is_downloadable' => 1])->assertSessionHasNoErrors()->assertRedirect('/staff/lms/materials');
        $this->assertSame(['slides', 'word', 'audio'], Material::orderBy('id')->pluck('kind')->all());
        [$slides, $form, $talk] = Material::orderBy('id')->get()->all();
        $this->assertSame(['Slides one', 'pdf', 'pptx'], [$slides->title, $slides->file->ext, $slides->source->ext]);
        $this->staff()->get('/staff/lms/materials')->assertOk()->assertSee('PDF কপি নেই');

        $this->as($this->me)->get("/learn/subjects/lesson/$lesson->id")->assertSee('Slides one');
        $this->get("/learn/materials/$slides->id")->assertOk()->assertSee('data-pdf', false);
        $this->get("/learn/materials/$slides->id/file")->assertStreamedContent('%PDF-1.4');
        $this->get("/learn/materials/$slides->id/file?download=1")->assertStreamedContent("PK\x03\x04ppt")->assertDownload('Slides one.pptx');
        $this->get("/learn/materials/$form->id")->assertOk()->assertSee('cannot be read here');
        $this->get("/learn/materials/$talk->id")->assertOk()->assertSee('<audio', false);
        $this->assertSame(1, $slides->readers()->where('is_opened', true)->count());

        // Its PDF copy, given later.
        $this->staff()->post("/staff/lms/materials/form/$form->id", ['place' => $this->subject->id.':', 'what' => 'file', 'title' => 'ফর্ম', 'pdf' => $this->upload('f.pdf', '%PDF-1.5')])->assertSessionHasNoErrors();
        $form->refresh();
        $this->assertSame(['ফর্ম', 'word', 'pdf', 'docx', null, false], [$form->title, $form->kind, $form->file->ext, $form->source->ext, $form->lesson_id, $form->is_downloadable]);
        $this->get("/learn/materials/$form->id/file?download=1")->assertForbidden();
        $this->get("/learn/materials/$form->id/file")->assertOk();
        $this->staff()->post("/staff/lms/materials/$form->id/flip", ['flag' => 'is_published']);
        $this->get("/learn/materials/$form->id")->assertNotFound();
        $this->staff()->delete("/staff/lms/materials/$form->id");
        $this->emptyBin();
        $this->assertCount(3, Storage::disk('local')->allFiles('learn'));
    }

    public function test_notes_links_search_and_saved_ones(): void
    {
        $form = ['place' => $this->subject->id.':', 'title' => 'লেকচার নোট', 'title_en' => 'Lecture notes'];
        $this->staff()->post('/staff/lms/materials/form', $form + ['what' => 'note'])->assertSessionHasErrors('body');
        $this->staff()->post('/staff/lms/materials/form', $form + ['what' => 'note', 'body' => '<b>x</b> text']);
        $this->staff()->post('/staff/lms/materials/form', $form + ['what' => 'link', 'link' => 'javascript:alert(1)'])->assertSessionHasErrors('link');
        $this->staff()->post('/staff/lms/materials/form', ['title_en' => 'Open book', 'what' => 'link', 'link' => 'https://example.com/book'] + $form);
        $note = Material::where('kind', 'note')->sole();
        $this->as($this->me)->get("/learn/materials/$note->id")->assertOk()->assertSee('&lt;b&gt;x&lt;/b&gt; text', false);
        $this->get('/learn/materials')->assertSee('Lecture notes')->assertSee('Open book')->assertSee('example.com');
        $this->get('/learn/materials?kind=link')->assertDontSee('Lecture notes');
        $this->get('/learn/materials?q=lecture')->assertSee('Lecture notes')->assertDontSee('Open book');
        $this->get('/learn/materials?q=psycho')->assertSee('Lecture notes');
        $this->post("/learn/materials/$note->id/star", ['on' => 1]);
        $this->get('/learn/materials?kind=saved')->assertSee('Lecture notes')->assertDontSee('Open book');
    }

    public function test_an_overdue_fee_closes_lessons_and_files(): void
    {
        $lesson = $this->lesson();
        $file = File::keep($this->upload('a.pdf', '%PDF-1.4'), ['pdf']);
        $material = Material::create(['subject_id' => $this->subject->id, 'kind' => 'pdf', 'title' => 'x', 'file_id' => $file->id]);
        $this->me->update(['overdue' => 3000, 'overdue_since' => today()->subDays(20)]);
        $this->fee('limit', ['submit']);
        $this->as($this->me);
        foreach (["subjects/{$this->subject->id}", "subjects/lesson/$lesson->id", 'materials', "materials/$material->id"] as $page) {
            $this->get("/learn/$page")->assertOk()->assertSee('Closed until the fee is paid');
        }
        $this->get("/learn/materials/$material->id/file")->assertForbidden();
        $this->post("/learn/subjects/lesson/$lesson->id/done", ['done' => 1])->assertForbidden();
        $this->get('/learn')->assertOk()->assertDontSee('Lesson A');
        $this->fee('limit', ['lesson']);
        $this->get("/learn/materials/$material->id/file")->assertOk();
    }

    public function test_teachers_add_to_their_own_subjects_when_allowed(): void
    {
        $teacher = $this->teacher();
        $this->subject->teachers()->attach($teacher);
        $url = "/learn/subjects/{$this->subject->id}";
        $lesson = ['title' => 'নতুন', 'new_chapter' => 'এক', 'kind' => 'text', 'body' => 'x'];
        $this->as($teacher)->get("$url/edit-lesson")->assertNotFound();
        $this->post("$url/edit-lesson", $lesson)->assertNotFound();
        $this->setting('teachers_add', '1');
        $this->get("$url/edit-lesson")->assertOk();
        $this->post("$url/edit-lesson", $lesson)->assertSessionHasNoErrors();
        $made = Lesson::sole();
        $this->get("/learn/subjects/lesson/$made->id")->assertOk()->assertSee('Change');
        $this->post("$url/edit-lesson/$made->id", ['title' => 'বদলানো', 'chapter' => $made->chapter_id, 'kind' => 'text', 'body' => 'y'])->assertSessionHasNoErrors();
        $this->assertSame('বদলানো', $made->refresh()->title);
        $this->get("$url/edit-material?lesson=$made->id")->assertOk();
        $this->post("$url/edit-material", ['what' => 'note', 'title' => 'নোট', 'body' => 'z', 'lesson' => $made->id])->assertSessionHasNoErrors();
        $this->assertSame($made->id, Material::sole()->lesson_id);
        $other = Subject::create(['name' => 'অন্য']);
        $this->post("/learn/subjects/$other->id/edit-lesson", $lesson)->assertNotFound();
        $this->as($this->me)->get("$url/edit-lesson")->assertNotFound();
    }
}
