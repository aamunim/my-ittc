<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\MaterialReader;
use App\Models\Learn\Progress;
use App\Models\Learn\Question;
use App\Models\Learn\Recording;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Support\Learn;
use App\Support\Local;
use App\Support\Panel;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Subjects with their lessons and materials: a trainee learns them, a teacher sees their own. */
class SubjectController extends Controller
{
    use SavesContent;

    public function index(): View
    {
        $me = Learn::me();
        $subjects = Subject::of($me)->with('teachers')->withCount(['lessons' => fn ($q) => $me->isTeacher() ? $q : $q->open()])->get();

        return view('learn.subjects', ['subjects' => $subjects, 'done' => $me->isTeacher() ? null : Subject::progress($me, $subjects)]);
    }

    public function show(Request $request, int $id): View
    {
        $me = Learn::me();
        $subject = Subject::of($me)->with('teachers')->findOrFail($id);
        if ($this->shut('lesson')) {
            return $this->locked($subject->t('name'));
        }
        $tab = in_array($request->query('show'), ['recordings', 'materials', 'work', 'questions']) ? $request->query('show') : 'lessons';

        return view('learn.subject', [
            'subject' => $subject, 'tab' => $tab, 'done' => $me->isTeacher() ? null : Subject::progress($me, collect([$subject]))[$id], 'adds' => $me->isTeacher() && Learn::teachersAdd(),
            'chapters' => $tab === 'lessons' ? $subject->chapters()->with(['lessons' => fn ($q) => $me->isTeacher() ? $q : $q->where('is_published', true)])->get()->filter(fn ($c) => $c->lessons->isNotEmpty()) : collect(),
            'finished' => $me->isTeacher() ? [] : Progress::where('student_id', $me->id)->whereNotNull('done_at')->pluck('lesson_id')->all(),
            'recordings' => $tab === 'recordings' ? Recording::of($me)->where('subject_id', $id)->limit(100)->get() : collect(),
            'missing' => $tab === 'recordings' && $me->isTeacher() ? Recording::missing(ClassTime::where('subject_id', $id)) : collect(),
            'questions' => $tab === 'questions' ? Question::of($me)->where('subject_id', $id)->orderByDesc('is_pinned')->latest('id')->limit(30)->get() : collect(),
            'tasks' => $tab !== 'work' ? collect() : ($me->isTeacher() ? Task::of($me)->withCount(Task::counts()) : Task::withMine($me))->where('subject_id', $id)->latest('due_on')->get(),
            'materials' => $tab === 'materials' ? Material::of($me)->where('subject_id', $id)->latest('id')->get() : collect(),
        ]);
    }

    public function lesson(int $id): View
    {
        $me = Learn::me();
        $lesson = $this->find($id);
        if ($this->shut('lesson')) {
            return $this->locked($lesson->t('title'));
        }
        $mine = null;
        if (! $me->isTeacher()) {
            $mine = Progress::updateOrCreate(['student_id' => $me->id, 'lesson_id' => $id], ['opened_at' => now()]);
        }
        $all = $lesson->chapter->subject->lessons()->when(! $me->isTeacher(), fn ($q) => $q->open())->get(['learn_lessons.id', 'learn_lessons.title', 'learn_lessons.title_en']);

        return view('learn.lesson', [
            'lesson' => $lesson, 'subject' => $lesson->chapter->subject, 'mine' => $mine,
            'questions' => Question::of($me)->where('lesson_id', $id)->latest('id')->limit(10)->get(),
            'chapter' => $chapter = $lesson->chapter->lessons()->when(! $me->isTeacher(), fn ($q) => $q->open())->get(),
            'finished' => $me->isTeacher() ? [] : Progress::where('student_id', $me->id)->whereIn('lesson_id', $chapter->modelKeys())->whereNotNull('done_at')->pluck('lesson_id')->all(),
            'next' => $all[$all->search(fn ($l) => $l->id === $id) + 1] ?? null,
            'materials' => Material::of($me)->where('lesson_id', $id)->orderBy('id')->get(),
            'adds' => $me->isTeacher() && Learn::teachersAdd(),
        ]);
    }

    /** Finished, or not after all. */
    public function done(Request $request, int $id): RedirectResponse
    {
        abort_if($this->shut('lesson'), 403);
        $lesson = $this->find($id);
        Progress::updateOrCreate(['student_id' => Learn::me()->id, 'lesson_id' => $lesson->id], ['done_at' => $request->boolean('done') ? now() : null]);

        return back();
    }

    /** The trainee's own note on a lesson, saved while they write. */
    public function note(Request $request, int $id): JsonResponse
    {
        $lesson = $this->find($id);
        $note = $request->validate(['note' => 'nullable|string|max:20000'])['note'] ?? null;
        Progress::updateOrCreate(['student_id' => Learn::me()->id, 'lesson_id' => $lesson->id], ['note' => $note]);

        return response()->json(['ok' => true]);
    }

    public function materials(Request $request): View
    {
        if ($this->shut('lesson')) {
            return $this->locked(__('Course materials'));
        }
        $me = Learn::me();
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $kind = $request->query('kind');
        $starred = $me->isTeacher() ? collect() : MaterialReader::where('student_id', $me->id)->where('is_starred', true)->pluck('material_id');
        $found = Material::of($me)
            ->when(isset(Material::KINDS[$kind]), fn ($q) => $q->where('kind', $kind))
            ->when($kind === 'saved', fn ($q) => $q->whereIn('id', $starred))
            ->when($words !== '', fn ($q) => $q->where(fn ($q) => Panel::like($q, ['title', 'title_en'], $words)->orWhereHas('subject', fn ($q) => Panel::like($q, ['name', 'name_en'], $words))))
            ->latest('id')->paginate(40)->withQueryString();

        return view('learn.materials', compact('found', 'kind', 'words', 'starred'));
    }

    public function material(int $id): View
    {
        $me = Learn::me();
        $material = Material::of($me)->findOrFail($id);
        if ($this->shut('lesson')) {
            return $this->locked($material->t('title'));
        }
        $mine = null;
        if (! $me->isTeacher()) {
            $mine = MaterialReader::updateOrCreate(['material_id' => $id, 'student_id' => $me->id], ['is_opened' => true]);
        }

        return view('learn.material', ['material' => $material, 'mine' => $mine, 'adds' => $me->isTeacher() && Learn::teachersAdd()]);
    }

    public function star(Request $request, int $id): RedirectResponse
    {
        $material = Material::of(Learn::me())->findOrFail($id);
        MaterialReader::updateOrCreate(['material_id' => $material->id, 'student_id' => Learn::me()->id], ['is_starred' => $request->boolean('on')]);

        return back();
    }

    /** The file of a lesson or a material, to be read on its page. */
    public function lessonFile(Request $request, int $id): BinaryFileResponse
    {
        abort_if($this->shut('lesson'), 403);

        return ($this->find($id)->file ?? abort(404))->send($request->boolean('download'));
    }

    public function materialFile(Request $request, int $id): BinaryFileResponse
    {
        abort_if($this->shut('lesson'), 403);
        $material = Material::of(Learn::me())->findOrFail($id);
        $download = $request->boolean('download');
        abort_if($download && ! $material->is_downloadable && ! Learn::me()->isTeacher(), 403);

        return (($download ? $material->source : null) ?? $material->file ?? abort(404))->send($download);
    }

    /** The recording of a class; "at" is the second it begins from. */
    public function recording(Request $request, int $id): View
    {
        $me = Learn::me();
        $one = Recording::of($me)->findOrFail($id);
        if ($this->shut('lesson')) {
            return $this->locked($one->subject->t('name'));
        }
        $me->isTeacher() || $one->open($me);

        return view('learn.recording', ['one' => $one, 'at' => max(0, $request->integer('at')), 'adds' => $me->isTeacher() && Learn::teachersAdd(),
            'others' => Recording::of($me)->where('subject_id', $one->subject_id)->whereKeyNot($id)->limit(10)->get()]);
    }

    // ---- what a teacher adds, when the settings let them

    public function editLesson(Request $request, int $subject, ?int $id = null): View|RedirectResponse
    {
        $subject = $this->teaches($subject);
        $lesson = $id ? $subject->lessons()->where('learn_lessons.id', $id)->firstOrFail() : new Lesson(['kind' => 'video']);
        if ($request->isMethod('GET')) {
            return view('learn.teacher.edit-lesson', compact('subject', 'lesson'));
        }
        $lesson = $this->saveLesson($request, $subject, Lesson::find($id) ?? $lesson);

        return redirect()->route('learn.lesson', $lesson->id)->with('ok', __('Saved.'));
    }

    public function editMaterial(Request $request, int $subject, ?int $id = null): View|RedirectResponse
    {
        $subject = $this->teaches($subject);
        $material = $id ? $subject->materials()->findOrFail($id) : new Material(['is_downloadable' => true, 'lesson_id' => $request->integer('lesson') ?: null]);
        if ($request->isMethod('GET')) {
            return view('learn.teacher.edit-material', compact('subject', 'material'));
        }
        $count = $this->saveMaterial($request, $subject, $material);

        return redirect()->route('learn.subject', [$subject->id, 'show' => 'materials'])->with('ok', $count > 1 ? __(':n materials added.', ['n' => Local::digits($count)]) : __('Saved.'));
    }

    public function editRecording(Request $request, int $subject, ?int $id = null): View|RedirectResponse
    {
        $subject = $this->teaches($subject);
        $one = $id ? Recording::where('subject_id', $subject->id)->findOrFail($id) : $this->recordingOf($request);
        abort_if($one->subject_id && $one->subject_id !== $subject->id, 404);
        if ($request->isMethod('GET')) {
            return view('learn.teacher.edit-recording', ['subject' => $subject, 'one' => $one, 'batches' => $subject->batches->isEmpty() ? Batch::orderBy('course')->orderByDesc('name')->get() : $subject->batches]);
        }
        $one->who ??= mb_substr(Learn::me()->name, 0, 150);
        $this->saveRecording($request, $one, $subject);

        return redirect()->route('learn.recording', $one->id)->with('ok', __('Saved.'));
    }

    /** The class of that day was not recorded. */
    public function noRecording(Request $request, int $subject): RedirectResponse
    {
        $subject = $this->teaches($subject);
        $one = $this->recordingOf($request);
        abort_unless($one->class_id && $one->subject_id === $subject->id, 404);
        Recording::none(ClassTime::find($one->class_id), $one->day, mb_substr(Learn::me()->name, 0, 150));

        return redirect()->route('learn.subject', [$subject->id, 'show' => 'recordings'])->with('ok', __('It is not asked for any more.'));
    }

    private function teaches(int $subject): Subject
    {
        abort_unless(Learn::teachersAdd(), 404);

        return Subject::of(Learn::me())->findOrFail($subject);
    }

    // ----

    /** A lesson this one may see. */
    private function find(int $id): Lesson
    {
        $me = Learn::me();

        return Lesson::when(! $me->isTeacher(), fn (Builder $q) => $q->open())
            ->whereHas('chapter', fn ($q) => $q->whereIn('subject_id', Subject::reaching($me)->select('id')))->with('chapter.subject.teachers', 'file')->findOrFail($id);
    }

    private function shut(string $part): bool
    {
        $me = Learn::me();

        return ! $me->isTeacher() && $me->shut($part);
    }

    private function locked(string $title): View
    {
        return view('learn.closed', ['title' => $title]);
    }
}
