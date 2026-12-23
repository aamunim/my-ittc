<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\SavesTasks;
use App\Models\Activity;
use App\Models\Learn\Attempt;
use App\Models\Learn\Extension;
use App\Models\Learn\Notice;
use App\Models\Learn\Quiz;
use App\Models\Learn\Task;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** More time for a trainee or a batch, and a quiz to be taken once more. */
class ChanceController extends Controller
{
    use SavesTasks;

    public function task(Request $request, Task $task): RedirectResponse
    {
        $data = $request->validate(['for' => 'required|string', 'until' => 'required|date_format:Y-m-d', 'why' => 'nullable|string|max:300'], self::words());
        $until = CarbonImmutable::parse($data['until']);
        if ($until->lte($task->due_on)) {
            throw ValidationException::withMessages(['until' => __('Give a day after the last day of all.')]);
        }
        $more = $this->give($task, $data['for'], ['until' => $until, 'why' => $data['why'] ?? null]);
        $this->scoreAgain($task);
        $ids = $this->reach($more, $task)->whereDoesntHave('papers', fn ($q) => $q->where('task_id', $task->id)->where('state', '!=', 'back'))->pluck('id');
        if ($until->gte(today())) {
            $this->tell($task, $ids, 'more', 'task', $until);
        }
        Activity::log('added', __('LMS more time: :title', ['title' => $task->t('title')]));

        return back()->with('ok', __('More time is given.'));
    }

    public function quiz(Request $request, Quiz $quiz): RedirectResponse
    {
        $data = $request->validate(['for' => 'required|string', 'until' => 'nullable|required_without:minutes|date_format:Y-m-d\TH:i|after:now', 'minutes' => 'nullable|integer|between:1,300', 'why' => 'nullable|string|max:300'],
            ['until.required_without' => __('Say until when, or how many minutes more.'), 'until.after' => __('That time has already gone by.')] + self::words());
        $until = isset($data['until']) ? CarbonImmutable::parse($data['until']) : null;
        if ($until?->lte($quiz->closes_at)) {
            throw ValidationException::withMessages(['until' => __('Give a time after the quiz closes for all.')]);
        }
        if (! $until && ! $quiz->minutes) {
            throw ValidationException::withMessages(['minutes' => __('This quiz has no limit in minutes. Say until when.')]);
        }
        if (! $until && $quiz->closes_at->isPast()) {
            throw ValidationException::withMessages(['until' => __('The quiz has closed. Say until when it is open for them.')]);
        }
        $more = $this->give($quiz, $data['for'], ['until' => $until, 'minutes' => $quiz->minutes ? $data['minutes'] ?? null : null, 'why' => $data['why'] ?? null]);
        $this->tell($quiz, $this->reach($more, $quiz)->whereNotIn('id', $quiz->attempts()->select('student_id'))->pluck('id'), 'more', 'quiz', $until);
        Activity::log('added', __('LMS more time: :title', ['title' => $quiz->t('title')]));

        return back()->with('ok', __('More time is given.'));
    }

    public function delete(Extension $extension): RedirectResponse
    {
        $of = $extension->task ?? $extension->quiz;
        $extension->delete();
        if ($of instanceof Task) {
            $this->scoreAgain($of);
        }
        Activity::log('deleted', __('LMS more time: :title', ['title' => $of->t('title')]));

        return back()->with('ok', __('The time given is taken back.'));
    }

    /** One who has taken a quiz may take it once more. What they have stays until they begin. */
    public function again(Request $request, Quiz $quiz): RedirectResponse
    {
        $data = $request->validate(['attempt' => 'required|integer', 'again_until' => 'required|date_format:Y-m-d\TH:i|after:now'], ['attempt.*' => __('Choose the trainee.'), 'again_until.after' => __('That time has already gone by.'), 'again_until.*' => __('Say until when.')]);
        $attempt = $quiz->attempts()->whereNotNull('done_at')->findOrFail($data['attempt']);
        $until = CarbonImmutable::parse($data['again_until']);
        // Not where they began again meanwhile.
        Attempt::whereKey($attempt->id)->whereNotNull('done_at')->update(['again_until' => $until]);
        $this->tell($quiz, [$attempt->student_id], 'again', 'quiz', $until);
        Activity::log('added', __('LMS quiz to be taken again: :title, roll :code', ['title' => $quiz->t('title'), 'code' => $attempt->student->code]));

        return back()->with('ok', __(':name may take the quiz once more.', ['name' => $attempt->student->name]));
    }

    public function noMore(Attempt $attempt): RedirectResponse
    {
        abort_unless($attempt->quiz_id, 404);
        $attempt->update(['again_until' => null]);
        Activity::log('deleted', __('LMS quiz to be taken again: :title, roll :code', ['title' => $attempt->quiz->t('title'), 'code' => $attempt->student->code]));

        return back()->with('ok', __('The result stays as it is.'));
    }

    /** One for each trainee or batch: a second takes the place of the first. */
    private function give(Task|Quiz $of, string $for, array $what): Extension
    {
        $of->load('subject.batches');
        [$kind, $id] = [$for[0] ?? '', (int) substr($for, 1)];
        $known = match ($kind) {
            's' => $of->students()->whereKey($id)->exists(),
            'b' => $of->students()->where('batch_id', $id)->exists(),
            default => false,
        };
        if (! $known) {
            throw ValidationException::withMessages(['for' => __('Choose who gets it.')]);
        }
        if ($of instanceof Quiz && $kind === 's' && $of->attempts()->where('student_id', $id)->exists()) {
            throw ValidationException::withMessages(['for' => __('This trainee has begun the quiz already.')]);
        }

        return $of->extensions()->updateOrCreate([$kind === 's' ? 'student_id' : 'batch_id' => $id], $what + ['who' => mb_substr(session('staff.name'), 0, 150)]);
    }

    /** The trainees who have it now. */
    private function reach(Extension $more, Task|Quiz $of)
    {
        return $of->students()->when($more->student_id, fn ($q) => $q->whereKey($more->student_id), fn ($q) => $q->where('batch_id', $more->batch_id));
    }

    private function tell(Task|Quiz $of, iterable $ids, string $kind, string $page, ?CarbonImmutable $until): void
    {
        if ($of->is_published) {
            Notice::tell('student', $ids, $kind, ['name' => $of->names(), 'go' => [$page, $of->id]] + ($until ? ['day' => $until->toDateTimeString()] : []));
        }
    }

    private static function words(): array
    {
        return ['for.*' => __('Choose who gets it.'), 'until.*' => __('Say until when.')];
    }
}
