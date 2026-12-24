<?php

namespace Tests\Feature;

use App\Models\Activity;
use App\Models\Learn\Notice;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use App\Models\Repo\Item;
use App\Models\Repo\Lecture;
use App\Models\Repo\Version;
use Illuminate\Http\UploadedFile;

/** The teachers' repository, as teachers see it. */
class TeachersRepositoryTest extends LearnTestCase
{
    private Teacher $me;

    private Lecture $mine;

    private Lecture $other;

    protected function setUp(): void
    {
        parent::setUp();
        $this->me = $this->teacher();
        $own = Subject::create(['name' => 'মনোবিজ্ঞান', 'name_en' => 'Psychology', 'is_published' => true]);
        $own->teachers()->attach($this->me);
        $strange = Subject::create(['name' => 'গণিত', 'name_en' => 'Mathematics', 'is_published' => false]);
        $this->mine = Lecture::create(['subject_id' => $own->id, 'position' => 1, 'title' => 'Memory and forgetting', 'tip' => 'Begin slowly']);
        $this->other = Lecture::create(['subject_id' => $strange->id, 'position' => 1, 'title' => 'Fractions']);
    }

    private function pdf(string $name = 'Handout.pdf'): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, "%PDF-1.4\n");
    }

    private function office(Lecture $lecture, string $name = 'Handout.pdf'): Item
    {
        $this->staff()->post("/staff/repository/class/$lecture->id/files", ['files' => [$this->pdf($name)]])->assertSessionHasNoErrors();

        return $lecture->items()->latest('id')->first();
    }

    public function test_only_teachers_come_in(): void
    {
        $file = $this->office($this->other)->version_id;
        $this->flushSession();
        $pages = ['/teachers', "/teachers/{$this->mine->subject_id}", "/teachers/file/$file", "/teachers/class/{$this->other->id}/zip"];
        foreach ($pages as $page) {
            $this->get($page)->assertRedirect('/teachers/login');
        }
        $this->as($this->trainee());
        foreach ($pages as $page) {
            $this->get($page)->assertRedirect('/teachers/login');
        }
        $this->get('/teachers/login')->assertOk()->assertHeader('X-Robots-Tag', 'noindex, nofollow');
        $this->get('/learn')->assertOk(); // the trainee is still signed in there
        $this->me->update(['is_active' => false]);
        $this->as($this->me)->get('/teachers')->assertRedirect('/teachers/login');
        $this->get('/teachers/login')->assertOk();
    }

    public function test_the_sign_in_is_the_lms_s_and_works_when_that_is_closed(): void
    {
        $this->setting('state', 'off');
        $this->get("/teachers/{$this->mine->subject_id}")->assertRedirect('/teachers/login');
        $this->post('/teachers/login', ['who' => 'ITTC-0001', 'password' => 'any'])->assertSessionHasErrors('who');
        $this->post('/teachers/login', ['who' => '01700000000', 'password' => 'bad'])->assertSessionHasErrors('who');
        $this->post('/teachers/login', ['who' => '০১৭০০০০০০০০', 'password' => 'good-password'])->assertRedirect("/teachers/{$this->mine->subject_id}");
        $this->get('/teachers')->assertOk()->assertDontSee('/learn/notices');
        $this->get('/teachers/login')->assertRedirect('/teachers');
        $this->get('/learn')->assertRedirect('/teachers');
        $this->setting('state', 'on');
        $this->get('/learn')->assertOk()->assertSee('/teachers');
        $this->post('/teachers/logout')->assertRedirect('/teachers/login');
        $this->get('/teachers')->assertRedirect('/teachers/login');
        // The office's password is changed at the first sign-in.
        $this->me->update(['must_change' => true]);
        $this->post('/teachers/login', ['who' => '01700000000', 'password' => 'good-password'])->assertRedirect('/teachers/login/password');
        $this->get('/teachers/login/password')->assertOk()->assertSee('/teachers/login/password');
        $this->post('/teachers/login/password', ['current' => 'good-password', 'new' => 'my-own-password', 'new_confirmation' => 'my-own-password'])->assertRedirect('/teachers');
        $this->get('/teachers')->assertOk();
    }

    public function test_everything_is_seen_and_found(): void
    {
        $item = $this->office($this->other, 'Pizza slides.pdf');
        $this->as($this->me)->get('/teachers')->assertOk()->assertSeeInOrder(['Psychology', 'you teach it', 'Mathematics', 'Added lately', 'Pizza slides']);
        $this->get('/bn/teachers')->assertOk()->assertSeeInOrder(['মনোবিজ্ঞান', 'গণিত'])->assertSee('/bn/teachers/'.$this->mine->subject_id);
        $this->get("/teachers/{$this->mine->subject_id}")->assertOk()->assertSee('Begin slowly')->assertSee('Add files')->assertDontSee('Delete the class')->assertDontSee('Add classes');
        $this->get("/teachers/{$this->other->subject_id}")->assertOk()->assertSee('Pizza slides')->assertDontSee('Add files')->assertDontSee('method="post" action="'.url('/teachers/file'), false);
        $this->get("/teachers/file/$item->version_id")->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertStringStartsWith('attachment', $this->get("/teachers/file/$item->version_id?download=1")->headers->get('Content-Disposition'));
        $this->get("/teachers/class/{$this->other->id}/zip")->assertOk();
        $found = fn (string $q) => $this->get('/teachers?q='.urlencode($q))->assertOk();
        $found('FORGET memory')->assertSee('1 class found')->assertSee('Memory and forgetting')->assertDontSee('Fractions');
        $found('pizza গণিত')->assertSee('Fractions')->assertSee('Pizza slides')->assertDontSee('Memory');
        $found('class ১')->assertSee('2 classes found');
        $found('স্লাইড')->assertSee('Nothing found');
        $this->get('/bn/teachers?q='.urlencode('স্লাইড'))->assertSee('Fractions');
        $found('<b>x</b>')->assertDontSee('<b>x</b>', false);
        $this->get('/teachers?q[]=a&course[]=b')->assertOk();
    }

    public function test_only_their_own_subjects_are_changed(): void
    {
        $theirs = $this->office($this->other);
        $offices = $this->office($this->mine);
        $first = $offices->version_id;
        $this->as($this->me);
        $this->postJson("/teachers/class/{$this->other->id}/files", ['file' => $this->pdf()])->assertForbidden();
        $this->put("/teachers/class/{$this->other->id}", ['title' => 'x'])->assertForbidden();
        $this->post("/teachers/file/$theirs->id", ['title' => 'x', 'class' => $this->other->id])->assertForbidden();
        $this->post("/teachers/version/$theirs->version_id")->assertForbidden();
        $this->delete("/teachers/file/$theirs->id")->assertForbidden();

        $to = "/teachers/{$this->mine->subject_id}?class={$this->mine->id}";
        $this->postJson("/teachers/class/{$this->mine->id}/files", ['file' => $this->pdf('My slides.pdf'), 'count' => 1])->assertOk();
        $this->post("/teachers/class/{$this->mine->id}/files", ['kind' => 'link', 'link' => 'https://youtu.be/abc'])->assertRedirect($to);
        $this->put("/teachers/class/{$this->mine->id}", ['title' => 'Memory', 'tip' => 'Ask first'])->assertRedirect($to);
        $this->post("/teachers/file/$offices->id", ['title' => 'Better', 'class' => $this->mine->id, 'kind' => 'note', 'file' => $this->pdf()])->assertRedirect($to);
        $this->assertSame(['Sample Teacher', $this->me->id], array_values(Version::latest('id')->first()->only('who', 'teacher_id')));
        $this->post("/teachers/version/$first")->assertRedirect($to);
        $this->assertSame($first, $offices->refresh()->version_id);
        // What the office gave stays; their own they may delete, until someone else puts a newer file in it.
        $this->delete("/teachers/file/$offices->id")->assertForbidden();
        [$slides, $link] = [Item::where('title', 'My slides')->first(), Item::where('kind', 'link')->first()];
        $this->assertSame('slides', $slides->kind);
        $this->get($to)->assertOk()->assertSee('Better')->assertSee('My slides: delete it?')->assertDontSee('Better: delete it');
        $this->delete("/teachers/file/$link->id")->assertRedirect($to);
        $this->staff()->post("/staff/repository/file/$slides->id", ['title' => 'My slides', 'class' => $this->mine->id, 'file' => $this->pdf()]);
        $this->as($this->me)->delete("/teachers/file/$slides->id")->assertForbidden();
        $this->assertTrue(Activity::where(['staff_id' => "teacher-{$this->me->id}", 'staff_name' => 'Sample Teacher', 'action' => 'deleted'])->exists());
    }

    public function test_the_office_reminds(): void
    {
        $this->staff()->get('/staff/repository')->assertOk()->assertSee("/staff/repository/{$this->mine->subject_id}/remind")->assertDontSee("/staff/repository/{$this->other->subject_id}/remind");
        $this->post("/staff/repository/{$this->mine->subject_id}/remind")->assertSessionHas('ok');
        $this->post("/staff/repository/{$this->mine->subject_id}/remind")->assertSessionHas('ok');
        $this->assertSame(1, Notice::where('kind', 'slides')->count());
        $this->get('/staff/repository')->assertDontSee("/staff/repository/{$this->mine->subject_id}/remind");
        $says = 'The office asks for the slides of Psychology';
        $this->as($this->me)->get('/learn/news')->assertOk()->assertJsonPath('news.0.text', $says)->assertJsonPath('news.0.url', url('/learn/notices'));
        $this->get('/teachers')->assertSee($says);
        $this->get("/teachers/{$this->mine->subject_id}")->assertOk();
        $this->get('/teachers')->assertDontSee($says);
        $this->get('/learn/notices')->assertOk()->assertSee($says)->assertSee("/teachers/{$this->mine->subject_id}");
        $this->getJson('/learn/notices')->assertOk();
    }

    public function test_the_app_gets_the_pages_as_data(): void
    {
        $item = $this->office($this->mine, 'My slides.pdf');
        $this->flushSession();
        $this->getJson('/teachers')->assertUnauthorized();
        $id = $this->mine->subject_id;
        Notice::nudge('teacher', [$this->me->id], 'slides', ['name' => ['ম', 'Psychology'], 'go' => ['repo', $id]], 'x');
        $this->as($this->me)->getJson('/learn/news?after=0')->assertJsonPath('news.0.url', route('learn.notices'))->assertJsonPath('news.0.page', "teachers/$id");
        $this->getJson('/teachers')->assertOk()->assertJsonPath('page', 'repo.index')->assertJsonPath('unread', 1)->assertJsonPath('asked.0.to', "teachers/$id")->assertJsonPath('found', null)
            ->assertJsonPath('subjects.0.name', 'Psychology')->assertJsonPath('subjects.0.mine', true)->assertJsonPath('subjects.0.states', ['slides'])->assertJsonPath('subjects.1.mine', false)
            ->assertJsonPath('late.0.to', "teachers/$id?class={$this->mine->id}")->assertJsonPath('late.0.badge', 'PDF');
        $this->getJson('/bn/teachers?q=forget')->assertJsonPath('found.0.sub', 'মনোবিজ্ঞান')->assertJsonPath('found.0.badge', '১')->assertJsonPath('more', null);

        // Brought ahead by the app, nobody has seen it yet.
        $this->getJson("/teachers/$id?ahead=1")->assertOk()->assertJsonPath('unread', 1);
        $this->getJson("/teachers/$id?class={$this->mine->id}")->assertOk()->assertJsonPath('unread', 0)->assertJsonPath('page', 'repo.subject')->assertJsonPath('mine', true)
            ->assertJsonPath('classes.0.tip', 'Begin slowly')->assertJsonPath('classes.0.items.0.badge', 'PDF')->assertJsonPath('classes.0.items.0.versions', [])
            ->assertJsonPath('classes.0.items.0.file.id', $item->version_id)->assertJsonPath('classes.0.items.0.file.kind', 'pdf')->assertJsonPath('classes.0.items.0.file.url', route('teachers.file', $item->version_id));
        $item->renew(tap($item->version->file->replicate()->fill(['path' => 'learn/x.pdf']))->save(), 'Sample Teacher', $this->me->id);
        $this->getJson("/teachers/$id")->assertJsonPath('classes.0.items.0.versions.0.title', 'Version 2')->assertJsonPath('classes.0.items.0.versions.0.used', true)->assertJsonPath('classes.0.items.0.versions.1.file.id', $item->versions()->first()->id);
    }

    public function test_the_app_fills_in_the_forms(): void
    {
        $theirs = $this->office($this->other);
        $offices = $this->office($this->mine);
        $class = $this->mine->id;
        $to = "teachers/{$this->mine->subject_id}?class=$class";
        $this->as($this->me);
        foreach (["class/{$this->other->id}", "files/{$this->other->id}", "item/$theirs->id"] as $form) {
            $this->getJson("/teachers/edit/$form")->assertForbidden();
            $this->get("/teachers/edit/$form")->assertForbidden();
        }
        $this->get("/teachers/edit/class/$class")->assertRedirect("/$to");
        $this->get("/teachers/edit/other/$class")->assertNotFound();

        $form = $this->getJson("/teachers/edit/class/$class")->assertOk()->assertJsonPath('fields.0.value', 'Memory and forgetting')->json();
        $this->postJson('/'.$form['send'], ['title' => 'Memory', 'about' => '', 'tip' => 'Ask first'])->assertOk()->assertJson(['ok' => 'Saved.', 'to' => $to]);
        $this->assertSame('Memory', $this->mine->refresh()->title);

        $form = $this->getJson("/teachers/edit/files/$class")->assertOk()->assertJsonPath('each', true)->assertJsonPath('fields.1.on.1', '')->json();
        foreach (['One slides.pdf', 'Two.pdf'] as $i => $name) {
            $this->post('/'.$form['send'], ['kind' => '', 'title' => 'x', 'count' => 2, 'files' => [$i => $this->pdf($name)]], ['Accept' => 'application/json'])->assertOk()->assertJson(['ok' => '2 files added.', 'to' => $to]);
        }
        $this->assertSame(['One slides', 'Two'], Item::where('teacher_id', $this->me->id)->orderBy('id')->pluck('title')->all());
        $this->postJson('/'.$form['send'], ['kind' => 'link', 'link' => 'https://', 'title' => ''])->assertUnprocessable();
        $this->postJson('/'.$form['send'], ['kind' => 'link', 'link' => 'https://youtu.be/abc', 'title' => ''])->assertOk()->assertJsonPath('ok', 'The link is added.');

        // Theirs may be deleted, the office's not.
        $this->getJson("/teachers/edit/item/$offices->id")->assertOk()->assertJsonPath('drop', null)->assertJsonPath('fields.0.name', 'file')->assertJsonPath('fields.3.options.0', [(string) $class, '1. Memory']);
        $own = Item::where('title', 'Two')->first();
        $form = $this->getJson("/teachers/edit/item/$own->id")->assertJsonPath('drop.to', "teachers/file/$own->id")->json();
        $this->postJson('/'.$form['send'], ['title' => 'Second', 'kind' => 'note', 'class' => (string) $class])->assertOk()->assertJsonPath('to', $to);
        $this->deleteJson('/'.$form['drop']['to'])->assertOk()->assertJson(['ok' => 'The file is deleted. The office can bring it back for 30 days.', 'to' => $to]);
        $this->getJson('/teachers/edit/item/'.Item::where('kind', 'link')->first()->id)->assertJsonPath('fields.0.value', 'https://youtu.be/abc')->assertJsonPath('fields.2.name', 'class');
    }
}
