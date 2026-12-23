<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\Quiz;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Teacher;
use App\Support\Local;
use App\Support\Panel;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\View\View;

/** The search over the LMS: its pages, what can be begun, and all that is in it. */
class SearchController extends Controller
{
    public function __invoke(Request $request): View
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $found = $this->pages();
        if ($words !== '') {
            $has = fn ($f) => mb_stripos(Panel::spellings($f[1])[0], Panel::spellings($words)[0]) !== false;
            $found = $found->filter($has)->concat($this->records($words))->take(30)
                ->push(['search', __('Search the whole panel for ":words"', ['words' => $words]), 'Staff only', route('staff.search', ['q' => $words])]);
        }

        return view($request->ajax() ? 'staff.found' : 'staff.search', ['found' => $found, 'words' => $words]);
    }

    /** [icon, title, what it is, address] */
    private function pages(): Collection
    {
        return collect(Panel::lms())->map(fn ($p) => [$p['icon'], $p['name'], __('Page'), $p['url']])
            ->concat(array_map(fn ($n) => ['plus', __('New: :one', ['one' => $n[1]]), __('Add'), $n[2]], Panel::lmsNew()));
    }

    private function records(string $words): Collection
    {
        $of = fn ($query, array $columns, string $like = '') => Panel::like($query, $columns, $like ?: $words)->latest('id')->limit(6)->get();
        $names = ['name', 'name_en'];
        $titles = ['title', 'title_en'];

        return $of(Student::where('is_active', true)->with('batch'), ['name', 'code'], Local::latin($words))
            ->map(fn ($s) => ['people', $s->name, collect([__('Roll :code', ['code' => Local::digits($s->code)]), $s->batch?->label()])->filter()->join(', '), route('staff.lms.student', $s)])->toBase()
            ->concat($of(Teacher::query(), [...$names, 'phone'], Local::latin($words))->map(fn ($t) => ['school', $t->t('name'), __('Teacher'), route('staff.lms.teacher', $t)]))
            ->concat($of(Subject::query(), $names)->map(fn ($s) => ['book', $s->t('name'), __('Subject'), route('staff.lms.subject', $s)]))
            ->concat($of(Lesson::with('chapter.subject'), $titles)->map(fn ($l) => [$l->icon(), $l->t('title'), __('Lesson, :subject', ['subject' => $l->chapter->subject->t('name')]), route('staff.lms.lesson', [$l->chapter->subject_id, $l])]))
            ->concat($of(Material::query(), $titles)->map(fn ($m) => ['folder', $m->t('title'), __('Material'), route('staff.lms.material.show', $m)]))
            ->concat($of(Task::query(), $titles)->map(fn ($t) => ['pen', $t->t('title'), __('Assignment'), route('staff.lms.task.show', $t)]))
            ->concat($of(Quiz::query(), $titles)->map(fn ($q) => ['quiz', $q->t('title'), __('Quiz'), route('staff.lms.quiz.show', $q)]));
    }
}
