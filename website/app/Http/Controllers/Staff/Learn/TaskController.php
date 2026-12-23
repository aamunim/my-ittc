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
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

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
        return Panel::beside('staff.lms.pane-task', [
            'task' => $task->load('subject.batches', 'subject.teachers', 'batch', 'file')->loadCount(Task::counts()), 'all' => $task->students()->count(),
            'papers' => $task->papers()->with('student.batch', 'task', 'files')->orderByRaw("state = 'sent' desc")->orderBy('sent_at')->get(),
            'missing' => $task->students()->whereDoesntHave('papers', fn ($q) => $q->where('task_id', $task->id))->orderBy('code')->get(['id', 'name', 'code']),
        ], $task->t('title'), [__('Assignments'), route('staff.lms.tasks')]);
    }

    public function edit(?Task $task = null): View
    {
        return Panel::beside('staff.lms.pane-task-form', [
            'task' => $task ?? new Task(['rubric' => Task::rubric(), 'counts' => true, 'is_published' => true]), 'subjects' => Subject::orderBy('position')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get(),
        ], $task?->t('title') ?? __('New assignment'), [__('Assignments'), route('staff.lms.tasks')]);
    }

    public function save(Request $request, ?Task $task = null): RedirectResponse
    {
        $new = ! $task?->exists;
        $task = $this->saveTask($request, $task ?? new Task, Subject::query());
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

    public function page(Paper $paper, int $file): BinaryFileResponse
    {
        return $paper->files()->findOrFail($file)->send();
    }
}
