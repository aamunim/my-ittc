<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\SavesTasks;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\Paper;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Support\Panel;
use App\Support\Work;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use ZipArchive;

/** All assignments, and the papers that came for them. */
class TaskController extends Controller
{
    use SavesTasks;

    // So many finished ones stand on the board; the list has all.
    private const FINISHED = 8;

    public function index(Request $request): View
    {
        $of = $request->integer('subject') ?: null;
        $view = $request->query('view') === 'list' ? 'list' : 'board';
        $tasks = Task::with('subject.teachers', 'subject.batches', 'batch')->when($of, fn ($q) => $q->where('subject_id', $of))
            ->withCount(Task::counts())->withAvg(['papers' => fn ($q) => $q->where('state', 'done')], 'score')->latest('due_on')->latest('id')->get();
        $data = ['of' => $of, 'view' => $view, 'count' => $tasks->count(), 'waiting' => $tasks->sum('new_count'), 'subjects' => Subject::orderBy('position')->get()];
        if ($view === 'list') {
            $page = LengthAwarePaginator::resolveCurrentPage();

            return view('staff.lms.tasks', $data + ['tasks' => (new LengthAwarePaginator(Work::given($tasks->forPage($page, 30)->values()), $tasks->count(), 30, $page, ['path' => $request->url()]))->withQueryString()]);
        }
        $stages = $tasks->groupBy(fn ($t) => $t->stage());
        // The nearest day first where it is still to come; of the finished ones only the latest.
        $stages['open'] = ($stages['open'] ?? collect())->reverse()->values();
        $over = max(0, count($stages['done'] ?? []) - self::FINISHED);
        $stages['done'] = ($stages['done'] ?? collect())->take(self::FINISHED);
        $stages->each(fn ($some) => Work::given($some));

        return view('staff.lms.tasks', $data + ['stages' => $stages, 'over' => $over]);
    }

    public function show(Task $task): View
    {
        $papers = $task->papers()->with('student.batch', 'task.extensions', 'files')->orderByRaw("state = 'sent' desc")->orderBy('sent_at')->get();

        return Panel::beside('staff.lms.pane-task', [
            'task' => $task->load('subject.batches', 'subject.teachers', 'batch', 'file', 'extensions.student', 'extensions.batch')->loadCount(Task::counts()), 'all' => $task->students()->count(),
            'papers' => $papers, 'zips' => class_exists(ZipArchive::class) ? Work::parts($papers)->count() : 0, 'people' => $task->students()->with('batch')->orderBy('code')->get(['id', 'name', 'code', 'batch_id']),
            'missing' => $task->students()->whereDoesntHave('papers', fn ($q) => $q->where('task_id', $task->id))->orderBy('code')->get(['id', 'name', 'code']),
        ], $task->t('title'), [__('Assignments'), route('staff.lms.tasks')]);
    }

    /** A new one may begin as another was: "from" is its number. */
    public function edit(Request $request, ?Task $task = null): View
    {
        $from = $task ? null : Task::with('file')->find($request->integer('from'));

        return Panel::beside('staff.lms.pane-task-form', [
            'like' => $from, 'task' => $task ?? $from?->replicate(['due_on'])->fill(['is_published' => true]) ?? new Task(['rubric' => Task::rubric(), 'counts' => true, 'is_published' => true]), 'subjects' => Subject::orderBy('position')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get(),
        ], $task?->t('title') ?? __('New assignment'), [__('Assignments'), route('staff.lms.tasks')]);
    }

    public function save(Request $request, ?Task $task = null): RedirectResponse
    {
        $new = ! $task?->exists;
        // The file of the one it began as goes along, unless another is given.
        $file = $new && ! $request->hasFile('file') ? Task::find($request->integer('from'))?->file?->twin() : null;
        try {
            $task = $this->saveTask($request, $task ?? new Task(['file_id' => $file?->id]), Subject::query());
        } catch (ValidationException $e) {
            $file?->delete();
            throw $e;
        }
        Activity::log($new ? 'added' : 'changed', __('LMS assignment: :title', ['title' => $task->t('title')]));

        return redirect()->route('staff.lms.tasks')->with('ok', __('Saved.'));
    }

    /** Gives it to the trainees, or takes it back from their sight. */
    public function flip(Request $request, Task $task): RedirectResponse
    {
        $was = $task->is_published;
        $task->update(['is_published' => $request->boolean('on')]);
        if ($task->is_published && ! $was) {
            $this->tellTask($task);
        }
        Activity::log('changed', __('LMS assignment: :title', ['title' => $task->t('title')]));

        return back()->with('ok', __('Saved.'));
    }

    public function delete(Task $task): RedirectResponse
    {
        if (! $this->dropTask($task)) {
            return back()->with('notice', __('Papers have been handed in for it, so it cannot be deleted. You can hide it.'));
        }
        Activity::log('deleted', __('LMS assignment: :title', ['title' => $task->t('title')]));

        return redirect()->route('staff.lms.tasks')->with('ok', __('The assignment is deleted.'));
    }

    /** The papers in one file, each named by its roll. Many large ones come in parts. */
    public function zip(Request $request, Task $task): BinaryFileResponse
    {
        abort_unless(class_exists(ZipArchive::class), 404);
        $papers = Work::parts($task->papers()->with('student', 'files')->get())->get($request->integer('part', 1) - 1) ?? abort(404);
        // Some hosts do not let it be changed.
        function_exists('set_time_limit') && set_time_limit(300);
        $path = tempnam(sys_get_temp_dir(), 'papers');
        $zip = new ZipArchive;
        $zip->open($path, ZipArchive::OVERWRITE);
        foreach ($papers as $paper) {
            foreach ($paper->files as $i => $file) {
                $from = Storage::disk('local')->path($file->path);
                $name = preg_replace('/[\\\\\/:*?"<>|\x00-\x1F]+/u', '-', $paper->student->code.' '.$paper->student->name).($paper->files->count() > 1 ? sprintf(' %02d', $i + 1) : '').".$file->ext";
                if (is_file($from) && $zip->addFile($from, $name)) {
                    // Pictures and PDFs do not get smaller.
                    $zip->setCompressionName($name, ZipArchive::CM_STORE);
                }
            }
        }
        // Without a single file in it there is no zip.
        abort_unless($zip->count(), 404);
        abort_unless($zip->close(), 500);

        return response()->download($path, 'papers-'.$task->id.($request->has('part') ? '-'.$request->integer('part') : '').'.zip')->deleteFileAfterSend();
    }

    public function page(Paper $paper, int $file): BinaryFileResponse
    {
        return $paper->files()->findOrFail($file)->send();
    }
}
