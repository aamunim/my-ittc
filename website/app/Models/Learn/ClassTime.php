<?php

namespace App\Models\Learn;

use App\Support\Local;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;

/** A class in the routine: of every week, or of one day only. */
class ClassTime extends Model
{
    // The week as the college has it.
    public const WEEK = [6, 0, 1, 2, 3, 4, 5];

    protected $table = 'learn_classes';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['weekday' => 'integer', 'on_day' => 'immutable_date'];
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(Batch::class);
    }

    public function teacher(): BelongsTo
    {
        return $this->belongsTo(Teacher::class);
    }

    public function offs(): HasMany
    {
        return $this->hasMany(ClassOff::class, 'class_id')->orderBy('day');
    }

    /** The classes this one goes to: a trainee's batch, or what a teacher takes. */
    public static function of(Student|Teacher $who): Builder
    {
        return $who->isTeacher()
            ? static::where(fn ($q) => $q->where('teacher_id', $who->id)->orWhere(fn ($q) => $q->whereNull('teacher_id')->whereIn('subject_id', Subject::reaching($who)->select('id'))))
            : static::whereIn('subject_id', Subject::reaching($who)->select('id'))->where(fn ($q) => $q->whereNull('batch_id')->orWhere('batch_id', $who->batch_id));
    }

    /**
     * The classes of so many days, those called off with the reason in "off".
     *
     * @return Collection<string, Collection<int, self>> by date
     */
    public static function days(Builder $of, CarbonInterface $from, int $count): Collection
    {
        $from = CarbonImmutable::parse($from)->startOfDay();
        $all = $of->with(['subject.teachers', 'teacher', 'batch', 'offs' => fn ($q) => $q->where('day', '>=', $from->toDateString())->where('day', '<', $from->addDays($count)->toDateString())])->orderBy('starts_at')->orderBy('id')->get();

        return collect(range(0, $count - 1))->mapWithKeys(function ($i) use ($from, $all) {
            $day = $from->addDays($i);

            return [$day->toDateString() => $all->filter(fn ($c) => $c->falls($day))->map(function ($c) use ($day) {
                $one = clone $c;
                $one->off = $c->offs->first(fn ($o) => $o->day->isSameDay($day));

                return $one;
            })->values()];
        });
    }

    public function falls(CarbonInterface $day): bool
    {
        return $this->on_day ? $this->on_day->isSameDay($day) : $this->weekday === $day->dayOfWeek;
    }

    public ?ClassOff $off = null;

    /** Being held at this very moment. */
    public function isNow(): bool
    {
        $now = now()->format('H:i');

        return ! $this->off && $this->falls(today()) && $this->starts_at <= $now && $now < $this->ends_at;
    }

    /** How it stands on this day (Y-m-d): over or not, in how many minutes it starts, and whether to join it now. */
    public function stands(string $date): object
    {
        $today = today()->toDateString();
        $clock = now()->format('H:i');
        $isToday = $date === $today;
        $in = $isToday && ! $this->off && $this->starts_at > $clock ? (int) ceil(now()->diffInMinutes(today()->setTimeFromTimeString($this->starts_at))) : null;

        return (object) [
            'now' => $isToday && $this->isNow(),
            'past' => $date < $today || ($isToday && $this->ends_at <= $clock),
            'in' => $in !== null && $in <= 60 ? trans_choice('starts in :n minute|starts in :n minutes', $in, ['n' => Local::digits($in)]) : null,
            'join' => ! $this->off && $this->link && $isToday && $clock < $this->ends_at ? $this->link : null,
        ];
    }

    public static function time(string $at): string
    {
        return Local::digits(CarbonImmutable::parse($at)->format('g:i A'));
    }

    public function takenBy(): string
    {
        return $this->teacher ? $this->teacher->t('name') : $this->subject->taughtBy();
    }

    public function place(): ?string
    {
        return $this->link ? __('Online') : ($this->room ? __('Room :room', ['room' => Local::digits($this->room)]) : null);
    }
}
