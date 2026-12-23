<?php

namespace App\Support;

use App\Models\Learn\Progress;
use App\Models\Learn\Question;
use App\Models\Learn\Subject;
use Carbon\CarbonImmutable;

/** How far the trainees of a subject have come, and at which lesson they stop. */
class Stops
{
    // Whoever did nothing in the subject for so many days has stopped.
    public const DAYS = 7;

    /**
     * "lessons" that are open, in order, with "opened", "finished", "asked" and who is "here" (with "since", days without anything new, on each);
     * "all" the trainees, those who have not "begun" and those who are "done"; "worst": the lesson where the most have stopped, or null.
     */
    public static function of(Subject $subject, ?int $batch): object
    {
        $people = $subject->students()->when($batch, fn ($q) => $q->where('batch_id', $batch))->with('batch')->orderBy('code')->get();
        $lessons = $subject->lessons()->open()->with('chapter')->get()->values();
        $at = $lessons->pluck('id')->flip();
        $rows = Progress::whereIn('lesson_id', $lessons->pluck('id'))->whereIn('student_id', $people->pluck('id'))->toBase()->get(['student_id', 'lesson_id', 'opened_at', 'done_at', 'updated_at']);
        $asked = Question::whereIn('lesson_id', $lessons->pluck('id'))->selectRaw('lesson_id, count(*) as n')->groupBy('lesson_id')->pluck('n', 'lesson_id');
        $mine = $rows->groupBy('student_id');
        $here = [];
        $begun = $done = 0;
        foreach ($people as $one) {
            if (! ($his = $mine[$one->id] ?? null)) {
                continue;
            }
            $begun++;
            $finished = $his->filter(fn ($r) => $r->done_at !== null)->map(fn ($r) => $at[$r->lesson_id]);
            if ($finished->count() === $lessons->count()) {
                $done++;

                continue;
            }
            // The one after the last they finished; if that was the end, the first they left out.
            $next = $finished->isEmpty() ? $his->min(fn ($r) => $at[$r->lesson_id]) : $finished->max() + 1;
            $next = $next < $lessons->count() ? $next : collect(range(0, $lessons->count() - 1))->diff($finished)->first();
            $here[$next][] = $one->setAttribute('since', (int) CarbonImmutable::parse($his->max('updated_at'))->startOfDay()->diffInDays(today()));
        }
        $by = $rows->groupBy('lesson_id');
        foreach ($lessons as $i => $lesson) {
            $of = $by[$lesson->id] ?? collect();
            $lesson->setAttribute('opened', $of->whereNotNull('opened_at')->count())->setAttribute('finished', $of->whereNotNull('done_at')->count())->setAttribute('asked', (int) ($asked[$lesson->id] ?? 0))
                ->setAttribute('here', collect($here[$i] ?? [])->sortByDesc('since')->values());
            $lesson->setAttribute('stopped', $lesson->here->where('since', '>=', self::DAYS)->count());
        }
        $worst = $lessons->sortByDesc('stopped')->first();

        return (object) ['lessons' => $lessons, 'all' => $people->count(), 'begun' => $begun, 'done' => $done, 'worst' => $worst && $worst->stopped > 1 ? $worst : null];
    }
}
