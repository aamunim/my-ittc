<?php

namespace App\Support;

use App\Models\Learn\Attempt;
use App\Models\Learn\Batch;
use App\Models\Learn\Grade;
use App\Models\Learn\MarkChange;
use App\Models\Learn\Notice;
use App\Models\Learn\Paper;
use App\Models\Learn\Quiz;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Taught;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The in-course marks of a subject. Assignments, quizzes and Practice Teaching are counted from what is in the LMS, the rest is typed;
 * what is typed goes before what is counted. Trainees see only what was published, as it was then.
 */
class Gradebook
{
    // The parts of the total, and the most each can give until the office changes it.
    public const SPLIT = ['task' => 20, 'quiz' => 10, 'mid' => 30, 'practice' => 40];

    public static function names(?string $lang = null): array
    {
        return ['task' => __('Assignments', [], $lang), 'quiz' => __('Quizzes', [], $lang), 'mid' => __('Mid-term', [], $lang), 'practice' => __('Practice Teaching', [], $lang)];
    }

    /** The parts that count, with the most each gives: the subject's own, or the LMS's. */
    public static function split(?Subject $subject = null): array
    {
        $split = $subject?->split ?? json_decode((string) Learn::raw('split'), true) ?: self::SPLIT;

        return array_filter(array_map(intval(...), array_intersect_key($split + self::SPLIT, self::SPLIT)));
    }

    /** A split from a form, or what is wrong with it. */
    public static function readSplit(mixed $given): array|string
    {
        $split = [];
        foreach (self::SPLIT as $part => $most) {
            $value = Local::latin((string) ($given[$part] ?? ''));
            if (! preg_match('/^\d{1,3}$/', $value === '' ? $value = '0' : $value)) {
                return __('Write a whole number from 0 to 100 in each box.');
            }
            $split[$part] = (int) $value;
        }

        return array_sum($split) === 100 ? $split : __('The four parts must add up to 100. Now it is :split.', ['split' => Local::digits(array_sum($split))]);
    }

    /** Is something already typed that is more than this split allows? */
    public static function tooMuch(array $split, ?Subject $subject = null): bool
    {
        return Grade::whereNotNull('typed')->whereHas('student', fn ($q) => $q->where('is_active', true))->whereIn('subject_id', $subject ? [$subject->id] : Subject::whereNull('split')->select('id'))->pluck('typed')
            ->contains(fn ($typed) => collect($typed)->contains(fn ($mark, $part) => $mark > ($split[$part] ?? 0)));
    }

    /** The trainees of a batch who learn the subject. */
    public static function students(Subject $subject, Batch $batch): Collection
    {
        return $subject->students()->where('batch_id', $batch->id)->orderBy('code')->get();
    }

    /**
     * A row for each trainee: student, grade, parts (each a mark or null), counted, waiting (papers not yet marked), total (null while a part is empty), changed (since it was published).
     */
    public static function rows(Subject $subject, Collection $students): Collection
    {
        $split = self::split($subject);
        $grades = Grade::where('subject_id', $subject->id)->whereIn('student_id', $students->modelKeys())->get()->keyBy('student_id');
        $counted = self::counted($subject, $students);

        return $students->map(function (Student $student) use ($split, $grades, $counted) {
            $grade = $grades[$student->id] ?? null;
            [$shares, $waiting] = $counted[$student->id];
            $auto = $parts = [];
            foreach ($split as $part => $most) {
                $auto[$part] = isset($shares[$part]) ? round($shares[$part] * $most, 1) : null;
                $parts[$part] = isset($grade?->typed[$part]) ? min((float) $most, (float) $grade->typed[$part]) : $auto[$part];
            }
            $total = in_array(null, $parts, true) ? null : round(array_sum($parts), 1);
            $was = $grade?->published;
            $changed = $was && ($was['parts'] != $parts || $was['split'] != $split);

            return (object) compact('student', 'grade', 'parts', 'auto', 'waiting', 'total', 'changed');
        });
    }

    /** From the assignments and quizzes that count, and the average of the observations: [student id => [[part => share from 0 to 1], papers waiting]]. */
    private static function counted(Subject $subject, Collection $students): array
    {
        $tasks = Task::where('subject_id', $subject->id)->where('is_published', true)->where('counts', true)->with('extensions')->get();
        $quizzes = Quiz::where('subject_id', $subject->id)->where('is_published', true)->where('counts', true)->with('extensions')->withCount('questions')->get();
        Attempt::settle(Attempt::whereIn('quiz_id', $quizzes->modelKeys()));
        $papers = Paper::whereIn('task_id', $tasks->modelKeys())->whereIn('student_id', $students->modelKeys())->get(['student_id', 'task_id', 'state', 'score'])->groupBy('student_id');
        $attempts = Attempt::whereIn('quiz_id', $quizzes->modelKeys())->whereIn('student_id', $students->modelKeys())->get(['student_id', 'quiz_id', 'score', 'out_of', 'done_at'])->groupBy('student_id');
        $taught = Taught::whereIn('student_id', $students->modelKeys())->whereNotNull('score')->selectRaw('student_id, avg(score) as average')->groupBy('student_id')->pluck('average', 'student_id');
        $all = [];
        foreach ($students as $student) {
            $of = fn ($x) => $x->batch_id === null || $x->batch_id === $student->batch_id;
            $mine = ($papers[$student->id] ?? collect())->keyBy('task_id');
            $took = ($attempts[$student->id] ?? collect())->keyBy('quiz_id');
            $got = $most = ['task' => 0, 'quiz' => 0];
            $waiting = 0;
            foreach ($tasks->filter($of) as $task) {
                $paper = $mine[$task->id] ?? null;
                if ($paper && $paper->state !== 'done') {
                    $waiting++;
                } elseif ($paper || $task->lateBy($student)) {
                    // Not handed in by its last day: nothing out of its points.
                    $got['task'] += $paper->score ?? 0;
                    $most['task'] += $task->points();
                }
            }
            foreach ($quizzes->filter($of) as $quiz) {
                $try = $took[$quiz->id] ?? null;
                if ($try?->done_at || (! $try && $quiz->closesFor($student)->isPast())) {
                    $got['quiz'] += $try->score ?? 0;
                    $most['quiz'] += $try->out_of ?? $quiz->size();
                }
            }
            $all[$student->id] = [array_filter(['task' => $most['task'] ? $got['task'] / $most['task'] : null, 'quiz' => $most['quiz'] ? $got['quiz'] / $most['quiz'] : null, 'practice' => isset($taught[$student->id]) ? $taught[$student->id] / Taught::most() : null], fn ($x) => $x !== null), $waiting];
        }

        return $all;
    }

    /** Keeps what was typed: {student id: {part: mark}}. An empty box goes back to what is counted. $some: only these boxes were sent, the others stay. $who changed a mark that was there is kept. Returns the first mistake, if any. */
    public static function type(Subject $subject, Collection $students, mixed $marks, string $who, bool $some = false): ?string
    {
        $split = self::split($subject);

        return DB::transaction(function () use ($subject, $students, $marks, $who, $some, $split) {
            $grades = Grade::where('subject_id', $subject->id)->whereIn('student_id', $students->modelKeys())->lockForUpdate()->get()->keyBy('student_id');
            $clean = [];
            foreach ($students as $student) {
                if (! is_array($given = $marks[$student->id] ?? null)) {
                    continue;
                }
                $grade = $grades[$student->id] ?? null;
                foreach ($some ? array_intersect_key($split, $given) : $split as $part => $most) {
                    $mark = is_string($given[$part] ?? null) ? trim(Local::latin($given[$part])) : '';
                    if ($grade?->isLocked()) {
                        // A form sends the locked ones too, as they were.
                        if ($mark !== (string) ($grade->typed[$part] ?? '')) {
                            return __(':name: the marks are published and locked. The office can open them.', ['name' => $student->name]);
                        }

                        continue;
                    }
                    if ($mark !== '' && (! preg_match('/^\d{1,3}(\.\d)?$/', $mark) || $mark > $most)) {
                        return __(':name: :part must be from 0 to :most.', ['name' => $student->name, 'part' => self::names()[$part], 'most' => Local::digits($most)]);
                    }
                    $clean[$student->id][$part] = $mark === '' ? null : (float) $mark;
                }
            }
            $traces = [];
            foreach ($clean as $id => $typed) {
                foreach ($typed as $part => $now) {
                    $was = $grades[$id]?->typed[$part] ?? null;
                    if ($was !== null && ($now === null || (float) $was !== $now)) {
                        $traces[] = ['student_id' => $id, 'subject_id' => $subject->id, 'what' => mb_substr($subject->t('name').', '.self::names()[$part], 0, 250), 'was' => (string) $was, 'now' => $now === null ? null : (string) $now, 'who' => mb_substr($who, 0, 150), 'created_at' => now(), 'updated_at' => now()];
                    }
                }
                $typed = array_filter($typed + ($some ? $grades[$id]?->typed ?? [] : []), fn ($m) => $m !== null) ?: null;
                if ($typed || isset($grades[$id])) {
                    ($grades[$id] ?? new Grade(['subject_id' => $subject->id, 'student_id' => $id]))->fill(['typed' => $typed])->save();
                }
            }
            foreach (array_chunk($traces, 100) as $few) {
                MarkChange::insert($few);
            }

            return null;
        });
    }

    /** Opens the published marks of these trainees for a change, or locks them again. */
    public static function open(Subject $subject, Collection $students, bool $open): void
    {
        Grade::where('subject_id', $subject->id)->whereIn('student_id', $students->modelKeys())->whereNotNull('published')->update(['opened_at' => $open ? now() : null]);
    }

    /** Publishes every full row that is new or changed. A changed one leaves a trace with its reason. All are locked then. Returns how many. */
    public static function publish(Subject $subject, Collection $rows, string $who, ?string $why): int
    {
        $split = self::split($subject);
        $all = $rows->pluck('student');
        $rows = $rows->filter(fn ($row) => $row->total !== null && (! $row->grade?->published || $row->changed));
        DB::transaction(function () use ($rows, $all, $subject, $split, $who, $why) {
            foreach ($rows as $row) {
                if ($row->grade?->published) {
                    MarkChange::create(['student_id' => $row->student->id, 'what' => mb_substr($subject->t('name'), 0, 250), 'was' => $row->grade->published['total'], 'now' => $row->total, 'who' => $who, 'why' => $why]);
                }
                ($row->grade ?? new Grade(['subject_id' => $subject->id, 'student_id' => $row->student->id]))
                    ->fill(['published' => ['parts' => $row->parts, 'split' => $split, 'total' => $row->total], 'published_at' => now()])->save();
            }
            self::open($subject, $subject->newCollection($all->all()), false);
            Notice::tell('student', $rows->map(fn ($row) => $row->student->id)->values(), 'result', ['name' => $subject->names(), 'go' => ['marks']]);
        });

        return $rows->count();
    }

    /** "17.5", or a dash. */
    public static function show(float|int|null $mark): string
    {
        return $mark === null ? '–' : Local::digits(round($mark, 1));
    }
}
