<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\File;
use App\Models\Learn\Notice;
use App\Models\Learn\Paper;
use App\Models\Learn\Task;
use App\Support\Learn;
use App\Support\Local;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Marking: a teacher marks a paper, sends it back, and publishes the marks. */
class MarkController extends Controller
{
    public function show(int $id): View
    {
        $paper = $this->paper($id)->load('files', 'student', 'task.subject', 'voice');

        return view('learn.teacher.paper', ['paper' => $paper, 'left' => $this->next($paper->task_id)->whereKeyNot($id)->count()]);
    }

    public function save(Request $request, int $id): RedirectResponse
    {
        $paper = $this->paper($id)->load('task');
        $rubric = $paper->task->rubric;
        $back = $request->input('do') === 'back';
        $data = $request->validate([
            'sent' => 'required|integer', 'pins' => 'nullable|json|max:60000', 'comment' => [$back ? 'required' : 'nullable', 'string', 'max:5000'], 'voice' => 'nullable|file',
            'marks' => 'array',
        ], ['comment.required' => __('Please write what is to be done again.')]);
        if ($paper->sent_at->timestamp !== (int) $data['sent'] || $paper->state === 'back') {
            return redirect()->route('learn.paper', $id)->with('notice', __('The trainee has sent new pages meanwhile. Please look again.'));
        }
        $marks = [];
        foreach ($rubric as $i => [$what, $points]) {
            $mark = Local::latin((string) ($data['marks'][$i] ?? ''));
            if (is_numeric($mark) && $mark >= 0 && $mark <= $points) {
                $marks[] = round($mark * 2) / 2;
            } elseif (! $back) {
                throw ValidationException::withMessages(["marks.$i" => __('Please give a mark for ":what", from 0 to :points.', ['what' => $what, 'points' => Local::digits($points)])]);
            }
        }
        $old = null;
        if ($request->hasFile('voice')) {
            $voice = File::keep($request->file('voice'), File::SOUNDS, 'voice', 10)->id;
        }
        if (isset($voice) || $request->boolean('no_voice')) {
            $old = $paper->voice;
            $paper->voice_id = $voice ?? null;
        }
        $wasDone = $paper->state === 'done';
        $paper->score($back ? null : $marks, Learn::me()->name);
        $paper->fill([
            'state' => $back ? 'back' : ($wasDone ? 'done' : 'draft'), 'teacher_id' => Learn::me()->id, 'comment' => $data['comment'] ?? null, 'pins' => $this->pins($data['pins'] ?? null, $paper->files()->pluck('learn_files.id')->all()),
        ])->save();
        $old?->delete();
        if ($back) {
            Notice::tell('student', [$paper->student_id], 'back', ['name' => $paper->task->names(), 'go' => ['task', $paper->task_id]]);
        }
        if ($wasDone && ! $back) {
            return redirect()->route('learn.task', $paper->task_id)->with('ok', __('The mark is changed.'));
        }
        $next = $this->next($paper->task_id)->first();

        return ($next ? redirect()->route('learn.paper', $next->id) : redirect()->route('learn.task', $paper->task_id))
            ->with('ok', $back ? __('The paper went back to the trainee.') : __('Saved. The trainee sees the mark when you publish it.'));
    }

    /** Shows the trainees every mark of an assignment that is ready. */
    public function publish(int $id): RedirectResponse
    {
        $task = Task::of(Learn::me())->findOrFail($id);
        $ready = $task->papers()->where('state', 'draft')->pluck('student_id', 'id');
        $count = $task->papers()->whereKey($ready->keys())->where('state', 'draft')->update(['state' => 'done', 'published_at' => now()]);
        Notice::tell('student', $ready, 'marks', ['name' => $task->names(), 'go' => ['task', $id]]);

        return redirect()->route('learn.task', $id)->with('ok', trans_choice(':n mark published.|:n marks published.', $count, ['n' => Local::digits($count)]));
    }

    public function voice(int $id): BinaryFileResponse
    {
        $me = Learn::me();
        $paper = Paper::seenBy($me)->findOrFail($id);
        abort_unless($me->isTeacher() || $paper->isShown(), 404);

        return ($paper->voice ?? abort(404))->send();
    }

    private function paper(int $id): Paper
    {
        return Paper::seenBy(Learn::me())->findOrFail($id);
    }

    /** The papers of an assignment that wait, the oldest first. */
    private function next(int $task)
    {
        return Paper::where('task_id', $task)->where('state', 'sent')->orderBy('sent_at')->orderBy('id');
    }

    /** The marks put on the pages, those that make sense. */
    private function pins(?string $json, array $files): array
    {
        return collect(json_decode((string) $json, true) ?: [])->filter(fn ($p) => is_array($p) && in_array($p['f'] ?? null, $files, true) && in_array($p['k'] ?? null, ['ok', 'no', 'c'], true)
            && is_numeric($p['x'] ?? null) && is_numeric($p['y'] ?? null) && $p['x'] >= 0 && $p['x'] <= 1 && $p['y'] >= 0 && $p['y'] <= 1)
            ->take(300)->map(fn ($p) => ['f' => $p['f'], 'p' => max(0, (int) ($p['p'] ?? 0)), 'x' => round($p['x'], 4), 'y' => round($p['y'], 4), 'k' => $p['k'], 't' => $p['k'] === 'c' ? mb_substr((string) (is_string($p['t'] ?? null) ? $p['t'] : ''), 0, 200) : ''])
            ->reject(fn ($p) => $p['k'] === 'c' && trim($p['t']) === '')->values()->all();
    }
}
