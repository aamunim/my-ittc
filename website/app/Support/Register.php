<?php

namespace App\Support;

use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/** The attendance register: one subject, one batch, one month. */
class Register
{
    private const FRIDAY = 5;

    private const DAYS = ['en' => ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], 'bn' => ['রবি', 'সোম', 'মঙ্গ', 'বুধ', 'বৃহ', 'শুক্র', 'শনি']];

    /** The subjects a batch learns. */
    public static function subjects(Batch $batch): Collection
    {
        return Subject::where(fn ($q) => $q->doesntHave('batches')->orWhereHas('batches', fn ($q) => $q->whereKey($batch->id)))->orderBy('position')->orderBy('id')->get();
    }

    /** From the first roll call, or three months ago, until the next month; the latest first. @return Collection<int, CarbonImmutable> */
    public static function months(): Collection
    {
        $now = CarbonImmutable::today()->startOfMonth();
        $first = ($day = RollCall::min('day')) ? CarbonImmutable::parse($day)->startOfMonth()->min($now->subMonths(3)) : $now->subMonths(3);

        return collect(range(-1, (int) round($first->diffInMonths($now))))->map(fn ($i) => $now->subMonths($i));
    }

    /**
     * "columns": one for each class of the month, or for a day without one; each has the day, and why there is no class in "off".
     * "rows": the trainees with the state in each column, and here, late, absent, leave and percent.
     *
     * @param  bool  $fill  with the roll calls; without them it is a register to write in
     * @param  bool  $only  leaves out the days without a class
     */
    public static function of(Batch $batch, Subject $subject, CarbonImmutable $month, bool $fill, bool $only): object
    {
        $marks = $fill ? RollCall::marks(fn ($q) => $q->where('subject_id', $subject->id)->where('day', '>=', $month->toDateString())->where('day', '<', $month->addMonth()->toDateString())
            ->whereIn('x.student_id', Student::where('batch_id', $batch->id)->select('id')))->get() : collect();
        $states = $marks->groupBy('call_id')->map(fn ($of) => $of->pluck('state', 'student_id'));
        // In the order the classes were held.
        $calls = RollCall::whereKey($states->keys())->orderBy('day')->orderBy('starts_at')->orderBy('id')->get()->groupBy(fn ($c) => $c->day->toDateString());

        $columns = collect();
        foreach (ClassTime::days(ClassTime::query(), $month, $month->daysInMonth) as $date => $classes) {
            $day = CarbonImmutable::parse($date);
            // The routine of today says nothing about days before a class was put in it.
            $mine = $classes->filter(fn ($c) => $c->subject_id === $subject->id && in_array($c->batch_id, [null, $batch->id], true) && (! $fill || $c->on_day || $c->created_at?->startOfDay()->lte($day)));
            $held = $mine->reject(fn ($c) => $c->off)->count();
            if (isset($calls[$date])) {
                foreach ($calls[$date] as $call) {
                    $columns->push((object) ['day' => $day, 'call' => $call->id, 'off' => null]);
                }
            } elseif ($held) {
                for ($i = 0; $i < $held; $i++) {
                    $columns->push((object) ['day' => $day, 'call' => null, 'off' => null]);
                }
            } elseif (! $only) {
                $closed = $mine->first() ?? ($classes->isNotEmpty() && $classes->every(fn ($c) => (bool) $c->off) ? $classes->first() : null);
                $columns->push((object) ['day' => $day, 'call' => null, 'off' => $closed ? ($closed->off->why ?: __('No class')) : ($day->dayOfWeek === self::FRIDAY && $classes->isEmpty() ? __('Friday') : null)]);
            }
        }

        // Those of the batch now, and those who were in one of its classes that month.
        $people = Student::where('batch_id', $batch->id)->where(fn ($q) => $q->where(fn ($q) => $q->where('is_active', true)->where('is_finished', false))->orWhereIn('id', $marks->pluck('student_id')->unique()))->orderBy('code')->get();
        $rows = $people->map(function (Student $student) use ($columns, $states) {
            $was = $columns->map(fn ($c) => $c->call ? $states[$c->call][$student->id] ?? null : null);
            [$here, $late, $absent, $leave] = array_map(fn ($state) => $was->filter(fn ($s) => $s === $state)->count(), ['p', 'l', 'a', 'v']);
            $all = $here + $late + $absent;

            return (object) (compact('student', 'was', 'late', 'absent', 'leave') + ['here' => $here + $late, 'percent' => $all ? (int) round(100 * ($here + $late) / $all) : null]);
        });

        return (object) compact('columns', 'rows');
    }

    /** What stands in the register for a state. */
    public static function sign(?string $state): string
    {
        return match ($state) {
            'p' => '✓',
            'l' => __('L'),
            'a' => __('A'),
            'v' => __('Lv'),
            default => '',
        };
    }

    public static function weekday(CarbonImmutable $day): string
    {
        return self::DAYS[Local::bangla() ? 'bn' : 'en'][$day->dayOfWeek];
    }

    public static function month(CarbonImmutable $month): string
    {
        return trim(preg_replace('/^\S+ /u', '', Local::date($month)));
    }
}
