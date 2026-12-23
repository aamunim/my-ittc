<?php

namespace App\Support;

use App\Models\Learn\Answer;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Paper;
use App\Models\Learn\RollCall;
use App\Models\Learn\Taught;
use App\Models\Learn\Teacher;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** What each teacher did in a month. */
class TeacherWork
{
    /**
     * Teachers with "held" classes, "called" rolls of those, "covered" for others and "away" (others took theirs), papers "marked" in so many "days" on average,
     * "answers" given in so many "hours", classes "observed" and "files" put in the repository.
     *
     * @return Collection<int, Teacher>
     */
    public static function of(CarbonImmutable $month): Collection
    {
        [$from, $to] = [$month->startOfMonth(), $month->startOfMonth()->addMonth()];
        $days = (int) $from->diffInDays($to->min(CarbonImmutable::tomorrow()), false);
        $called = RollCall::where('day', '>=', $from->toDateString())->where('day', '<', $to->toDateString())->whereNotNull('class_id')->get(['class_id', 'day'])->mapWithKeys(fn ($r) => ["$r->class_id ".$r->day->toDateString() => true]);
        $sums = [];
        $add = function (int $id, string $what) use (&$sums) {
            $sums[$id][$what] = ($sums[$id][$what] ?? 0) + 1;
        };
        foreach ($days > 0 ? ClassTime::days(ClassTime::query(), $from, $days) : [] as $date => $classes) {
            foreach ($classes as $c) {
                $roll = isset($called["$c->id $date"]);
                // The routine of today says nothing about days before a class was put in it.
                if ($c->off || ! $c->stands($date)->past || (! $roll && ! $c->on_day && $c->created_at?->startOfDay()->gt($date))) {
                    continue;
                }
                foreach ($c->takers() as $t) {
                    $add($t->id, 'held');
                    $roll && $add($t->id, 'called');
                    $c->cover && $add($t->id, 'covered');
                }
                foreach ($c->cover ? $c->ownTeachers()->reject(fn ($t) => $t->is($c->cover->teacher)) : [] as $t) {
                    $add($t->id, 'away');
                }
            }
        }
        $in = fn ($query, string $column) => $query->where($column, '>=', $from)->where($column, '<', $to)->whereNotNull('teacher_id');
        $papers = $in(Paper::query(), 'published_at')->get(['teacher_id', 'sent_at', 'published_at'])->groupBy('teacher_id');
        $answers = $in(Answer::with('question:id,created_at'), 'created_at')->get(['question_id', 'teacher_id', 'created_at'])->groupBy('teacher_id');
        $observed = $in(Taught::query(), 'observed_at')->selectRaw('teacher_id, count(*) as n')->groupBy('teacher_id')->pluck('n', 'teacher_id');
        $files = $in(DB::table('repo_versions'), 'created_at')->selectRaw('teacher_id, count(*) as n')->groupBy('teacher_id')->pluck('n', 'teacher_id');

        return Teacher::orderByDesc('is_active')->orderBy('name')->get()->each(function (Teacher $t) use ($sums, $papers, $answers, $observed, $files) {
            [$mine, $said] = [$papers[$t->id] ?? collect(), $answers[$t->id] ?? collect()];
            $t->forceFill(($sums[$t->id] ?? []) + ['held' => 0, 'called' => 0, 'covered' => 0, 'away' => 0, 'marked' => $mine->count(), 'answers' => $said->count(), 'observed' => (int) ($observed[$t->id] ?? 0), 'files' => (int) ($files[$t->id] ?? 0),
                'days' => $mine->isEmpty() ? null : round($mine->avg(fn ($p) => max(0, $p->sent_at->diffInHours($p->published_at))) / 24, 1),
                'hours' => $said->isEmpty() ? null : (int) round($said->avg(fn ($a) => max(0, $a->question->created_at->diffInHours($a->created_at))))]);
        })->filter(fn ($t) => $t->is_active || $t->held || $t->marked || $t->answers || $t->observed)->values();
    }

    /** The columns after the name: [key => heading]. */
    public static function columns(): array
    {
        return ['held' => __('Classes'), 'called' => __('Rolls called'), 'covered' => __('For others'), 'away' => __('Taken by others'), 'marked' => __('Papers marked'), 'days' => __('Days to mark'), 'answers' => __('Answers'), 'hours' => __('Hours to answer'), 'observed' => __('Classes observed'), 'files' => __('Slides and files')];
    }
}
