<?php

namespace App\Support;

use App\Models\Learn\ClassMove;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Meet;
use App\Models\Learn\MeetFind;
use App\Models\Learn\Notice;
use App\Models\Learn\Teacher;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

/** Classes held in a Google Meet room made here on a day on which no class has it: the teacher forgot to say so, and is asked once which one it was. */
class MeetFinds
{
    private const LEAST = 600; // seconds; less is no class

    private const NEAR = 7; // days before and after, among which the class is looked for

    /** Looks at the rooms without a class, today and yesterday; each about once an hour. Every five minutes, from deploy/update.sh. */
    public static function due(): int
    {
        if (! Google::ready()) {
            return 0;
        }
        $from = CarbonImmutable::yesterday();
        $links = ClassTime::days(ClassTime::query(), $from, 2)->map(fn ($classes) => $classes->reject(fn ($c) => $c->off)->pluck('link')->filter()->flip());
        $n = 0;
        foreach (Meet::where('is_auto', true)->get() as $meet) {
            $days = $links->filter(fn ($has) => ! $has->has($meet->link))->keys()->diff(MeetFind::where('meet_id', $meet->id)->where('day', '>=', $from->toDateString())->get()->map(fn ($f) => $f->day->toDateString()));
            if ($days->isEmpty() || ! ($account = $meet->account()) || $account->hasEnded() || ! Cache::add("learn-find-$meet->id", 1, 3300)) {
                continue;
            }
            $n += rescue(fn () => $days->filter(fn ($day) => self::look($meet, CarbonImmutable::parse($day)))->count(), 0, fn ($e) => ! $e instanceof GoogleEnded);
        }

        return $n;
    }

    private static function look(Meet $meet, CarbonImmutable $day): bool
    {
        $account = $meet->account();
        $held = Google::meetings($account, $meet->space, $day, $day->addDay());
        // Still going on: the next time.
        if (! $held || in_array(null, array_column($held, 1), true) || array_sum(array_map(fn ($m) => $m[1] - $m[0], $held)) < self::LEAST) {
            return false;
        }
        $guests = collect(Google::guests($account, $meet->space, $day, $day->addDay(), false));
        // Alone in the room, somebody tried it out.
        if ($guests->count() < 2) {
            return false;
        }
        $at = fn (int $second) => CarbonImmutable::createFromTimestamp($second, config('app.timezone'));
        $find = MeetFind::createOrFirst(['meet_id' => $meet->id, 'day' => $day->toDateString()], ['from' => $at(min(array_column($held, 0))), 'till' => $at(max(array_column($held, 1))), 'people' => $guests->count()]);
        $class = ClassTime::with('subject')->find($meet->class_id);
        Notice::nudge('teacher', [$meet->teacher_id], 'found', ['name' => $class->subject->names(), 'day' => $day->toDateString(), 'go' => ['held', $find->id]], "found-$find->id");

        return true;
    }

    /**
     * Which classes it may have been: those with this room, near that day, whose roll nobody has called. The nearest first.
     *
     * @return Collection<int, object{class: ClassTime, day: string, title: string, sub: string}>
     */
    public static function choices(MeetFind $find): Collection
    {
        $link = $find->meet->link;
        $room = $find->meet->class_id;
        $days = ClassMoves::mark(ClassTime::days(ClassTime::query(), $find->day->subDays(self::NEAR), 2 * self::NEAR + 1));

        return $days->flatMap(fn ($classes, $date) => $classes->filter(fn ($c) => $c->movable && ($c->link === $link || $c->id === $room))->map(fn ($c) => (object) ['class' => $c, 'day' => ClassMoves::dayOf($c, $date), 'on' => $date]))
            ->reject(fn ($x) => ClassMoves::isTaken($x->class, CarbonImmutable::parse($x->day), $find->day))
            // One whose hour is over comes before one that is still to be held.
            ->sortBy(fn ($x) => [$x->on > $find->day->toDateString() ? 1 : 0, abs(CarbonImmutable::parse($x->on)->diffInDays($find->day))])->take(3)->values()
            ->map(function ($x) {
                $day = CarbonImmutable::parse($x->day);
                $x->title = __('The class of :day', ['day' => Learn::day($day)]);
                $x->sub = collect([$x->class->subject->t('name'), $x->class->batch?->label(), ClassMove::dayName($day), ClassTime::time($x->class->usual())])->filter()->join(', ');

                return $x;
            });
    }

    /** It was this class: from then on it stands at the time at which it was held, and its roll is filled in. */
    public static function wasClass(MeetFind $find, ClassTime $class, CarbonImmutable $day, string $who): void
    {
        [$from, $till] = self::hours($find);
        ClassMoves::put($class, $day, $find->day, $from, $till, null, $who, Teacher::find($find->meet->teacher_id), false);
        self::read($find, $class->id);
    }

    /** It was one more class, of that day only. */
    public static function wasExtra(MeetFind $find): ClassTime
    {
        [$from, $till] = self::hours($find);
        $of = ClassTime::findOrFail($find->meet->class_id);
        $class = ClassTime::create(['subject_id' => $of->subject_id, 'batch_id' => $of->batch_id, 'teacher_id' => $find->meet->teacher_id, 'on_day' => $find->day->toDateString(), 'starts_at' => $from, 'ends_at' => $till, 'link' => $find->meet->link]);
        self::read($find, $class->id);

        return $class;
    }

    /** When Google does not answer now, the next round reads it. */
    private static function read(MeetFind $find, int $class): void
    {
        $one = ClassTime::days(ClassTime::whereKey($class), $find->day, 1)->first()->first();
        $one && rescue(fn () => MeetRoll::read($one, $find->meet, $find->day->toDateString()), report: fn ($e) => ! $e instanceof GoogleEnded);
    }

    private static function hours(MeetFind $find): array
    {
        $end = $find->till->isSameDay($find->from) ? $find->till->addMinute()->format('H:i') : '23:59';

        return [$from = $find->from->format('H:i'), $end > $from ? $end : '23:59'];
    }
}
