<?php

namespace Tests\Feature;

use App\Http\Middleware\PageLanguage;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Support\Panel;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Route;

/** Staff only opens in English: no Bangla but what staff have written themselves. */
class StaffLanguageTest extends LearnTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->withUnencryptedCookie(PageLanguage::STAFF, '');
        // Else the pages of the classes on Google Meet are not there.
        config(['services.google' => ['id' => 'client', 'secret' => 'hush']]);
    }

    public function test_every_page_is_in_english(): void
    {
        $pages = collect(Route::getRoutes())->filter(fn ($r) => str_starts_with($r->uri(), 'staff') && in_array('GET', $r->methods()) && ! str_contains(preg_replace('/\{\w+\?\}/', '', $r->uri()), '{'))
            ->map(fn ($r) => rtrim(preg_replace('/\{\w+\?\}/', '', $r->uri()), '/'))->reject(fn ($uri) => str_contains($uri, '/preview') || $uri === 'staff/lms/quiz')
            ->concat(collect(Panel::kinds())->flatMap(fn ($kind) => [route('staff.records.index', $kind, false), route('staff.records.create', $kind, false)]))
            ->concat(array_map(fn ($section) => route('staff.section', $section, false), array_keys(config('site.home'))))
            ->concat(array_map(fn ($kind) => route('staff.people.import', $kind, false), array_diff(array_keys(config('site.people')), ['review'])));
        Activity::create(['staff_id' => self::ID, 'staff_name' => 'Staff', 'action' => 'ঢুকেছেন', 'subject' => 'Staff only']);

        $batch = Batch::create(['course' => 'B.Ed', 'name' => '2026']);
        $trainee = $this->trainee(['batch_id' => $batch->id, 'overdue' => 500, 'overdue_since' => today()->subDays(9), 'seen_at' => now()->subDays(20)]);
        $teacher = $this->teacher();
        $subject = Subject::create(['name' => 'Psychology', 'name_en' => 'Psychology']);
        $class = ClassTime::create(['subject_id' => $subject->id, 'weekday' => 0, 'starts_at' => '09:30', 'ends_at' => '10:20']);
        $task = Task::create(['subject_id' => $subject->id, 'title' => 'Work', 'due_on' => today(), 'rubric' => Task::RUBRIC, 'is_published' => true]);
        $task->papers()->create(['student_id' => $trainee->id, 'state' => 'sent', 'sent_at' => now(), 'first_at' => now()]);
        $pages = $pages->concat(["/staff/lms/subjects/$subject->id", "/staff/lms/subjects/$subject->id/about", "/staff/lms/subjects/$subject->id/copy", "/staff/lms/subjects/$subject->id/shown", "/staff/lms/subjects/$subject->id/progress", "/staff/lms/tasks/form?from=$task->id", "/staff/lms/routine/class/$class->id", "/staff/lms/teachers/$teacher->id", "/staff/lms/teachers/$teacher->id/away", "/staff/lms/teachers/$teacher->id/hand-over", "/staff/lms/tasks/form/$task->id", "/staff/lms/bank/$subject->id", "/staff/lms/quiz?subject=$subject->id", "/staff/lms/grades?subject=$subject->id&batch=$batch->id"]);

        // MY ITTC, for the page of those it no longer has.
        Http::fake(['*/rpc/lms_trainees' => Http::response(['students' => [], 'batches' => []])]);
        $this->assertGreaterThan(50, $pages->count());
        foreach ($pages as $page) {
            $html = $this->staff()->get($page)->baseResponse;
            if ($html->isRedirection()) {
                continue;
            }
            $this->assertSame(200, $html->getStatusCode(), $page);
            $this->assertSame([], $this->bangla($html->getContent()), $page);
        }
    }

    public function test_a_staff_member_can_change_to_bangla(): void
    {
        $this->get('/staff/login')->assertSee('Password')->assertSee('<html lang="en">', false);
        $this->from('/staff/login')->post('/staff/language', ['to' => 'bn'])->assertRedirect('/staff/login')->assertPlainCookie(PageLanguage::STAFF, 'bn');
        $this->withUnencryptedCookie(PageLanguage::STAFF, 'bn')->get('/staff/login')->assertSee('পাসওয়ার্ড')->assertSee('<html lang="bn">', false);
        $this->get('/')->assertSee('<html lang="en"', false);
        $this->post('/staff/language', ['to' => 'en'])->assertPlainCookie(PageLanguage::STAFF, 'en');
    }

    /** What is in Bangla on a page, without the texts of the site itself. */
    private function bangla(string $html): array
    {
        $html = preg_replace(['~<textarea.*?</textarea>~su', '~<span class="face[^>]*>[^<]*</span>~u', '~\svalue="[^"]*"~u', '~<(\w+)[^>]*\slang="bn"[^>]*>.*?</\1>~su', '~নমুনা (স্টাফ|শিক্ষক)~u', '~<small>[^<]*</small></b>\s*<a class="edit"~u'], '', $html);
        preg_match_all('/[^<>"\n]*[\x{0964}\x{0985}-\x{09EF}][^<>"\n]*/u', $html, $found);

        return array_values(array_unique(array_map(trim(...), $found[0])));
    }
}
