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
                ->withCount(['papers', 'papers as new_count' => fn ($q) => $q->where('state', 'sent')])->latest('due_on')->latest('id')->paginate(30)->withQueryString(),
            'subjects' => Subject::orderBy('position')->get(),
        ]);
    }

    public function edit(?Task $task = null): View
    {
        return view('staff.lms.task', [
            'task' => $task ?? new Task(['rubric' => Task::RUBRIC, 'counts' => true, 'is_published' => true]), 'subjects' => Subject::orderBy('position')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get(),
            'papers' => $task?->papers()->with('student', 'task')->withCount('files')->orderBy('sent_at')->get() ?? collect(),
            'missing' => $task?->students()->whereDoesntHave('papers', fn ($q) => $q->where('task_id', $task->id))->orderBy('code')->get() ?? collect(),
        ]);
    }

    public function save(Request $request, ?Task $task = null): RedirectResponse
    {
        $new = ! $task?->exists;
        $task = $this->saveTask($request, $task ?? new Task, Subject::query());
        Activity::log($new ? 'যোগ করেছেন' : 'বদলেছেন', 'LMS অ্যাসাইনমেন্ট: '.$task->t('title'));

        return redirect()->route('staff.lms.task', $task)->with('ok', 'সেভ হয়েছে।');
    }

    public function delete(Task $task): RedirectResponse
    {
        if (! $this->dropTask($task)) {
            return back()->with('notice', 'এতে খাতা জমা পড়েছে, তাই মোছা যাবে না। চাইলে লুকিয়ে রাখুন।');
        }
        Activity::log('মুছেছেন', 'LMS অ্যাসাইনমেন্ট: '.$task->t('title'));

        return redirect()->route('staff.lms.tasks')->with('ok', 'অ্যাসাইনমেন্ট মোছা হয়েছে।');
    }

    public function page(Paper $paper, int $file): BinaryFileResponse
    {
        return $paper->files()->findOrFail($file)->send();
    }
}
