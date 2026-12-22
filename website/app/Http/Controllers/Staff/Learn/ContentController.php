<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\SavesContent;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\Chapter;
use App\Models\Learn\ClassTime;
use App\Models\Learn\File;
use App\Models\Learn\Lesson;
use App\Models\Learn\Material;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Teacher;
use App\Support\Local;
use App\Support\Panel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Subjects, their lessons in order, and course materials. */
class ContentController extends Controller
{
    use SavesContent;

    public function subjects(): View
    {
        return view('staff.lms.subjects', ['subjects' => Subject::with('teachers', 'batches')->withCount('lessons', 'materials')->orderBy('position')->orderBy('id')->get()] + $this->choices());
    }

    public function saveSubject(Request $request, ?Subject $subject = null): RedirectResponse
    {
        $data = $request->validate([
            'name' => 'required_without:name_en|nullable|string|max:200', 'name_en' => 'nullable|string|max:200',
            'teachers' => 'array', 'teachers.*' => Rule::exists('learn_teachers', 'id'), 'batches' => 'array', 'batches.*' => Rule::exists('learn_batches', 'id'),
        ], ['name.required_without' => 'বিষয়ের নাম লিখুন।']);
        $new = ! $subject?->exists;
        $subject ??= new Subject;
        $subject->fill(['name' => $data['name'] ?? '', 'name_en' => $data['name_en'] ?? null, 'is_published' => $new || $request->boolean('is_published')]);
        if ($new) {
            $subject->position = 1 + (int) Subject::max('position');
        }
        $subject->save();
        $subject->teachers()->sync($data['teachers'] ?? []);
        $subject->batches()->sync($data['batches'] ?? []);
        Activity::log($new ? 'যোগ করেছেন' : 'বদলেছেন', 'LMS বিষয়: '.$subject->t('name'));

        return redirect()->route('staff.lms.subject', $subject)->with('ok', $new ? 'বিষয় যোগ হয়েছে। এখন পাঠ যোগ করুন।' : 'সেভ হয়েছে।');
    }

    public function subject(Subject $subject): View
    {
        return view('staff.lms.subject', ['subject' => $subject->load('teachers', 'batches'), 'chapters' => $subject->chapters()->with('lessons')->get()] + $this->choices());
    }

    private function choices(): array
    {
        return ['teachers' => Teacher::where('is_active', true)->orderBy('name')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get()];
    }

    public function deleteSubject(Subject $subject): RedirectResponse
    {
        if ($subject->chapters()->exists() || $subject->materials()->exists() || Task::where('subject_id', $subject->id)->exists() || ClassTime::where('subject_id', $subject->id)->exists()) {
            return back()->with('notice', 'এই বিষয়ে পাঠ, ম্যাটেরিয়াল, অ্যাসাইনমেন্ট বা রুটিনে ক্লাস আছে। আগে সেগুলো মুছুন, বা বিষয়টা শুধু লুকিয়ে রাখুন।');
        }
        $subject->delete();
        Activity::log('মুছেছেন', 'LMS বিষয়: '.$subject->t('name'));

        return redirect()->route('staff.lms.subjects')->with('ok', 'বিষয়টা মোছা হয়েছে।');
    }

    /** Moves a subject, chapter or lesson one place up among its own. */
    public function up(string $what, int $id): RedirectResponse
    {
        $one = ['subject' => Subject::class, 'chapter' => Chapter::class, 'lesson' => Lesson::class][$what]::findOrFail($id);
        $all = $one::when($what === 'chapter', fn ($q) => $q->where('subject_id', $one->subject_id))->when($what === 'lesson', fn ($q) => $q->where('chapter_id', $one->chapter_id))
            ->orderBy('position')->orderBy('id')->get()->all();
        $at = array_search($id, array_column($all, 'id'));
        if ($at > 0) {
            [$all[$at - 1], $all[$at]] = [$all[$at], $all[$at - 1]];
        }
        foreach ($all as $i => $row) {
            $row->position === $i + 1 || $row->update(['position' => $i + 1]);
        }

        return back();
    }

    public function saveChapter(Request $request, Chapter $chapter): RedirectResponse
    {
        $data = $request->validate(['title' => 'required_without:title_en|nullable|string|max:200', 'title_en' => 'nullable|string|max:200'], ['title.required_without' => 'অধ্যায়ের নাম লিখুন।']);
        $chapter->update(['title' => $data['title'] ?? '', 'title_en' => $data['title_en'] ?? null]);

        return back()->with('ok', 'সেভ হয়েছে।');
    }

    public function lesson(Subject $subject, ?Lesson $lesson = null): View
    {
        abort_if($lesson?->exists && $lesson->chapter->subject_id !== $subject->id, 404);

        return view('staff.lms.lesson', ['subject' => $subject, 'lesson' => $lesson ?? new Lesson(['kind' => 'video', 'is_published' => true])]);
    }

    public function storeLesson(Request $request, Subject $subject, ?Lesson $lesson = null): RedirectResponse
    {
        abort_if($lesson?->exists && $lesson->chapter->subject_id !== $subject->id, 404);
        $lesson ??= new Lesson;
        $new = ! $lesson->exists;
        $lesson->is_published = $request->boolean('is_published');
        $lesson = $this->saveLesson($request, $subject, $lesson);
        $subject->chapters()->doesntHave('lessons')->delete();
        Activity::log($new ? 'যোগ করেছেন' : 'বদলেছেন', 'LMS পাঠ: '.$lesson->t('title'));

        return redirect()->route('staff.lms.subject', $subject)->with('ok', $new ? 'পাঠ যোগ হয়েছে।' : 'সেভ হয়েছে।');
    }

    public function deleteLesson(Lesson $lesson): RedirectResponse
    {
        $chapter = $lesson->chapter;
        $file = $lesson->file;
        $lesson->delete();
        $file?->delete();
        $chapter->lessons()->exists() || $chapter->delete();
        Activity::log('মুছেছেন', 'LMS পাঠ: '.$lesson->t('title'));

        return redirect()->route('staff.lms.subject', $chapter->subject_id)->with('ok', 'পাঠটা মোছা হয়েছে।');
    }

    // ---- materials

    public function materials(Request $request): View
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $of = $request->integer('subject') ?: null;

        return view('staff.lms.materials', [
            'subjects' => Subject::orderBy('position')->get(), 'words' => $words, 'of' => $of,
            'materials' => Material::with('subject', 'lesson', 'file', 'source')->withCount(['readers as opened' => fn ($q) => $q->where('is_opened', true)])
                ->when($of, fn ($q) => $q->where('subject_id', $of))->when($words !== '', fn ($q) => Panel::like($q, ['title', 'title_en'], $words))
                ->latest('id')->paginate(40)->withQueryString(),
        ]);
    }

    public function material(Request $request, ?Material $material = null): View
    {
        $material ??= new Material(['is_downloadable' => true, 'is_published' => true, 'subject_id' => $request->integer('subject') ?: null, 'lesson_id' => $request->integer('lesson') ?: null]);

        return view('staff.lms.material', ['material' => $material, 'subjects' => Subject::with('lessons')->orderBy('position')->get()]);
    }

    public function storeMaterial(Request $request, ?Material $material = null): RedirectResponse
    {
        $request->validate(['place' => ['required', 'regex:/^\d+:\d*$/']], ['place.*' => 'কোন বিষয়ের জন্য তা বেছে দিন।']);
        [$subject, $lesson] = explode(':', $request->input('place'));
        $request->merge(['lesson' => $lesson]);
        $new = ! $material?->exists;
        $material ??= new Material;
        $count = $this->saveMaterial($request, Subject::findOrFail($subject), $material);
        Activity::log($new ? 'যোগ করেছেন' : 'বদলেছেন', 'LMS ম্যাটেরিয়াল: '.($count > 1 ? Local::digits($count).'টা ফাইল' : $material->t('title')));

        return redirect()->route('staff.lms.materials')->with('ok', $new ? Local::digits($count).'টা ম্যাটেরিয়াল যোগ হয়েছে।' : 'সেভ হয়েছে।');
    }

    /** The switches in the lists: shown or not, downloaded or not. */
    public function flip(Request $request, string $what, int $id): RedirectResponse
    {
        /** @var Model $one */
        $one = ['lesson' => Lesson::class, 'material' => Material::class][$what]::findOrFail($id);
        $flag = $request->validate(['flag' => ['required', Rule::in($what === 'material' ? ['is_published', 'is_downloadable'] : ['is_published'])]])['flag'];
        $one->update([$flag => ! $one->$flag]);

        return back()->with('ok', 'সেভ হয়েছে।');
    }

    public function deleteMaterial(Material $material): RedirectResponse
    {
        $files = array_filter([$material->file, $material->source]);
        $material->delete();
        array_map(fn ($file) => $file->delete(), $files);
        Activity::log('মুছেছেন', 'LMS ম্যাটেরিয়াল: '.$material->t('title'));

        return redirect()->route('staff.lms.materials')->with('ok', 'ম্যাটেরিয়ালটা মোছা হয়েছে।');
    }

    public function file(Request $request, File $file): BinaryFileResponse
    {
        return $file->send($request->boolean('download') || $file->ext !== 'pdf' && ! $file->isPicture() && ! $file->isSound());
    }
}
