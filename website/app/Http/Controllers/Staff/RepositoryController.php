<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\File;
use App\Models\Learn\Notice;
use App\Models\Learn\Subject;
use App\Models\Repo\Item;
use App\Models\Repo\Lecture;
use App\Models\Repo\Version;
use App\Support\Bin;
use App\Support\Local;
use App\Support\Sheet;
use App\Support\Trash;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use RuntimeException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use ZipArchive;

/** The teachers' repository: slides and other files of every class of every subject. It is not a part of the LMS, only its subjects and teachers are the same. */
class RepositoryController extends Controller
{
    /** Every class of every subject on one page: where there are slides, and where nothing is. */
    public function index(): View
    {
        $lectures = Lecture::with('items')->orderBy('position')->get();

        $subjects = Subject::with(['batches', 'teachers' => fn ($q) => $q->where('is_active', true)])->orderBy('position')->orderBy('id')->get();

        return view('staff.repo.index', [
            'subjects' => $subjects, 'asked' => Notice::whereIn('once', $subjects->map(self::once(...)))->pluck('data')->map(fn ($data) => $data['go'][1])->flip(), 'lectures' => $lectures->groupBy('subject_id'), 'states' => $lectures->countBy(fn ($l) => $l->state()),
            'size' => (int) File::whereIn('id', Version::select('file_id'))->sum('size'), 'late' => Version::with('item.lecture.subject')->latest('id')->limit(6)->get(),
        ]);
    }

    /** A subject's classes in order, and one of them with its files. */
    public function subject(Request $request, Subject $subject): View
    {
        $lectures = Lecture::where('subject_id', $subject->id)->with('items.versions.file', 'items.version.file')->orderBy('position')->orderBy('id')->get();
        $chosen = $lectures->firstWhere('id', $request->integer('class'));

        return view($request->has('arrange') && $lectures->count() > 1 ? 'staff.repo.arrange' : 'staff.repo.subject', ['subject' => $subject->load('batches', 'teachers'), 'lectures' => $lectures, 'lecture' => $chosen ?? $lectures->first(), 'chosen' => (bool) $chosen, 'accept' => '.'.implode(',.', Item::types())]);
    }

    /** New classes at the end: one on each line, from an Excel file, or only so many with a number. */
    public function add(Request $request, Subject $subject): RedirectResponse
    {
        $data = $request->validate(['titles' => 'nullable|string|max:60000', 'file' => 'nullable|file|max:10240', 'count' => 'nullable|integer|min:1|max:'.Lecture::MOST], [], ['titles' => __('Title'), 'file' => __('File'), 'count' => __('How many')]);
        $there = Lecture::where('subject_id', $subject->id)->pluck('title')->filter()->map(self::plain(...))->flip()->all();
        $new = [];
        $twice = 0;
        foreach ($this->titles($request, $data) as [$title, $about]) {
            if (isset($there[self::plain($title)])) {
                $twice++;

                continue;
            }
            $there[self::plain($title)] = true;
            $new[] = ['title' => mb_substr($title, 0, 200), 'about' => $about ?: null];
        }
        if (! $new && ! $twice) {
            $new = array_fill(0, (int) ($data['count'] ?? 0), []);
        }
        if (! $new) {
            return back()->withInput()->with('notice', $twice ? __('These classes are there already.') : __('Write the classes, or say how many there are.'));
        }
        $first = DB::transaction(function () use ($subject, $new) {
            $at = Lecture::where('subject_id', $subject->id)->lockForUpdate()->count();
            if ($at + count($new) > Lecture::MOST) {
                throw ValidationException::withMessages(['titles' => __('A subject can have at most :n classes.', ['n' => Local::digits(Lecture::MOST)])]);
            }

            return collect($new)->map(fn ($one, $i) => Lecture::create($one + ['subject_id' => $subject->id, 'position' => $at + $i + 1]))->first();
        });
        $n = ['n' => Local::digits(count($new))];
        $this->log('added', $subject, trans_choice(':n class|:n classes', count($new), $n));

        return redirect()->route('staff.repo.subject', [$subject, 'class' => $first->id])
            ->with('ok', trans_choice(':n class added.|:n classes added.', count($new), $n).($twice ? ' '.__('Left out, for they are there already: :n.', ['n' => Local::digits($twice)]) : ''));
    }

    /** @return list<array{string, string}> the title of each class, and what is in the column after it */
    private function titles(Request $request, array $data): array
    {
        try {
            $rows = $request->hasFile('file') ? Sheet::file($request->file('file')->getRealPath()) : array_map(fn ($line) => explode("\t", $line, 2), preg_split('/\R/u', (string) ($data['titles'] ?? '')));
        } catch (RuntimeException $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }
        $rows = array_map(fn ($row) => array_map(trim(...), array_values($row)) + ['', ''], $rows);
        // A first column that only counts the classes is not their title.
        $counted = collect($rows)->every(fn ($row) => $row[0] === '' || preg_match('/^(\d{1,3}\.?|no\.?|sl\.?|#|class|class no\.?|ক্রমিক|নং|ক্লাস|ক্লাস নং)$/iu', Local::latin($row[0]))) && collect($rows)->contains(fn ($row) => $row[1] !== '');
        $rows = array_map(fn ($row) => $counted ? [$row[1], $row[2] ?? ''] : [$row[0], $row[1]], $rows);
        if ($rows && preg_match('/^(class|class title|title|topic|classes|ক্লাস|ক্লাসের নাম|শিরোনাম|বিষয়বস্তু)$/iu', $rows[0][0])) {
            array_shift($rows);
        }

        return array_values(array_filter($rows, fn ($row) => $row[0] !== ''));
    }

    private static function plain(string $title): string
    {
        return mb_strtolower(preg_replace('/\s+/u', ' ', trim($title)));
    }

    /** The classes in a new order: position[id]. */
    public function order(Request $request, Subject $subject): RedirectResponse
    {
        $places = $request->validate(['position' => 'required|array', 'position.*' => 'required|integer'])['position'];
        $there = Lecture::where('subject_id', $subject->id)->pluck('id')->all();
        asort($places);
        if (array_diff($there, array_keys($places)) || array_diff(array_keys($places), $there)) {
            return back()->with('notice', __('Someone else has changed this. Open the page again.'));
        }
        Lecture::renumber($subject->id, array_keys($places));
        $this->log('changed', $subject, __('order of the classes'));

        return redirect()->route('staff.repo.subject', $subject)->with('ok', __('Saved.'));
    }

    public function save(Request $request, Lecture $lecture): RedirectResponse
    {
        $this->allow($lecture->subject_id);
        $lecture->update($request->validate(['title' => 'nullable|string|max:200', 'about' => 'nullable|string|max:5000', 'tip' => 'nullable|string|max:5000'], [], ['title' => __('Title'), 'about' => __('What is covered'), 'tip' => __('Tip')]));
        $this->log('changed', $lecture->subject, $lecture->name());

        return $this->to($lecture)->with('ok', __('Saved.'));
    }

    public function delete(Lecture $lecture): RedirectResponse
    {
        Bin::drop($lecture, 'repo-class', $lecture->name(), $lecture->subject->t('name'));
        Lecture::renumber($lecture->subject_id);
        $this->log('deleted', $lecture->subject, $lecture->name());

        return redirect()->route('staff.repo.subject', $lecture->subject_id)->with('ok', __('The class is deleted. It stays in the trash for :n days.', ['n' => Local::digits(Trash::DAYS)]));
    }

    /** Files or a link for a class. The page's script and the app send the files one by one, and say how many there are, so that many large ones arrive too. */
    public function store(Request $request, Lecture $lecture): RedirectResponse|JsonResponse
    {
        $this->allow($lecture->subject_id);
        [, $teacher] = $this->by();
        $data = $request->validate([
            'kind' => ['nullable', Rule::in(array_keys(Item::KINDS))], 'title' => 'nullable|string|max:200', 'link' => 'required_if:kind,link|nullable|string|max:500|url:https,http',
            'files' => 'nullable|array|max:20', 'files.*' => 'file', 'file' => 'nullable|file', 'count' => 'nullable|integer|min:1|max:500',
        ], ['link.required_if' => __('Please give the link.'), 'files.max' => __('At most 20 files at once.')], ['title' => __('Title'), 'link' => __('Link')]);
        $kind = $data['kind'] ?? null;
        if ($kind === 'link') {
            $lecture->items()->create(['kind' => 'link', 'title' => $data['title'] ?? mb_substr((string) parse_url($data['link'], PHP_URL_HOST), 0, 200), 'link' => $data['link'], 'teacher_id' => $teacher]);
            $this->log('added', $lecture->subject, $lecture->name());

            return $this->to($lecture)->with('ok', __('The link is added.'));
        }
        $one = $request->file('file');
        $files = File::keepAll($one ? [$one] : $request->file('files', []), Item::types(), 'files');
        if (! $files) {
            throw ValidationException::withMessages(['files' => __('Please choose a file.')]);
        }
        foreach ($files as $file) {
            // A title is for one file; several keep their own names.
            $title = count($files) === 1 && ($data['count'] ?? 1) == 1 && filled($data['title'] ?? null) ? $data['title'] : $file->name;
            $lecture->items()->create(['kind' => $kind ?? Item::kindOf($file), 'title' => $title, 'teacher_id' => $teacher])->renew($file, ...$this->by());
        }
        $this->log('added', $lecture->subject, $lecture->name());
        $n = (int) ($data['count'] ?? count($files));
        $request->session()->flash('ok', trans_choice(':n file added.|:n files added.', $n, ['n' => Local::digits($n)]));

        return $one && $request->expectsJson() ? response()->json(['ok' => true]) : $this->to($lecture);
    }

    /** Its name, kind and class, and a newer file if one comes along. */
    public function saveItem(Request $request, Item $item): RedirectResponse
    {
        $lecture = $item->lecture;
        $this->allow($lecture->subject_id);
        $data = $request->validate([
            'title' => 'required|string|max:200', 'link' => [Rule::requiredIf($item->kind === 'link'), 'nullable', 'string', 'max:500', 'url:https,http'],
            'kind' => ['nullable', Rule::in(array_keys(Item::KINDS)), Rule::notIn('link')], 'class' => ['required', Rule::exists('repo_lectures', 'id')->where('subject_id', $lecture->subject_id)], 'file' => 'nullable|file',
        ], [], ['title' => __('Title'), 'link' => __('Link'), 'class' => __('Class')]);
        $file = $item->kind !== 'link' && $request->hasFile('file') ? File::keep($request->file('file'), Item::types()) : null;
        $item->update(['title' => $data['title'], 'lecture_id' => $data['class']] + ($item->kind === 'link' ? ['link' => $data['link']] : ['kind' => $data['kind'] ?? $item->kind]));
        $file && $item->renew($file, ...$this->by());
        $this->log('changed', $lecture->subject, $item->title);

        return $this->to($item->refresh()->lecture)->with('ok', $file ? __('The new version is in use. The one before it is kept.') : __('Saved.'));
    }

    /** An earlier version in use again. */
    public function use(Version $version): RedirectResponse
    {
        $this->allow($version->item->lecture->subject_id);
        $version->item->update(['version_id' => $version->id]);
        $this->log('changed', $version->item->lecture->subject, $version->item->title);

        return $this->to($version->item->lecture)->with('ok', __('This version is in use now. The others are kept.'));
    }

    /** An earlier version that only takes up room. */
    public function deleteVersion(Version $version): RedirectResponse
    {
        $item = $version->item;
        if ($item->version_id === $version->id) {
            return $this->to($item->lecture)->with('notice', __('This version is in use. Use another one first.'));
        }
        Bin::drop($version, 'repo-version', $item->title, $item->lecture->subject->t('name').', '.$item->lecture->name());
        $this->log('deleted', $item->lecture->subject, $item->title);

        return $this->to($item->lecture)->with('ok', __('The earlier version is deleted. It stays in the trash for :n days.', ['n' => Local::digits(Trash::DAYS)]));
    }

    public function deleteItem(Item $item): RedirectResponse
    {
        $this->allow($item->lecture->subject_id, $item);
        Bin::drop($item, 'repo-file', $item->title, $item->lecture->subject->t('name').', '.$item->lecture->name());
        $this->log('deleted', $item->lecture->subject, $item->title);

        return $this->to($item->lecture)->with('ok', $item->kind === 'link' ? __('The link is deleted.') : __('The file is deleted. The office can bring it back for :n days.', ['n' => Local::digits(Trash::DAYS)]));
    }

    /** The files of a class that are in use, in one ZIP. */
    public function zip(Lecture $lecture): BinaryFileResponse
    {
        abort_unless(class_exists(ZipArchive::class), 404);
        function_exists('set_time_limit') && set_time_limit(300);
        $path = tempnam(sys_get_temp_dir(), 'class');
        $zip = new ZipArchive;
        $zip->open($path, ZipArchive::OVERWRITE);
        $clean = fn (string $name) => trim(preg_replace('/[\\\\\/:*?"<>|\x00-\x1F]+/u', '-', $name), ' .');
        foreach ($lecture->items()->with('version.file')->get() as $item) {
            if (! $file = $item->version?->file) {
                continue;
            }
            $from = Storage::disk('local')->path($file->path);
            $name = $clean($item->title);
            for ($i = 2; $zip->locateName("$name.$file->ext") !== false; $i++) {
                $name = $clean($item->title)." $i";
            }
            is_file($from) && $zip->addFile($from, "$name.$file->ext") && $zip->setCompressionName("$name.$file->ext", ZipArchive::CM_STORE);
        }
        abort_unless($zip->count(), 404);
        abort_unless($zip->close(), 500);

        return response()->download($path, "class-$lecture->position.zip")->deleteFileAfterSend();
    }

    /** Asks the teachers of a subject for the slides that are not there. No one twice in a day. */
    public function remind(Subject $subject): RedirectResponse
    {
        $n = count(Notice::nudge('teacher', $subject->teachers()->where('is_active', true)->pluck('learn_teachers.id'), 'slides', ['name' => $subject->names(), 'go' => ['repo', $subject->id]], self::once($subject)));

        return back()->with('ok', $n ? trans_choice(':n teacher is reminded.|:n teachers are reminded.', $n, ['n' => Local::digits($n)]) : __('All of them have been reminded today. Nobody is reminded twice in a day.'));
    }

    private static function once(Subject $subject): string
    {
        return "slides-$subject->id-".today()->format('ymd');
    }

    // ---- what is different for a teacher, who has the same pages at /teachers

    /** May this one change the files of the subject? */
    protected function allow(int $subject, ?Item $delete = null): void {}

    /** Who gives a file: the name, and the teacher's id. */
    protected function by(): array
    {
        return [(string) session('staff.name'), null];
    }

    protected function to(Lecture $lecture): RedirectResponse
    {
        return redirect()->route('staff.repo.subject', [$lecture->subject_id, 'class' => $lecture->id]);
    }

    protected function log(string $action, Subject $subject, string $what): void
    {
        [$name, $teacher] = $this->by();
        Activity::often($action, __("Teachers' repository: :name, :what", ['name' => $subject->t('name'), 'what' => $what]), $teacher ? ['id' => "teacher-$teacher", 'name' => $name] : null);
    }
}
