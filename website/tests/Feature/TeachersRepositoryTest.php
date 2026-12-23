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
}
