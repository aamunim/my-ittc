<?php

namespace App\Support;

use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/** The routine as a calendar: which classes stand side by side, and which are in each other's way. */
class Calendar
{
    /** Minutes since midnight. */
    public static function minutes(string $at): int
    {
        return (int) substr($at, 0, 2) * 60 + (int) substr($at, 3, 2);
    }

    /** The batches a class is for; none: everyone. */
    public static function batches(ClassTime $class): ?array
    {
        return $class->batch_id ? [$class->batch_id] : ($class->subject->batches->modelKeys() ?: null);
    }

    /** Gives the classes of one day a "lane" and the number of "lanes" there, so that none hides another. */
    public static function place(Collection $classes): Collection
    {
        $group = [];
        $ends = []; // of each lane
        $close = function () use (&$group, &$ends) {
            foreach ($group as $class) {
                $class->setAttribute('lanes', count($ends));
            }
            [$group, $ends] = [[], []];
        };
        foreach ($classes->sortBy('starts_at') as $class) {
            if ($ends && $class->starts_at >= max($ends)) {
                $close();
            }
            $lane = 0;
            while (isset($ends[$lane]) && $ends[$lane] > $class->starts_at) {
                $lane++;
            }
            $ends[$lane] = $class->ends_at;
            $group[] = $class->setAttribute('lane', $lane);
        }
        $close();

        return $classes;
    }

    /**
     * The pairs that need the same batch, teacher or room at one time. Both get "clash".
     *
     * @param  Collection<string, Collection<int, ClassTime>>  $days  as ClassTime::days() gives them, with subject.batches
     * @return list<object{day: string, one: ClassTime, two: ClassTime, what: string}>
     */
    public static function clashes(Collection $days): array
    {
        $found = [];
        foreach ($days as $day => $classes) {
            $held = $classes->reject(fn ($c) => $c->off)->values();
            foreach ($held as $i => $one) {
                foreach ($held->slice($i + 1) as $two) {
                    if ($one->starts_at < $two->ends_at && $two->starts_at < $one->ends_at && $what = self::shared($one, $two)) {
                        $one->setAttribute('clash', true);
                        $two->setAttribute('clash', true);
                        $found[] = (object) compact('day', 'one', 'two', 'what');
                    }
                }
            }
        }

        return $found;
    }

    /** What both need: a teacher, a batch or a room; null: nothing. */
    public static function shared(ClassTime $one, ClassTime $two): ?string
    {
        // A subject with two teachers may send either.
        $teacher = fn (ClassTime $c) => $c->takers()->count() === 1 ? $c->takers()->first() : null;
        if (($t = $teacher($one)) && $t->is($teacher($two))) {
            return $t->t('name');
        }
        [$a, $b] = [self::batches($one), self::batches($two)];
        if ($a === null && $b === null) {
            return __('all batches');
        }
        if ($both = $a === null ? $b : ($b === null ? $a : array_values(array_intersect($a, $b)))) {
            return Batch::find($both[0])->label();
        }
        $room = fn (ClassTime $c) => $c->link ? '' : mb_strtolower(trim((string) $c->room));

        return $room($one) !== '' && $room($one) === $room($two) ? $one->place() : null;
    }

    /** @return array<int, list<array{string, string, int}>> when each teacher surely has a class on a day: [teacher id => [[from, to, class id], ...]] */
    public static function busy(CarbonImmutable $day): array
    {
        $busy = [];
        foreach (ClassTime::days(ClassTime::query(), $day, 1)->first() as $class) {
            if (! $class->off && $class->takers()->count() === 1) {
                $busy[$class->takers()->first()->id][] = [$class->starts_at, $class->ends_at, $class->id];
            }
        }

        return $busy;
    }

    /** From which full hour to which the calendar goes, in minutes. */
    public static function hours(Collection $days): array
    {
        $all = $days->flatten(1);

        return [intdiv(min([540, ...$all->map(fn ($c) => self::minutes($c->starts_at))]), 60) * 60, (int) ceil(max([960, ...$all->map(fn ($c) => self::minutes($c->ends_at))]) / 60) * 60];
    }

    /** A day of the address, if it is one. */
    public static function day(mixed $day): ?CarbonImmutable
    {
        return is_string($day) && preg_match('/^(\d{4})-(\d\d)-(\d\d)$/', $day, $m) && checkdate((int) $m[2], (int) $m[3], (int) $m[1]) ? CarbonImmutable::parse($day) : null;
    }
}
