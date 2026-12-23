<?php

namespace App\Http\Controllers\Teachers;

use App\Http\Controllers\Staff\RepositoryController as StaffRepositoryController;
use App\Models\Learn\Notice;
use App\Models\Learn\Subject;
use App\Models\Repo\Item;
use App\Models\Repo\Lecture;
use App\Models\Repo\Version;
use App\Support\Learn;
use App\Support\Local;
use App\Support\RepoJson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** The repository for teachers: they see and download everything, and change the files of the subjects they teach. */
class RepositoryController extends StaffRepositoryController
{
    private const FOUND = 60;

    public function index(): View
    {
        $me = Learn::me();
        [$q, $course] = array_map(fn ($key) => is_string(request($key)) ? trim(mb_substr(request($key), 0, 100)) : '', ['q', 'course']);
        $subjects = Subject::with('batches')->orderBy('position')->orderBy('id')->get();
        $lectures = Lecture::with('items')->orderBy('position')->orderBy('id')->get()->groupBy('subject_id');
        $courses = $subjects->flatMap(fn ($s) => $s->batches->pluck('course'))->filter()->unique()->sort()->values();
        $course = $courses->contains($course) ? $course : null;
        $mine = $me->subjects()->pluck('learn_subjects.id')->all();
        $shown = $subjects->filter(fn ($s) => ! $course || $s->batches->contains('course', $course));

        return view('teachers.index', [
            'q' => $q, 'courses' => $courses, 'course' => $course, 'mine' => $mine, 'lectures' => $lectures,
            'subjects' => $shown->sortBy(fn ($s) => in_array($s->id, $mine) ? 0 : 1)->values(),
            'found' => $q === '' ? null : self::find($q, $shown, $lectures), 'most' => self::FOUND,
            'asked' => Notice::of($me)->where('kind', 'slides')->whereNull('read_at')->latest('id')->get()->unique(fn ($n) => $n->data['go'][1]),
            'late' => $q === '' ? Version::with('item.lecture.subject', 'file')->latest('id')->limit(6)->get() : collect(),
        ]);
    }

    /**
     * The classes that have every word, in the names of the subject, the class or its files.
     *
     * @return Collection<int, object> each with "subject", "lecture" and the "items" that have one of the words
     */
    private static function find(string $q, Collection $subjects, Collection $lectures): Collection
    {
        $plain = fn (?string ...$texts) => mb_strtolower(Local::latin(implode(' ', $texts)));
        $words = preg_split('/\s+/u', $plain($q), -1, PREG_SPLIT_NO_EMPTY);
        $has = fn (string $text, string $word) => str_contains($text, $word);

        return $subjects->flatMap(fn ($s) => ($lectures[$s->id] ?? collect())->map(function ($l) use ($s, $plain, $words, $has) {
            $names = $l->items->keyBy('id')->map(fn ($i) => $plain($i->title, Item::KINDS[$i->kind], __(Item::KINDS[$i->kind])));
            $all = $plain($s->name, $s->name_en, $l->title, $l->about, "Class $l->position", $l->number(), $names->join(' '));

            return collect($words)->every(fn ($w) => $has($all, $w))
                ? (object) ['subject' => $s, 'lecture' => $l, 'items' => $l->items->filter(fn ($i) => collect($words)->contains(fn ($w) => $has($names[$i->id], $w)))] : null;
        }))->filter()->values();
    }

    public function subject(Request $request, Subject $subject): View
    {
        // The app also brings the page ahead, to keep it for later: nobody has seen it then.
        $request->boolean('ahead') || Notice::of(Learn::me())->where('kind', 'slides')->whereNull('read_at')->get()->filter(fn ($n) => (int) $n->data['go'][1] === $subject->id)->each->update(['read_at' => now()]);
        view()->share('unread', Notice::of(Learn::me())->whereNull('read_at')->count());
        $lectures = Lecture::where('subject_id', $subject->id)->with('items.versions.file', 'items.version.file')->orderBy('position')->orderBy('id')->get();
        $chosen = $lectures->firstWhere('id', $request->integer('class'));

        return view('teachers.subject', [
            'subject' => $subject->load('batches', 'teachers'), 'lectures' => $lectures, 'lecture' => $chosen ?? $lectures->first(), 'chosen' => (bool) $chosen,
            'mine' => $this->teaches($subject->id), 'accept' => '.'.implode(',.', Item::types()),
        ]);
    }

    /** The forms of a class or a file on their own, for the app. On the website they are a part of the class's page. */
    public function edit(Request $request, string $what, int $id): JsonResponse|RedirectResponse
    {
        $item = $what === 'item' ? Item::with('versions', 'version.file')->findOrFail($id) : null;
        $lecture = $item ? $item->lecture : Lecture::findOrFail($id);
        $this->allow($lecture->subject_id);

        return $request->expectsJson() ? RepoJson::edit($what, $lecture, $item) : $this->to($lecture);
    }

    /** Any version of a file, to look at or to keep. */
    public function file(Request $request, Version $version): BinaryFileResponse
    {
        return $version->file->send($request->boolean('download') || ! $version->opens());
    }

    private function teaches(int $subject): bool
    {
        return Learn::me()->subjects()->whereKey($subject)->exists();
    }

    protected function allow(int $subject, ?Item $delete = null): void
    {
        abort_unless($this->teaches($subject) && (! $delete || $delete->isOf(Learn::me())), 403);
    }

    protected function by(): array
    {
        return [Learn::me()->called(), Learn::me()->id];
    }

    protected function to(Lecture $lecture): RedirectResponse
    {
        return redirect()->route('teachers.subject', [$lecture->subject_id, 'class' => $lecture->id]);
    }
}
