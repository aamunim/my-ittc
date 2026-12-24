<?php

namespace Tests\Feature;

use App\Http\Middleware\PageLanguage;
use App\Models\Activity;
use App\Models\Learn\Binned;
use App\Models\Learn\File;
use App\Models\Learn\Subject;
use App\Models\Repo\Item;
use App\Models\Repo\Lecture;
use App\Models\Repo\Version;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use ZipArchive;

/** The teachers' repository, as staff keep it. */
class RepositoryTest extends LearnTestCase
{
    private Subject $subject;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withUnencryptedCookie(PageLanguage::STAFF, '');
        Storage::fake('local');
        $this->subject = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology', 'is_published' => true]);
    }

    private function lecture(int $n = 1, array $of = []): Lecture
    {
        return Lecture::create($of + ['subject_id' => $this->subject->id, 'position' => $n, 'title' => "Topic $n"]);
    }

    private function pdf(string $name = 'Handout.pdf', string $more = ''): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, "%PDF-1.4\n$more");
    }

    private function pptx(string $name = 'Slides.pptx'): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, "PK\x03\x04 slides");
    }

    public function test_only_staff_come_in(): void
    {
        $lecture = $this->lecture();
        $this->get('/staff/repository')->assertRedirect('/staff/login');
        $this->as($this->trainee())->get("/staff/repository/{$this->subject->id}")->assertRedirect('/staff/login');
        $this->as($this->teacher())->post("/staff/repository/class/$lecture->id/files", ['files' => [$this->pdf()]])->assertRedirect('/staff/login');
        $this->assertSame(0, Item::count());
    }

    public function test_classes_come_from_lines_numbers_and_cells_of_excel(): void
    {
        $this->staff()->get('/staff/repository')->assertOk()->assertSee('Psychology')->assertSee('Add its classes');
        $to = "/staff/repository/{$this->subject->id}";
        $this->get($to)->assertOk()->assertSee('Which classes does it have?');
        $this->post("$to/classes", ['titles' => "Growth\r\n\r\nMemory\tShort and long\nGROWTH"])->assertSessionHas('ok', '2 classes added. Left out, for they are there already: 1.');
        $this->assertSame([[1, 'Growth', null], [2, 'Memory', 'Short and long']], Lecture::orderBy('position')->get()->map(fn ($l) => [$l->position, $l->title, $l->about])->all());
        $this->post("$to/classes", ['titles' => 'growth'])->assertSessionHas('notice', 'These classes are there already.');
        $this->post("$to/classes", [])->assertSessionHas('notice');
        $this->post("$to/classes", ['count' => 2])->assertSessionHas('ok', '2 classes added.');
        $this->get($to)->assertSee('Class 4');
        $this->post("$to/classes", ['count' => 200])->assertSessionHasErrors('titles');
        // A sheet whose first column counts them.
        $this->post("$to/classes", ['file' => UploadedFile::fake()->createWithContent('list.csv', "No,Class title,About\n1,Motivation,Kinds\n2,Learning,\n")])->assertSessionHas('ok', '2 classes added.');
        $this->assertSame(['Motivation', 'Kinds'], array_values(Lecture::where('position', 5)->first()->only('title', 'about')));
        $this->assertSame(6, Lecture::count());
    }

    public function test_files_come_in_and_a_newer_one_keeps_the_old(): void
    {
        $lecture = $this->lecture();
        $other = $this->lecture(2);
        $to = "/staff/repository/{$this->subject->id}?class=$lecture->id";
        $this->staff()->post("/staff/repository/class/$lecture->id/files", ['files' => [$this->pdf(), $this->pptx()], 'title' => 'Not for two'])->assertRedirect($to)->assertSessionHas('ok', '2 files added.');
        $this->assertSame([['slides', 'Slides'], ['handout', 'Handout']], $lecture->items->map(fn ($i) => [$i->kind, $i->title])->all());
        // One by one, as the script sends them.
        $this->postJson("/staff/repository/class/$other->id/files", ['file' => $this->pdf(), 'kind' => 'plan', 'title' => 'My plan', 'count' => 1])->assertOk();
        $this->assertSame(['plan', 'My plan'], array_values($other->items->first()->only('kind', 'title')));
        $this->postJson("/staff/repository/class/$other->id/files", ['file' => UploadedFile::fake()->createWithContent('bad.pdf', 'no'), 'count' => 1])->assertUnprocessable();
        $this->postJson("/staff/repository/class/$other->id/files", ['file' => UploadedFile::fake()->createWithContent('bad.php', '<?php'), 'count' => 1])->assertUnprocessable();
        $this->post("/staff/repository/class/$other->id/files", [])->assertSessionHasErrors('files');

        $this->post("/staff/repository/class/$other->id/files", ['files' => [$this->pdf('Day 2 slides.pdf')]]);
        $this->assertSame('slides', $other->refresh()->state());

        $item = $lecture->items->last();
        $first = $item->version_id;
        $this->post("/staff/repository/file/$item->id", ['title' => 'Better', 'class' => $lecture->id, 'kind' => 'note', 'file' => $this->pdf('New.pdf', 'newer')])->assertRedirect($to);
        $this->assertSame(['Better', 'note', 2], [$item->refresh()->title, $item->kind, $item->versions()->count()]);
        $this->assertNotSame($first, $item->version_id);
        $this->get($to)->assertOk()->assertSee('version 2')->assertSee('Use this again')->assertSee('Whole class in a ZIP');
        $this->post("/staff/repository/version/$first")->assertRedirect($to);
        $this->assertSame($first, (int) $item->refresh()->version_id);
        $this->get($to)->assertSee('version 1');
        // To another class, but not to one of another subject.
        $strange = Lecture::create(['subject_id' => Subject::create(['name' => 'অন্য', 'is_published' => true])->id, 'position' => 1]);
        $this->post("/staff/repository/file/$item->id", ['title' => 'Better', 'class' => $strange->id])->assertSessionHasErrors('class');
        $this->post("/staff/repository/file/$item->id", ['title' => 'Better', 'class' => $other->id])->assertRedirect("/staff/repository/{$this->subject->id}?class=$other->id");
        $this->get('/staff/repository')->assertOk()->assertSee('Added lately')->assertSee('নমুনা স্টাফ');
        $this->assertTrue(Activity::where('subject', 'like', "Teachers' repository: Psychology%")->exists());
    }

    public function test_links_and_the_zip(): void
    {
        $lecture = $this->lecture();
        $this->staff()->post("/staff/repository/class/$lecture->id/files", ['kind' => 'link'])->assertSessionHasErrors('link');
        $this->post("/staff/repository/class/$lecture->id/files", ['kind' => 'link', 'link' => 'javascript:alert(1)'])->assertSessionHasErrors('link');
        $this->post("/staff/repository/class/$lecture->id/files", ['kind' => 'link', 'link' => 'https://youtu.be/abc'])->assertSessionHas('ok');
        $link = Item::first();
        $this->assertSame('youtu.be', $link->title);
        $this->get("/staff/repository/class/$lecture->id/zip")->assertNotFound();
        $this->post("/staff/repository/file/$link->id", ['title' => 'A film', 'link' => 'https://example.com/x', 'class' => $lecture->id, 'file' => $this->pdf()])->assertSessionHasNoErrors();
        $this->assertSame(['link', 'https://example.com/x', null], array_values($link->refresh()->only('kind', 'link', 'version_id')));

        $this->post("/staff/repository/class/$lecture->id/files", ['files' => [$this->pdf('A/B.pdf', '1'), $this->pdf('Same.pdf', '2'), $this->pdf('Same.pdf', '3')]]);
        $zip = new ZipArchive;
        $zip->open($this->get("/staff/repository/class/$lecture->id/zip")->assertOk()->baseResponse->getFile()->getPathname());
        $names = collect(range(0, $zip->numFiles - 1))->map(fn ($i) => $zip->getNameIndex($i))->all();
        $this->assertCount(3, $names);
        $this->assertContains('Same.pdf', $names);
        $this->assertContains('Same 2.pdf', $names);
    }

    public function test_order_texts_and_deleting(): void
    {
        [$a, $b, $c] = [$this->lecture(1), $this->lecture(2), $this->lecture(3)];
        $to = "/staff/repository/{$this->subject->id}";
        $this->staff()->get("$to?arrange=1")->assertOk()->assertSee('position['.$a->id.']', false);
        $this->put("$to/order", ['position' => [$a->id => 3, $b->id => 1, $c->id => 2]])->assertRedirect($to);
        $this->assertSame([$b->id, $c->id, $a->id], Lecture::orderBy('position')->pluck('id')->all());
        $this->put("$to/order", ['position' => [$a->id => 1]])->assertSessionHas('notice');
        $this->put("/staff/repository/class/$b->id", ['title' => 'New title', 'about' => 'Covered', 'tip' => 'Begin slowly'])->assertRedirect("$to?class=$b->id");
        $this->get("$to?class=$b->id")->assertSee('New title')->assertSee('Covered')->assertSee('Begin slowly');

        $this->post("/staff/repository/class/$b->id/files", ['files' => [$this->pdf(), $this->pptx()]]);
        $item = $b->items()->first();
        $this->post("/staff/repository/file/$item->id", ['title' => 'x', 'class' => $b->id, 'file' => $this->pdf()]);
        $this->assertSame([3, 3], [File::count(), count(Storage::disk('local')->allFiles())]);
        $this->delete("/staff/repository/file/$item->id")->assertSessionHas('ok');
        // In the trash its files stay, and it comes back as it was.
        $this->assertSame([3, 1, 3], [File::count(), Version::count(), count(Storage::disk('local')->allFiles())]);
        $this->get('/staff/lms/trash')->assertOk()->assertSee("File of the teachers' repository", true);
        $this->post('/staff/lms/trash', ['ids' => [Binned::sole()->id]])->assertSessionHas('ok');
        $this->assertSame([Version::max('id'), 2], [$item->refresh()->version_id, $item->versions()->count()]);
        // An earlier version goes alone, the one in use does not.
        $old = $item->versions()->where('id', '!=', $item->version_id)->sole();
        $this->delete("/staff/repository/version/$item->version_id")->assertSessionHas('notice');
        $this->delete("/staff/repository/version/$old->id")->assertSessionHas('ok');
        $this->assertSame(1, $item->versions()->count());
        $this->emptyBin();
        $this->assertSame([2, 2], [File::count(), count(Storage::disk('local')->allFiles())]);
        $this->delete("/staff/repository/file/$item->id")->assertSessionHas('ok');
        $this->emptyBin();
        $this->assertSame([1, 1, 1], [File::count(), Version::count(), count(Storage::disk('local')->allFiles())]);
        // The subject stays while it has classes here.
        $this->delete("/staff/lms/subjects/{$this->subject->id}")->assertSessionHas('notice');
        $this->delete("/staff/repository/class/$b->id")->assertRedirect($to);
        $this->assertSame([2, 0, 1], [Lecture::count(), Item::count(), count(Storage::disk('local')->allFiles())]);
        $this->post('/staff/lms/trash', ['ids' => [Binned::sole()->id]])->assertSessionHas('ok');
        $this->assertSame([[1, 2, 3], 1], [Lecture::orderBy('position')->pluck('position')->all(), $b->items()->count()]);
        $this->delete("/staff/repository/class/$b->id")->assertRedirect($to);
        $this->emptyBin();
        $this->assertSame([0, 0, 0], [File::count(), Item::count(), count(Storage::disk('local')->allFiles())]);
        $this->assertSame([[$c->id, 1], [$a->id, 2]], Lecture::orderBy('position')->get()->map(fn ($l) => [$l->id, $l->position])->all());
        $a->delete();
        $c->delete();
        $this->delete("/staff/lms/subjects/{$this->subject->id}")->assertSessionHas('ok');
    }
}
