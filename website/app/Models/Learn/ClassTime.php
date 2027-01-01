<?php

namespace App\Models\Learn;

use App\Support\Google;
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

    public function covers(): HasMany
    {
        return $this->hasMany(ClassCover::class, 'class_id')->orderBy('day');
    }

    public function links(): HasMany
    {
        return $this->hasMany(ClassLink::class, 'class_id')->orderBy('day');
    }

    public function moves(): HasMany
    {
        return $this->hasMany(ClassMove::class, 'class_id')->orderBy('day');
    }

    /** The classes this one goes to: a trainee's batch, or what a teacher takes. */
    public static function of(Student|Teacher $who): Builder
    {
        return $who->isTeacher()
            ? static::where(fn ($q) => $q->where('teacher_id', $who->id)->orWhere(fn ($q) => $q->whereNull('teacher_id')->whereIn('subject_id', Subject::reaching($who)->select('id'))))
            : static::whereIn('subject_id', Subject::reaching($who)->select('id'))->where(fn ($q) => $q->whereNull('batch_id')->orWhere('batch_id', $who->batch_id));
    }

    /**
     * The classes of so many days, those called off with the reason in "off". One that is moved ("move") stands on both days: off on its own,
     * and with its new time on the other. For a teacher: what that teacher takes on each day, also in the place of another.
     *
     * @return Collection<string, Collection<int, self>> by date
     */
    public static function days(Builder|Teacher $of, CarbonInterface $from, int $count): Collection
    {
        $from = CarbonImmutable::parse($from)->startOfDay();
        $then = fn ($q) => $q->where('day', '>=', $from->toDateString())->where('day', '<', $from->addDays($count)->toDateString());
        $holidays = Holiday::between($from, $from->addDays($count - 1))->get();
        $moved = fn ($q) => $q->where($then)->orWhere(fn ($q) => $q->where('to_day', '>=', $from->toDateString())->where('to_day', '<', $from->addDays($count)->toDateString()));
        $who = $of instanceof Teacher ? $of : null;
        $of = $who ? static::where(fn ($q) => $q->whereIn('id', static::of($who)->select('id'))->orWhereHas('covers', fn ($q) => $then($q)->where('teacher_id', $who->id))) : $of;
        $all = $of->with(['subject.teachers', 'teacher', 'batch', 'moves' => fn ($q) => $q->where($moved), 'offs' => $then, 'links' => $then, 'covers' => fn ($q) => $then($q)->with('teacher')])->orderBy('starts_at')->orderBy('id')->get();

        return collect(range(0, $count - 1))->mapWithKeys(function ($i) use ($from, $all, $holidays, $who) {
            $day = $from->addDays($i);

            $holiday = $holidays->first(fn ($h) => $h->has($day));

            return [$day->toDateString() => $all->filter(fn ($c) => $c->falls($day) || $c->movedTo($day))->map(function ($c) use ($day, $holiday) {
                $one = clone $c;
                $to = $c->movedTo($day);
                $one->move = $to ?? $c->moves->first(fn ($m) => $m->leaves($day));
                if ($one->move && ! $to) {
                    $one->off = new ClassOff(['class_id' => $c->id, 'day' => $day, 'why' => $one->move->words()]);

                    return $one;
                }
                if ($to) {
                    $one->usual = $c->starts_at;
                    $one->forceFill(['starts_at' => $to->starts_at, 'ends_at' => $to->ends_at])->syncOriginalAttributes(['starts_at', 'ends_at']);
                }
                $one->off = $c->offs->first(fn ($o) => $o->day->isSameDay($day));
                $one->cover = $c->covers->first(fn ($o) => $o->day->isSameDay($day));
                if ($own = $c->links->first(fn ($o) => $o->day->isSameDay($day))) {
                    $one->setAttribute('link', $own->link)->syncOriginalAttribute('link');
                }
                // An extra class of that day was put there on purpose, and so was one moved to it when the holiday was known.
                if ($holiday && ! $c->on_day && ! $to?->updated_at->gte($holiday->created_at)) {
                    $one->holiday = $holiday;
                    $one->off ??= new ClassOff(['class_id' => $c->id, 'day' => $day, 'why' => $holiday->t('name')]);
                }

                return $one;
            })->filter(fn ($c) => ! $who || $c->isBy($who))->sortBy([['starts_at', 'asc'], ['id', 'asc']])->values()];
        });
    }

    public function falls(CarbonInterface $day): bool
    {
        return $this->on_day ? $this->on_day->isSameDay($day) : $this->weekday === $day->dayOfWeek;
    }

    /** How one of its classes came to this day; its "moves" are loaded. */
    private function movedTo(CarbonInterface $day): ?ClassMove
    {
        return $this->moves->first(fn ($m) => $m->to_day?->isSameDay($day));
    }

    /** Whether it is held on this day, unless it is called off: by the routine or moved there, and not moved away. */
    public function comesOn(CarbonInterface $day): bool
    {
        $moves = $this->moves()->where(fn ($q) => $q->whereDate('day', $day)->orWhereDate('to_day', $day))->get();

        return $moves->contains(fn ($m) => $m->to_day?->isSameDay($day)) || ($this->falls($day) && $moves->isEmpty());
    }

    public ?ClassOff $off = null;

    public ?ClassMove $move = null;

    // Whether it can be moved, or its move changed, here: see ClassMoves::mark().
    public bool $movable = false;

    // Its hour in the routine, when it is moved to this day.
    private ?string $usual = null;

    public function usual(): string
    {
        return $this->usual ?? $this->starts_at;
    }

    /** "Moved from …", when it comes from another day. */
    public function cameFrom(): ?string
    {
        return $this->usual !== null && ! $this->move->to_day->isSameDay($this->move->day) ? $this->move->from($this) : null;
    }

    /** Its hour in the routine, when it has another one on this day. */
    public function wasAt(): ?string
    {
        return $this->usual !== null && $this->usual !== $this->starts_at ? self::time($this->usual) : null;
    }

    /** Whether it is moved, and this is where it stands in the routine and not where it is held. */
    public function isGone(): bool
    {
        return $this->move && $this->usual === null;
    }

    public ?ClassCover $cover = null;

    public ?Holiday $holiday = null;

    // The day it stands for (Y-m-d), in Recording::missing().
    public ?string $on = null;

    /** Who takes it by the routine: the one named for it, or all the subject's teachers. */
    public function ownTeachers(): Collection
    {
        return $this->teacher ? $this->teacher->newCollection([$this->teacher]) : $this->subject->teachers;
    }

    /** Who takes it on this day. */
    public function takers(): Collection
    {
        return $this->cover ? $this->cover->teacher->newCollection([$this->cover->teacher]) : $this->ownTeachers();
    }

    public function isBy(Teacher $teacher): bool
    {
        return $this->takers()->contains($teacher);
    }

    /** "In place of …", when someone else takes it on this day. */
    public function insteadOf(): ?string
    {
        return $this->cover && ($own = $this->ownTeachers()->map->t('name')->join(', ')) !== '' ? __('In place of :name', ['name' => $own]) : null;
    }

    /** Being held at this very moment. */
    public function isNow(): bool
    {
        $now = now()->format('H:i');

        return ! $this->off && ($this->usual !== null ? $this->move->to_day->isToday() : $this->falls(today())) && $this->starts_at <= $now && $now < $this->ends_at;
    }

    /** After a change of its day in the routine: what was moved of the days ahead on which it does not fall any more goes, and what belongs to single days with it. */
    public function dropStray(bool $all): void
    {
        $this->moves()->whereDate('day', '>=', today())->get()->reject(fn ($m) => $this->falls($m->day))->each->delete();
        if ($all) {
            $this->offs()->get()->concat($this->covers()->get())->concat($this->links()->get())->reject(fn ($one) => $this->comesOn($one->day) || $this->falls($one->day))->each->delete();
        }
    }

    /** Gives it this link from now on, in place of those of single days ahead too. Says whether anything changed. */
    public function putLink(?string $link): bool
    {
        $gone = $this->links()->whereDate('day', '>=', today())->delete();

        return $this->update(['link' => $link]) && $this->wasChanged('link') || $gone > 0;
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

    /** Whether its teacher can still give it a link for this day (Y-m-d). */
    public function takesLink(string $date): bool
    {
        return ! $this->off && ! $this->stands($date)->past;
    }

    /** Whether its teacher can see on this day (Y-m-d) who is in it: it is held in a room made here, and has begun or soon will. */
    public function hasLive(string $date): bool
    {
        return $date === today()->toDateString() && ! $this->off && $this->link && Google::ready() && now()->addMinutes(30)->format('H:i') >= $this->starts_at && Meet::at($this->link);
    }

    public static function time(string $at): string
    {
        return Local::digits(CarbonImmutable::parse($at)->format('g:i A'));
    }

    public function takenBy(): string
    {
        return $this->takers()->map->t('name')->join(', ');
    }

    public function place(): ?string
    {
        return $this->link ? __('Online') : ($this->room ? __('Room :room', ['room' => Local::digits($this->room)]) : null);
    }
}
