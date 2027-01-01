<?php

namespace App\Support;

use App\Models\Activity;
use App\Models\Learn\ClassMove;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Holiday;
use App\Models\Learn\MeetDay;
use App\Models\Learn\Notice;
use App\Models\Learn\Phone;
use App\Models\Learn\Recording;
use App\Models\Learn\RollCall;
use App\Models\Learn\Teacher;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Moving one class of one day to another time or day. Nothing of the routine changes. The roll, the link, the recording and who stands in
 * are kept under the day on which the class is held, so they go along.
 */
class ClassMoves
{
    // A class may be moved until so many days after its own day, and so many days before it.
    public const BACK = 14;

    public const AHEAD = 60;

    public const DAYS = 14; // to choose from

    public const WHY = ['I am ill', 'Work at college', 'Trainees asked', 'Net or power'];

    /** The class that stands in the routine on this day, as it is now: where it is held, or there when its day is not decided. For a teacher only one they take. */
    public static function find(int $class, string $day, ?Teacher $who = null): ?ClassTime
    {
        $on = Calendar::day($day);
        $base = $on ? ClassTime::find($class) : null;
        $move = $base?->moves()->whereDate('day', $on)->first();
        if (! $base || (! $move && ! $base->falls($on))) {
            return null;
        }
        $at = $move?->at() ?? $on;

        return ClassTime::days($who ?? ClassTime::whereKey($class), $at, 1)->first()->first(fn ($c) => $c->id === $class && (! $move || $c->move?->is($move)));
    }

    /** Its day in the routine. */
    public static function dayOf(ClassTime $one, string $date): string
    {
        return $one->move?->day->toDateString() ?? $date;
    }

    /**
     * Which classes of these days can be moved, or moved back: "class day" of where they stand, for those not held yet as far as is known.
     *
     * @param  Collection<string, Collection<int, ClassTime>>  $days  as ClassTime::days() gives them
     * @return array<string, true>
     */
    public static function open(Collection $days): array
    {
        [$from, $to] = [today()->subDays(self::BACK)->toDateString(), today()->addDays(self::AHEAD)->toDateString()];
        $near = $days->filter(fn ($classes, $date) => $date >= $from && $date <= $to);
        $ids = $near->flatten(1)->pluck('id')->unique();
        if ($ids->isEmpty()) {
            return [];
        }
        $done = [];
        foreach ([RollCall::class, MeetDay::class, Recording::class] as $of) {
            foreach ($of::whereIn('class_id', $ids)->where('day', '>=', $near->keys()->min())->where('day', '<=', $near->keys()->max().' 23:59:59')->get(['class_id', 'day']) as $x) {
                $done["$x->class_id ".$x->day->toDateString()] = true;
            }
        }
        $open = [];
        foreach ($near as $date => $classes) {
            foreach ($classes as $c) {
                // One that is moved to another day is changed there.
                if (! isset($done["$c->id $date"]) && ! ($c->isGone() && $c->move->to_day) && self::dayOf($c, $date) >= $from) {
                    $open["$c->id $date"] = true;
                }
            }
        }

        return $open;
    }

    /** The same, said on each class itself. */
    public static function mark(Collection $days): Collection
    {
        $open = self::open($days);

        return $days->each(fn ($classes, $date) => $classes->each(fn ($c) => $c->movable = isset($open["$c->id $date"])));
    }

    public static function canMove(ClassTime $one, string $date): bool
    {
        return isset(self::open(collect([$date => collect([$one])]))["$one->id $date"]);
    }

    /** What its button says on this day. */
    public static function verb(ClassTime $one, string $date): string
    {
        return match (true) {
            $one->move && ! $one->move->to_day => __('Give it a day'),
            (bool) $one->move => __('Change'),
            $date === today()->addDay()->toDateString() => __('Take it today'),
            default => __('Move this class'),
        };
    }

    /** What the teacher is reminded of while a class has no new day. */
    public static function reminder(ClassTime $one): array
    {
        return ['kind' => 'say', 'tone' => 'y', 'title' => __(':name of :day has no day yet.', ['name' => $one->subject->t('name'), 'day' => ClassMove::dayName($one->move->day)]), 'text' => '', 'press' => __('Give it a day and time'),
            'to' => "learn/move/$one->id/".$one->move->day->toDateString()];
    }

    /** Those who come to it. */
    public static function trainees(ClassTime $class): Collection
    {
        return $class->subject->studying()->when($class->batch_id, fn ($q, $id) => $q->where('batch_id', $id))->pluck('id');
    }

    public static function length(ClassTime $one): int
    {
        return Calendar::minutes($one->ends_at) - Calendar::minutes($one->starts_at);
    }

    public static function clock(int $minutes): string
    {
        // A class ends on the day it begins.
        $minutes = min($minutes, 24 * 60 - 1);

        return sprintf('%02d:%02d', intdiv($minutes, 60), $minutes % 60);
    }

    /**
     * What else its batch, teacher or room has on the days to choose from: [day => [[from, to, words], ...]], from and to in minutes.
     *
     * @return array<string, list<array{int, int, string}>>
     */
    public static function busy(ClassTime $one, string $day, CarbonImmutable $from, int $count): array
    {
        $one->loadMissing('subject.batches');
        $busy = [];
        foreach (ClassTime::days(ClassTime::with('subject.batches'), $from, $count) as $date => $classes) {
            $busy[$date] = $classes->reject(fn ($c) => $c->off || ($c->id === $one->id && self::dayOf($c, $date) === $day))
                ->map(fn ($c) => ($whose = Calendar::shared($one, $c)) ? [Calendar::minutes($c->starts_at), Calendar::minutes($c->ends_at),
                    __(':whose has :name then, :from to :to.', ['whose' => $whose, 'name' => $c->subject->t('name'), 'from' => ClassTime::time($c->starts_at), 'to' => ClassTime::time($c->ends_at)])] : null)->filter()->values()->all();
        }

        return $busy;
    }

    /** What is in the way at this time, and the next time free after it: [words, minutes or null], or null. */
    public static function clash(array $busy, int $start, int $length): ?array
    {
        $in = fn ($at) => array_values(array_filter($busy, fn ($b) => $b[0] < $at + $length && $at < $b[1]))[0] ?? null;
        if (! $first = $in($start)) {
            return null;
        }
        $free = $start;
        while ($next = $in($free)) {
            $free = $next[1];
        }

        return [$first[2], $free + $length < 24 * 60 ? $free : null];
    }

    /** Whether one of this class is on that day already: two of them cannot be told apart. */
    public static function isTaken(ClassTime $class, CarbonImmutable $day, CarbonImmutable $to): bool
    {
        return ! $day->isSameDay($to) && ($class->falls($to) || $class->moves()->whereDate('to_day', $to)->whereDate('day', '!=', $day)->exists());
    }

    /**
     * Moves the class of this day, or changes where it is moved to. Without "to" its day is still to be told.
     *
     * @param  bool  $tell  false: it is over, and only written down where it belongs
     */
    public static function put(ClassTime $class, CarbonImmutable $day, ?CarbonImmutable $to, string $starts, string $ends, ?string $why, string $who, ?Teacher $by, bool $tell = true): ClassMove
    {
        $class = ClassTime::findOrFail($class->id);
        $move = DB::transaction(function () use ($class, $day, $to, $starts, $ends, $why, $who, $by) {
            $move = $class->moves()->whereDate('day', $day)->lockForUpdate()->first() ?? $class->moves()->make(['day' => $day->toDateString()]);
            $was = $move->at();
            $move->fill(['to_day' => $to?->toDateString(), 'starts_at' => $starts, 'ends_at' => $ends, 'why' => $why, 'who' => mb_substr($who, 0, 150), 'teacher_id' => $by?->id, 'updated_at' => now()])->save(); // the same again counts too: see ClassTime::days()
            self::carry($class, $was, $move->at());
            // Put there on purpose: it is held, also when it was called off before.
            $to && $class->offs()->whereDate('day', $to)->delete();

            return $move;
        });
        $tell && self::tell($class, $day, $to ? 'moved' : 'later', ['was' => $class->starts_at, 'to' => $to?->toDateString(), 'at' => $starts], $move->at(), $by);

        return $move;
    }

    /** As it stands in the routine again. */
    public static function back(ClassTime $class, CarbonImmutable $day, ?Teacher $by): void
    {
        $class = ClassTime::findOrFail($class->id);
        $gone = DB::transaction(function () use ($class, $day) {
            $move = $class->moves()->whereDate('day', $day)->lockForUpdate()->first();
            if ($move) {
                $move->delete();
                self::carry($class, $move->at(), $day);
            }

            return $move;
        });
        if ($gone && $day->startOfDay()->addMinutes(Calendar::minutes($class->ends_at))->isPast()) {
            // Its own time is over, and at the other it is not held any more.
            $gone->to_day?->gte(today()) ? self::tell($class, $day, 'off', ['day' => $gone->to_day->toDateString(), 'at' => $gone->starts_at], $gone->to_day, $by) : Notice::where('once', self::once($class, $day))->delete();

            return;
        }
        // It may have been called off there before it was moved.
        $off = $class->offs()->whereDate('day', $day)->exists() || (! $class->on_day && Holiday::between($day, $day)->exists());
        $gone && self::tell($class, $day, $off ? 'off' : 'unmoved', ['at' => $class->starts_at], $day, $by);
    }

    /** The link of that day and who stands in go along. */
    private static function carry(ClassTime $class, CarbonImmutable $from, CarbonImmutable $to): void
    {
        if ($from->isSameDay($to)) {
            return;
        }
        foreach ([$class->links(), $class->covers()] as $of) {
            (clone $of)->whereDate('day', $to)->delete();
            (clone $of)->whereDate('day', $from)->update(['day' => $to->toDateString()]);
        }
    }

    private static function once(ClassTime $class, CarbonImmutable $day): string
    {
        return "move-$class->id-".$day->format('ymd');
    }

    /** Tells the trainees, and its teachers but for the one who did it, and wakes their phones. What was said of it before is not true any more. */
    private static function tell(ClassTime $class, CarbonImmutable $day, string $kind, array $data, CarbonImmutable $at, ?Teacher $by): void
    {
        $once = self::once($class, $day);
        Notice::where('once', $once)->delete();
        // Over by now: there is nothing to come to any more.
        if ($at->lt(today()) && $kind !== 'later') {
            return;
        }
        $data += ['name' => $class->subject->names(), 'day' => $day->toDateString(), 'go' => ['routine', 'from' => $at->toDateString()]];
        $teachers = (($cover = $class->covers()->whereDate('day', $at)->first()) ? collect([$cover->teacher_id]) : $class->ownTeachers()->pluck('id'))->reject(fn ($id) => $id === $by?->id)->values();
        Notice::tell('student', $students = self::trainees($class), $kind, $data, $once);
        Notice::tell('teacher', $teachers, $kind, $data, $once);
        Phone::wake($students, $teachers);
    }

    /**
     * The likely new times of the class of this day, for one press: [[words, day, minutes], ...].
     *
     * @return list<array{string, CarbonImmutable, int}>
     */
    public static function quick(ClassTime $one, CarbonImmutable $day): array
    {
        [$today, $same] = [CarbonImmutable::today(), Calendar::minutes($one->usual())];
        $all = match (true) {
            $day->gt($today) => [[__('Today, tonight'), $today, 21 * 60], [__('Today, same time'), $today, $same], [__('One day earlier'), $day->subDay(), $same], [__('One day later'), $day->addDay(), $same]],
            default => [[__('Tonight'), $today, 21 * 60], [__('This morning'), $today, 9 * 60], ...$day->lt($today) ? [[__('Today, same time'), $today, $same]] : [], [__('Tomorrow, same time'), $today->addDay(), $same], [__('In two days, same time'), $today->addDays(2), $same]],
        };
        $seen = [$day->toDateString()." $same" => true];

        return array_values(array_filter($all, function ($q) use ($one, $day, &$seen) {
            $key = $q[1]->toDateString()." $q[2]";
            $good = ! isset($seen[$key]) && self::isAhead($q[1], $q[2]) && 24 * 60 > $q[2] + self::length($one) && ! self::isTaken($one, $day, $q[1]);
            $seen[$key] = true;

            return $good;
        }));
    }

    /** Whether this moment is still to come; a few minutes do not matter. */
    public static function isAhead(CarbonImmutable $day, int $minutes): bool
    {
        return $day->startOfDay()->addMinutes($minutes + 5)->isFuture();
    }

    /** Those of a month, the latest first, each with who takes it ("by") and whether it can be put back ("open"). */
    public static function month(CarbonImmutable $month): Collection
    {
        return ClassMove::whereDate('day', '>=', $month->startOfMonth())->whereDate('day', '<=', $month->endOfMonth())->with('lesson.subject.teachers', 'lesson.batch', 'lesson.teacher', 'teacher')->latest('day')->latest('id')->get()
            ->each(function (ClassMove $m) {
                $one = self::find($m->class_id, $m->day->toDateString());
                $m->setAttribute('by', $one?->takenBy() ?: $m->lesson->takenBy());
                $m->setAttribute('open', $one && self::canMove($one, $m->at()->toDateString()));
            });
    }

    /** The teachers who moved classes in this month or had some: [[teacher, classes in the routine, moved], ...], the most moved first. */
    public static function counts(CarbonImmutable $month, Collection $moves): Collection
    {
        $all = [];
        foreach (ClassTime::days(ClassTime::query(), $month->startOfMonth(), $month->daysInMonth) as $date => $classes) {
            // Each once: where it stands in the routine.
            foreach ($classes->filter(fn ($c) => self::dayOf($c, $date) === $date && ! $c->holiday) as $c) {
                foreach ($c->ownTeachers() as $t) {
                    $all[$t->id] ??= (object) ['teacher' => $t, 'classes' => 0, 'moved' => 0];
                    $all[$t->id]->classes++;
                }
            }
        }
        foreach ($moves as $m) {
            foreach ($m->teacher ? [$m->teacher] : [] as $t) {
                $all[$t->id] ??= (object) ['teacher' => $t, 'classes' => 0, 'moved' => 0];
                $all[$t->id]->moved++;
            }
        }

        return collect($all)->sortBy([['moved', 'desc'], ['classes', 'desc']])->values();
    }

    /** The office takes a move back. False: it has been held there already. */
    public static function undo(ClassMove $move): bool
    {
        $one = self::find($move->class_id, $move->day->toDateString());
        if (! $one || ! self::canMove($one, $move->at()->toDateString())) {
            return false;
        }
        self::back($one, $move->day, null);
        Activity::log('changed', __('LMS class put back: :name, :day', ['name' => $one->subject->t('name'), 'day' => Local::date($move->day)]));

        return true;
    }
}
