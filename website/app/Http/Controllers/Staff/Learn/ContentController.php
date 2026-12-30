<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\SavesContent;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\Chapter;
use App\Models\Learn\ClassCover;
use App\Models\Learn\ClassTime;
use App\Models\Learn\File;
use App\Models\Learn\Grade;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\Quiz;
use App\Models\Learn\Recording;
use App\Models\Learn\RollCall;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Teacher;
use App\Models\Repo\Lecture;
use App\Support\Bin;
use App\Support\Local;
use App\Support\Panel;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Subjects, their lessons in order, and course materials. */
class ContentController extends Controller
{
    use SavesContent;

    public function subjects(Request $request): View
    {
        $subjects = Subject::with('teachers', 'batches')->withCount('lessons', 'materials')->orderBy('position')->orderBy('id')->get();
        $show = $request->query('show');

        return view('staff.lms.subjects', ['subjects' => $subjects, 'finished' => Subject::finished($subjects), 'show' => in_array($show, ['open', 'hidden'], true) ? $show : 'all']);
    }

    public function newSubject(): View
    {
        return Panel::beside('staff.lms.pane-subject', $this->choices(), __('New subject'), [__('Subjects and lessons'), route('staff.lms.subjects')]);
    }

    public function aboutSubject(Subject $subject): View
    {
        return Panel::beside('staff.lms.pane-subject', ['subject' => $subject->load('teachers', 'batches')] + $this->choices(), __('About the subject'), [$subject->t('name'), route('staff.lms.subject', $subject)]);
    }

    public function saveSubject(Request $request, ?Subject $subject = null): RedirectResponse
    {
        $data = $request->validate([
            'name' => 'required_without:name_en|nullable|string|max:200', 'name_en' => 'nullable|string|max:200',
            'teachers' => 'array', 'teachers.*' => Rule::exists('learn_teachers', 'id'), 'batches' => 'array', 'batches.*' => Rule::exists('learn_batches', 'id'),
        ], ['name.required_without' => __('Write the name of the subject.')]);
        $new = ! $subject?->exists;
        $subject ??= new Subject;
        $subject->fill(['name' => $data['name'] ?? '', 'name_en' => $data['name_en'] ?? null, 'is_published' => $new || $request->boolean('is_published')]);
        if ($new) {
            $subject->position = 1 + (int) Subject::max('position');
        }
        $subject->save();
        $subject->teachers()->sync($data['teachers'] ?? []);
        $subject->batches()->sync($data['batches'] ?? []);
        ClassCover::tidy();
        Activity::log($new ? 'added' : 'changed', __('LMS subject: :name', ['name' => $subject->t('name')]));

        return redirect()->route('staff.lms.subject', $subject)->with('ok', $new ? __('The subject is added. Now add lessons.') : __('Saved.'));
    }

    /** Its chapters and lessons in order, and beside them one lesson to work on. */
    public function subject(Request $request, Subject $subject): View
    {
        $chapters = $subject->chapters()->with('lessons')->get();
        $lessons = $chapters->flatMap->lessons;
        $chosen = $lessons->firstWhere('id', $request->integer('lesson'));
        $lesson = ($chosen ?? $lessons->first())?->load('chapter', 'file');

        return view('staff.lms.subject', ['subject' => $subject->setRelation('chapters', $chapters), 'chapters' => $chapters, 'lesson' => $lesson, 'chosen' => (bool) $chosen, 'materials' => $lesson ? $lesson->materials : collect()]);
    }

    private function choices(): array
    {
        return ['teachers' => Teacher::where('is_active', true)->orderBy('name')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get()];
    }

    public function deleteSubject(Subject $subject): RedirectResponse
    {
        // What trainees did is theirs: with quizzes they took, marks or attendance a subject is hidden, not deleted.
        if (Quiz::where('subject_id', $subject->id)->has('attempts')->exists() || Grade::where('subject_id', $subject->id)->exists() || RollCall::where('subject_id', $subject->id)->exists()) {
            return back()->with('notice', __('Trainees have taken quizzes or have marks or attendance in this subject, so it cannot be deleted. You can hide it.'));
        }
        if ($subject->chapters()->exists() || $subject->materials()->exists() || Task::where('subject_id', $subject->id)->exists() || ClassTime::where('subject_id', $subject->id)->exists() || Recording::newest()->where('subject_id', $subject->id)->exists() || Lecture::where('subject_id', $subject->id)->exists()) {
            return back()->with('notice', __('This subject has lessons, materials, assignments, class recordings, classes in the routine or classes in the teachers\' repository. Delete those first, or only hide the subject.'));
        }
        Bin::drop($subject, 'subject', $subject->t('name'));
        Activity::log('deleted', __('LMS subject: :name', ['name' => $subject->t('name')]));

        return redirect()->route('staff.lms.subjects')->with('ok', __('The subject is deleted.'));
    }

    /** A new chapter, or a new lesson at the end of one. A lesson is hidden until it is ready. */
    public function add(Request $request, Subject $subject): RedirectResponse
    {
        $chapter = $request->input('what') === 'chapter' ? null : ($subject->chapters()->find($request->integer('chapter')) ?? $subject->chapters()->get()->last());
        $n = 1 + $subject->chapters()->count();
        $chapter ??= $subject->chapters()->create(['title' => 'অধ্যায় '.strtr((string) $n, array_combine(range(0, 9), mb_str_split('০১২৩৪৫৬৭৮৯'))), 'title_en' => "Chapter $n", 'position' => 1 + (int) $subject->chapters()->max('position')]);
        Activity::often('changed', __('LMS lessons of :name', ['name' => $subject->t('name')]));
        if ($request->input('what') === 'chapter') {
            return redirect()->route('staff.lms.subject', $subject)->with('chapter', $chapter->id);
        }
        $lesson = $chapter->lessons()->create(['title' => 'নতুন পাঠ', 'title_en' => 'New lesson', 'kind' => 'text', 'is_published' => false, 'position' => 1 + (int) $chapter->lessons()->max('position')]);

        return redirect()->route('staff.lms.subject', [$subject, 'lesson' => $lesson->id]);
    }

    /** The subjects in a new order: "ids" is their numbers with commas. */
    public function orderSubjects(Request $request): RedirectResponse
    {
        $ids = self::numbers($request->input('order.all'));
        self::unchanged($ids, Subject::pluck('id')->all());
        self::place(Subject::class, $ids);

        return back();
    }

    /** The chapters of a subject in a new order, each with its lessons: order[chapter] = "lesson,lesson". */
    public function order(Request $request, Subject $subject): RedirectResponse
    {
        $order = array_map(self::numbers(...), (array) $request->input('order'));
        self::unchanged(array_keys($order), $subject->chapters()->pluck('id')->all());
        self::unchanged(array_merge(...array_values($order) ?: [[]]), $subject->lessons()->pluck('learn_lessons.id')->all());
        DB::transaction(function () use ($order) {
            self::place(Chapter::class, array_keys($order));
            foreach ($order as $chapter => $lessons) {
                self::place(Lesson::class, $lessons, ['chapter_id' => $chapter]);
            }
        });
        Activity::often('changed', __('LMS lessons of :name', ['name' => $subject->t('name')]));

        return back();
    }

    /** @return list<int> */
    private static function numbers(mixed $text): array
    {
        return array_map(intval(...), array_filter(explode(',', is_string($text) ? $text : ''), filled(...)));
    }

    /** Someone else may have added or deleted one since the page was opened. */
    private static function unchanged(array $given, array $there): void
    {
        sort($given);
        sort($there);
        abort_if($given !== $there, 409, __('Someone else has changed this. Open the page again.'));
    }

    private static function place(string $model, array $ids, array $with = []): void
    {
        foreach ($ids as $i => $id) {
            $model::whereKey($id)->update($with + ['position' => $i + 1]);
        }
    }

    public function saveChapter(Request $request, Chapter $chapter): RedirectResponse
    {
        $data = $request->validate(['title' => 'required_without:title_en|nullable|string|max:200', 'title_en' => 'nullable|string|max:200'], ['title.required_without' => __('Write the name of the chapter.')]);
        $chapter->update(['title' => $data['title'] ?? '', 'title_en' => $data['title_en'] ?? null]);

        return back()->with('ok', __('Saved.'));
    }

    public function deleteChapter(Chapter $chapter): RedirectResponse
    {
        abort_if($chapter->lessons()->exists(), 409, __('Someone else has changed this. Open the page again.'));
        Bin::drop($chapter, 'chapter', $chapter->t('title'), $chapter->subject->t('name'));
        Activity::often('changed', __('LMS lessons of :name', ['name' => $chapter->subject->t('name')]));

        return redirect()->route('staff.lms.subject', $chapter->subject_id)->with('ok', __('The chapter is deleted.'));
    }

    public function lesson(Subject $subject, Lesson $lesson): RedirectResponse
    {
        abort_if($lesson->chapter->subject_id !== $subject->id, 404);

        return redirect()->route('staff.lms.subject', [$subject, 'lesson' => $lesson->id]);
    }

    public function storeLesson(Request $request, Subject $subject, ?Lesson $lesson = null): RedirectResponse
    {
        abort_if($lesson?->exists && $lesson->chapter->subject_id !== $subject->id, 404);
        $lesson ??= new Lesson;
        $new = ! $lesson->exists;
        $lesson->is_published = $request->boolean('is_published');
        $lesson = $this->saveLesson($request, $subject, $lesson);
        Activity::often($new ? 'added' : 'changed', __('LMS lessons of :name', ['name' => $subject->t('name')]));

        return redirect()->route('staff.lms.subject', [$subject, 'lesson' => $lesson->id])->with('ok', $new ? __('The lesson is added.') : __('Saved.'));
    }

    public function deleteLesson(Lesson $lesson): RedirectResponse
    {
        $chapter = $lesson->chapter;
        // The last one takes its chapter along.
        Bin::drop($chapter->lessons()->count() === 1 ? $chapter : $lesson, 'lesson', $lesson->t('title'), $chapter->subject->t('name').', '.$chapter->t('title'));
        Activity::log('deleted', __('LMS lesson: :title', ['title' => $lesson->t('title')]));

        return redirect()->route('staff.lms.subject', $chapter->subject_id)->with('ok', __('The lesson is deleted.'));
    }

    // ---- materials

    public function materials(Request $request): View
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $of = $request->integer('subject') ?: null;
        $view = $request->query('view') === 'list' ? 'list' : 'grid';

        return view('staff.lms.materials', [
            'view' => $view,
            'subjects' => Subject::orderBy('position')->get(), 'words' => $words, 'of' => $of,
            'materials' => Material::with('subject', 'lesson', 'file', 'source')->withCount(['readers as opened' => fn ($q) => $q->where('is_opened', true)])
                ->when($of, fn ($q) => $q->where('subject_id', $of))->when($words !== '', fn ($q) => Panel::like($q, ['title', 'title_en'], $words))
                ->latest('id')->paginate(48)->withQueryString(),
        ]);
    }

    public function material(Request $request, ?Material $material = null): View
    {
        $material ??= new Material(['is_downloadable' => true, 'is_published' => true, 'subject_id' => $request->integer('subject') ?: null, 'lesson_id' => $request->integer('lesson') ?: null]);

        return Panel::beside('staff.lms.pane-material-form', ['material' => $material, 'subjects' => Subject::with('lessons')->orderBy('position')->get()], $material->exists ? $material->t('title') : __('New material'), [__('Course materials'), route('staff.lms.materials')]);
    }

    public function showMaterial(Material $material): View
    {
        return Panel::beside('staff.lms.pane-material', ['m' => $material->load('subject.batches', 'lesson', 'file', 'source'), 'opened' => $material->readers()->where('is_opened', true)->count(), 'all' => $material->subject->students()->count()], $material->t('title'), [__('Course materials'), route('staff.lms.materials')]);
    }

    /** The ticked ones: shown, hidden, moved to a subject or deleted. */
    public function bulk(Request $request): RedirectResponse
    {
        $data = $request->validate(['ids' => 'required|array', 'ids.*' => 'integer', 'do' => ['required', Rule::in(['show', 'hide', 'move', 'delete'])], 'to' => ['required_if:do,move', 'nullable', Rule::exists('learn_subjects', 'id')]], ['to.required_if' => __('Choose the subject to move them to.')]);
        $all = Material::with('file', 'source')->findMany($data['ids']);
        foreach ($all as $material) {
            match ($data['do']) {
                'show', 'hide' => $material->update(['is_published' => $data['do'] === 'show']),
                // To another subject it goes without the lesson it stood under.
                'move' => $material->subject_id === (int) $data['to'] || $material->update(['subject_id' => $data['to'], 'lesson_id' => null]),
                'delete' => $this->drop($material),
            };
        }
        $n = ['count' => Local::digits($all->count())];
        Activity::log($data['do'] === 'delete' ? 'deleted' : 'changed', __('LMS material: :title', ['title' => trans_choice(':count file|:count files', $all->count(), $n)]));

        return back()->with('ok', $data['do'] === 'delete' ? trans_choice(':count material deleted.|:count materials deleted.', $all->count(), $n) : trans_choice(':count material changed.|:count materials changed.', $all->count(), $n));
    }

    private function drop(Material $material): void
    {
        Bin::drop($material, 'material', $material->t('title'), $material->subject->t('name'));
    }

    public function storeMaterial(Request $request, ?Material $material = null): RedirectResponse
    {
        $request->validate(['place' => ['required', 'regex:/^\d+:\d*$/']], ['place.*' => __('Choose the subject it is for.')]);
        [$subject, $lesson] = explode(':', $request->input('place'));
        $request->merge(['lesson' => $lesson]);
        $new = ! $material?->exists;
        $material ??= new Material;
        $count = $this->saveMaterial($request, Subject::findOrFail($subject), $material);
        Activity::log($new ? 'added' : 'changed', __('LMS material: :title', ['title' => $count > 1 ? trans_choice(':count file|:count files', $count, ['count' => Local::digits($count)]) : $material->t('title')]));

        return redirect()->route('staff.lms.materials')->with('ok', $new ? trans_choice(':count material added.|:count materials added.', $count, ['count' => Local::digits($count)]) : __('Saved.'));
    }

    /** A switch of a material: whether it shows, and whether it can be downloaded. */
    public function flip(Request $request, Material $material): RedirectResponse
    {
        $flag = $request->validate(['flag' => ['required', Rule::in(['is_published', 'is_downloadable'])]])['flag'];
        $material->update([$flag => $request->boolean('on')]);

        return back()->with('ok', __('Saved.'));
    }

    public function deleteMaterial(Material $material): RedirectResponse
    {
        $this->drop($material);
        Activity::log('deleted', __('LMS material: :title', ['title' => $material->t('title')]));

        return redirect()->route('staff.lms.materials')->with('ok', __('The material is deleted.'));
    }

    public function file(Request $request, File $file): BinaryFileResponse
    {
        return $file->send($request->boolean('download') || $file->ext !== 'pdf' && ! $file->isPicture() && ! $file->isSound());
    }
}
