<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Batch;
use App\Models\Learn\File;
use App\Models\Learn\Paper;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Support\Learn;
use App\Support\Local;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Assignments: a trainee hands them in, a teacher gives them and sees what came. */
class WorkController extends Controller
{
    use SavesTasks;

    // PHP takes no more files than this in one form.
    public const PAGES = 20;

    public function index(): View
    {
        $me = Learn::me();
        if ($me->isTeacher()) {
            return view('learn.teacher.work', ['tasks' => Task::of($me)->with('subject', 'batch')->withCount(Task::counts())->latest('due_on')->latest('id')->paginate(30)]);
        }

        return view('learn.work', ['waiting' => $waiting = Task::waiting($me)->get(), 'rest' => Task::withMine($me)->whereKeyNot($waiting->modelKeys())->latest('due_on')->latest('id')->paginate(30)]);
    }

    public function show(int $id): View
    {
        $me = Learn::me();
        if ($me->isTeacher()) {
            $task = Task::of($me)->with('subject.batches', 'batch')->findOrFail($id);
            $papers = $task->papers()->with('student', 'task')->withCount('files')->orderBy('sent_at')->get();

            return view('learn.teacher.task', ['task' => $task, 'papers' => $papers, 'missing' => $task->students()->whereNotIn('id', $papers->pluck('student_id'))->orderBy('code')->get(['id', 'name', 'code'])]);
        }
        $task = Task::withMine($me)->with('subject.teachers', 'file')->findOrFail($id);

        return view('learn.task', ['task' => $task, 'mine' => $task->mine()?->load('files', 'voice', 'teacher'), 'cap' => Learn::cap()]);
    }

    /** A trainee's pages. They take the place of what was handed in before. */
    public function submit(Request $request, int $id): RedirectResponse
    {
        $me = Learn::me();
        abort_if($me->shut('submit'), 403);
        $task = Task::withMine($me)->findOrFail($id);
        if (! $task->takes($task->mine())) {
            return back()->with('notice', __('This assignment is not taken any more.'));
        }
        $request->validate(['pages' => 'required|array|min:1|max:'.self::PAGES, 'pages.*' => 'file'], ['pages.*' => __('Please add your pages: at most :n files.', ['n' => Local::digits(self::PAGES)])]);
        $cap = Learn::cap();
        if (array_sum(array_map(fn ($f) => $f->getSize(), $request->file('pages'))) > $cap * 1048576) {
            throw ValidationException::withMessages(['pages' => __('The pages are too large together. At most :n MB.', ['n' => Local::digits($cap)])]);
        }
        $files = File::keepAll(array_values($request->file('pages')), ['pdf', ...File::PICTURES], 'pages');
        $late = false;
        $old = DB::transaction(function () use ($task, $me, $files, &$late) {
            // Two sends at once: the second waits here for the first.
            $paper = $task->papers()->createOrFirst(['student_id' => $me->id], ['first_at' => now(), 'sent_at' => now(), 'times' => 0]);
            $paper = Paper::lockForUpdate()->findOrFail($paper->id);
            if ($paper->times && ! $task->takes($paper)) {
                // Still "sent": the button was pressed twice, and the first one stands.
                $late = $paper->state !== 'sent';

                return $files;
            }
            $old = $paper->files()->get()->push($paper->voice)->filter()->all();
            $paper->update(['state' => 'sent', 'sent_at' => now(), 'times' => $paper->times + 1, 'marks' => null, 'pins' => null, 'comment' => null, 'voice_id' => null]);
            $paper->files()->sync(collect($files)->mapWithKeys(fn ($f, $i) => [$f->id => ['position' => $i]]));

            return $old;
        });
        foreach ($old as $file) {
            $file->delete();
        }
        // Marked while the pages were on their way.
        if ($late) {
            return redirect()->route('learn.task', $id)->with('notice', __('Your new pages were not taken: the teacher has marked your work in the meantime.'));
        }

        return redirect()->route('learn.task', $id)->with('ok', __('Your work is submitted.'));
    }

    /** The sheet given with an assignment. */
    public function file(int $id): BinaryFileResponse
    {
        return (Task::of(Learn::me())->findOrFail($id)->file ?? abort(404))->send(true);
    }

    /** A page of a paper: for its trainee, and for the subject's teachers. */
    public function page(int $id, int $file): BinaryFileResponse
    {
        return Paper::seenBy(Learn::me())->findOrFail($id)->files()->findOrFail($file)->send();
    }

    public function edit(Request $request, ?int $id = null): View|RedirectResponse
    {
        $subjects = Subject::of(Learn::me());
        $task = $id ? Task::of(Learn::me())->findOrFail($id) : new Task(['rubric' => Task::rubric(), 'counts' => true, 'is_published' => true, 'subject_id' => $request->integer('subject') ?: null]);
        if ($request->isMethod('GET')) {
            return view('learn.teacher.edit-task', ['task' => $task, 'subjects' => $subjects->with('batches')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get()]);
        }
        $this->saveTask($request, $task, $subjects);

        return redirect()->route('learn.task', $task->id)->with('ok', $id ? __('Saved.') : __('Given to the class.'));
    }

    public function delete(int $id): RedirectResponse
    {
        return $this->dropTask(Task::of(Learn::me())->findOrFail($id))
            ? redirect()->route('learn.work')->with('ok', __('The assignment is deleted.'))
            : back()->with('notice', __('Papers have come for it, so it cannot be deleted. You can hide it.'));
    }
}
