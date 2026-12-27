<?php

namespace App\Support;

use App\Models\Learn\ClassTime;
use App\Models\Learn\Paper;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Task;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/** The figures of the LMS's first page for staff, and the classes of today. */
class Overview
{
    private const WEEKS = 6; // in the small lines

    /** In per cent, of all roll calls: this week, the week before, and each of the last weeks that had one. */
    public static function attendance(): object
    {
        $days = RollCall::marks(fn ($q) => $q->where('day', '>=', today()->subDays(7 * self::WEEKS - 1)->toDateString())->where('day', '<', today()->addDay()->toDateString()))
            ->where('state', '!=', 'v')->selectRaw("day, count(*) as n, sum(case when state = 'a' then 1 else 0 end) as absent")->groupBy('day')->get();

        return self::weeks($days->map(fn ($d) => [self::ago($d->day), $d->n - $d->absent, $d->n]));
    }

    /** In per cent, how much of the work that was due has been handed in, by the week of its last day. */
    public static function handedIn(): object
    {
        $tasks = Task::where('is_published', true)->where('due_on', '<', today()->toDateString())->where('due_on', '>=', today()->subDays(7 * self::WEEKS)->toDateString())
            ->whereHas('subject', fn ($q) => $q->where('is_published', true))->with('subject.batches', 'extensions')->get();
        $batches = Student::studying()->selectRaw('batch_id, count(*) as n')->groupBy('batch_id')->toBase()->get();
        $papers = Paper::whereIn('task_id', $tasks->modelKeys())->join('learn_students as s', 's.id', '=', 'student_id')->where('s.is_active', true)->where('s.is_finished', false)
            ->selectRaw('task_id, s.batch_id, count(*) as n')->groupBy('task_id', 's.batch_id')->toBase()->get()->groupBy('task_id');

        return self::weeks($tasks->map(function (Task $t) use ($batches, $papers) {
            $mine = fn ($row) => ($t->batch_id === null || (int) $row->batch_id === $t->batch_id) && ($t->subject->batches->isEmpty() || $t->subject->batches->contains('id', $row->batch_id))
                && ! $t->extensions->contains(fn ($e) => $e->batch_id && $e->batch_id === (int) $row->batch_id && $e->until->gte(today()));

            // The last day itself is not over, so yesterday is the first day of the latest week.
            return [self::ago($t->due_on) - 1, ($papers[$t->id] ?? collect())->filter($mine)->sum('n'), $batches->filter($mine)->sum('n')];
        }));
    }

    /**
     * The classes of today with how each stands: "state" is off, called, now, missed or later.
     *
     * @return Collection<int, ClassTime>
     */
    public static function today(): Collection
    {
        $classes = ClassTime::days(ClassTime::query(), today(), 1)->first();
        $called = RollCall::whereIn('class_id', $classes->pluck('id'))->whereDate('day', today())->pluck('class_id')->flip();

        return $classes->each(fn (ClassTime $c) => $c->setAttribute('state', self::state($c, isset($called[$c->id]))));
    }

    public static function state(ClassTime $class, bool $called): string
    {
        $stands = $class->stands(today()->toDateString());

        return match (true) {
            (bool) $class->off => 'off',
            $called => 'called',
            $stands->now => 'now',
            $stands->past => 'missed',
            default => 'later',
        };
    }

    /** What a state is called, and the colour of its label. */
    public static function label(string $state): array
    {
        return match ($state) {
            'off' => [__('Cancelled'), 'y'],
            'called' => [__('Roll called'), 'g'],
            'now' => [__('Now'), 'b'],
            'missed' => [__('No roll call yet'), 'r'],
            default => [__('Later'), ''],
        };
    }

    /** The top of a chart's scale: a round number that four equal steps divide. */
    public static function top(int $most): int
    {
        foreach ([4, 8, 20, 40, 60, 80, 100, 200, 400, 600, 800] as $top) {
            if ($most <= $top) {
                return $top;
            }
        }

        return (int) ceil($most / 1000) * 1000;
    }

    /** @param Collection<int, array{int, int, int}> $rows [days ago, those that count, all] */
    private static function weeks(Collection $rows): object
    {
        $weeks = $rows->groupBy(fn ($r) => intdiv(max(0, $r[0]), 7))->map(fn ($rows) => ($all = $rows->sum(2)) ? (int) round(100 * $rows->sum(1) / $all) : null)->filter(fn ($p) => $p !== null);

        return (object) ['now' => $weeks[0] ?? null, 'before' => $weeks[1] ?? null, 'line' => $weeks->sortKeysDesc()->values()->all()];
    }

    private static function ago(mixed $day): int
    {
        return (int) Carbon::parse($day)->startOfDay()->diffInDays(today());
    }
}
