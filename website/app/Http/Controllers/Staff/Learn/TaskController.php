<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\SavesTasks;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\Paper;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** All assignments, and the papers that came for them. */
class TaskController extends Controller
{
    use SavesTasks;

    public function index(Request $request): View
    {
        return view('staff.lms.tasks', [
            'tasks' => Task::with('subject.teachers', 'batch')->when($request->integer('subject'), fn ($q, $id) => $q->where('subject_id', $id))
                ->withCount(Task::counts())->latest('due_on')->latest('id')->paginate(30)->withQueryString(),
            'subjects' => Subject::orderBy('position')->get(),
        ]);
    }

    public function edit(?Task $task = null): View
    {
        return view('staff.lms.task', [
            'task' => $task ?? new Task(['rubric' => Task::rubric(), 'counts' => true, 'is_published' => true]), 'subjects' => Subject::orderBy('position')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get(),
            'papers' => $task?->papers()->with('student', 'task')->withCount('files')->orderBy('sent_at')->get() ?? collect(),
            'missing' => $task?->students()->whereDoesntHave('papers', fn ($q) => $q->where('task_id', $task->id))->orderBy('code')->get() ?? collect(),
        ]);
    }

    public function save(Request $request, ?Task $task = null): RedirectResponse
    {
        $new = ! $task?->exists;
        $task = $this->saveTask($request, $task ?? new Task, Subject::query());
        Activity::log($new ? 'added' : 'changed', __('LMS assignment: :title', ['title' => $task->t('title')]));

        return redirect()->route('staff.lms.task', $task)->with('ok', __('Saved.'));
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
