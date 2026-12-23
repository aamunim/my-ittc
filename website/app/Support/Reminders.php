<?php

namespace App\Support;

use App\Models\Learn\Attempt;
use App\Models\Learn\Notice;
use App\Models\Learn\Paper;
use App\Models\Learn\Question;
use App\Models\Learn\Quiz;
use App\Models\Learn\Student;
use App\Models\Learn\Task;
use App\Models\Learn\Taught;
use App\Models\Learn\Teacher;
use Illuminate\Support\Collection;

/** Who is late with what, for staff to remind them with one press. */
class Reminders
{
    private const SOON = 3; // days before the last day

    private const PAST = 7; // days after it, while late work is still taken

    private const DIARY = 7; // days without a class written down

    private const PAPERS = 7; // days a paper has waited

    private const QUESTIONS = 2; // days a question has waited

    /**
     * Each with "key", "icon", "title", "about", "to" (student or teacher), "ids", "words", "kind" and "data" as Notice::tell takes them,
     * and "done" when all of them have been reminded today.
     *
     * @return Collection<int, object>
     */
    public static function all(): Collection
    {
        $rows = collect([...self::tasks(), ...self::quizzes(), ...self::diaries(), self::papers(), self::questions()])->filter(fn ($r) => $r && $r->ids->isNotEmpty())->values();
        $told = Notice::whereIn('once', $rows->map(self::once(...)))->toBase()->get(['once', 'student_id', 'teacher_id'])->groupBy('once');

        foreach ($rows as $r) {
            $r->done = $r->ids->diff(($told[self::once($r)] ?? collect())->pluck("{$r->to}_id"))->isEmpty();
        }

        return $rows;
    }

    /** Gives how many were reminded; those who already were today are left out. Null when nobody is late with it any more. */
    public static function send(string $key): ?int
    {
        $row = self::all()->firstWhere('key', $key);

        return $row ? count(Notice::nudge($row->to, $row->ids, $row->kind, $row->data, self::once($row))) : null;
    }

    private static function once(object $row): string
    {
        return "ask-$row->key-".today()->format('ymd');
    }

    private static function row(string $key, string $icon, string $title, array $about, string $to, Collection $ids, string $words, string $kind, array $data): object
    {
        return (object) ['key' => $key, 'icon' => $icon, 'title' => $title, 'about' => collect($about)->filter()->join(', '), 'to' => $to, 'ids' => $ids->unique()->values(), 'words' => $words, 'kind' => $kind, 'data' => $data];
    }

    private static function tasks(): Collection
    {
        [$from, $to] = [Learn::late() === 'no' ? today() : today()->subDays(self::PAST), today()->addDays(self::SOON)];

        return Task::where('is_published', true)->where(fn ($q) => $q->whereBetween('due_on', [$from->toDateString(), $to->toDateString()])->orWhereHas('extensions', fn ($q) => $q->whereBetween('until', [$from, $to])))->whereHas('subject', fn ($q) => $q->where('is_published', true))
            ->with('subject.batches', 'batch', 'extensions')->orderBy('due_on')->orderBy('id')->get()
            ->map(function (Task $t) use ($from, $to) {
                // One whose paper was sent back has it to do again.
                $ids = $t->students()->whereDoesntHave('papers', fn ($q) => $q->where('task_id', $t->id)->where('state', '!=', 'back'))->get(['id', 'batch_id'])->filter(fn (Student $s) => $t->dueFor($s)->between($from, $to))->pluck('id');

                return self::row("task-$t->id", 'pen', $t->t('title'), [$t->batch?->label() ?? $t->subject->t('name'), $t->due_on->between($from, $to) ? $t->left() : __('More time was given')], 'student', $ids, trans_choice('trainee has not handed it in|trainees have not handed it in', $ids->count()), 'undone', ['name' => $t->names(), 'go' => ['task', $t->id]]);
            });
    }

    private static function quizzes(): Collection
    {
        $to = today()->addDays(self::SOON)->endOfDay();

        return Quiz::where('is_published', true)->where('opens_at', '<=', now())->where(fn ($q) => $q->whereBetween('closes_at', [now(), $to])->orWhereHas('extensions', fn ($q) => $q->whereBetween('until', [now(), $to])))->whereHas('subject', fn ($q) => $q->where('is_published', true))
            ->with('subject.batches', 'batch', 'extensions')->withCount('questions')->orderBy('closes_at')->orderBy('id')->get()
            ->map(function (Quiz $z) use ($to) {
                $ids = $z->students()->whereNotIn('id', Attempt::where('quiz_id', $z->id)->where(fn ($q) => $q->whereNotNull('done_at')->orWhere('ends_at', '<=', now()))->select('student_id'))->get(['id', 'batch_id'])->filter(fn (Student $s) => $z->closesFor($s)->between(now(), $to))->pluck('id');

                return self::row("quiz-$z->id", 'quiz', $z->t('title'), [$z->batch?->label() ?? $z->subject->t('name'), $z->closes_at->between(now(), $to) ? __('open until :at', ['at' => Quiz::at($z->closes_at)]) : __('More time was given')], 'student', $ids, trans_choice('trainee has not taken it|trainees have not taken it', $ids->count()), 'untaken', ['name' => $z->names(), 'go' => ['quiz', $z->id]]);
            });
    }

    /** Those who have a school, and more classes to teach. */
    private static function diaries(): Collection
    {
        return Student::where('is_active', true)->whereNotNull('school_id')->has('taught', '<', Taught::goal())->whereDoesntHave('taught', fn ($q) => $q->where('day', '>', today()->subDays(self::DIARY)->toDateString()))
            ->with('batch')->get(['id', 'batch_id'])->groupBy('batch_id')
            ->map(fn ($some, $batch) => self::row('diary-'.(int) $batch, 'school', __('Practice Teaching diary'), [$some[0]->batch?->label(), __('no class written for :n days', ['n' => Local::digits(self::DIARY)])], 'student', $some->pluck('id'), trans_choice('trainee|trainees', $some->count()), 'diary', ['go' => ['teaching', null]]))->values();
    }

    private static function papers(): object
    {
        $papers = Paper::where('state', 'sent')->where('sent_at', '<', now()->subDays(self::PAPERS))->with('task.subject.teachers')->get(['id', 'task_id']);
        $teachers = self::teachers($papers->map(fn ($p) => $p->task->subject));

        return self::row('papers', 'mark', __('Papers waiting over :n days', ['n' => Local::digits(self::PAPERS)]), [$teachers->map->t('name')->join(', '), trans_choice(':n paper|:n papers', $papers->count(), ['n' => Local::digits($papers->count())])], 'teacher', $teachers->pluck('id'), trans_choice('teacher|teachers', $teachers->count()), 'unmarked', ['go' => ['work', null]]);
    }

    private static function questions(): object
    {
        $questions = Question::doesntHave('answers')->where('created_at', '<', now()->subDays(self::QUESTIONS))->with('subject.teachers')->oldest()->get(['id', 'subject_id', 'created_at']);
        $teachers = self::teachers($questions->map(fn ($q) => $q->subject));
        $days = (int) $questions->first()?->created_at->diffInDays(now());

        return self::row('questions', 'chat', __('Questions without an answer'), [$teachers->map->t('name')->join(', '), trans_choice('the oldest :n day|the oldest :n days', $days, ['n' => Local::digits($days)])], 'teacher', $teachers->pluck('id'), trans_choice('teacher|teachers', $teachers->count()), 'unanswered', ['go' => ['questions', null]]);
    }

    /** @return Collection<int, Teacher> */
    private static function teachers(Collection $subjects): Collection
    {
        return $subjects->unique('id')->flatMap->teachers->where('is_active', true)->unique('id')->values();
    }
}
