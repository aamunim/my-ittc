<?php

namespace App\Models\Learn;

use App\Models\Bilingual;
use App\Support\Local;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Quiz extends Model
{
    use Bilingual, TakesMoreTime;

    protected $table = 'learn_quizzes';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['opens_at' => 'immutable_datetime', 'closes_at' => 'immutable_datetime', 'tells_now' => 'boolean', 'counts' => 'boolean', 'is_published' => 'boolean'];
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(Batch::class);
    }

    public function questions(): BelongsToMany
    {
        return $this->belongsToMany(BankQuestion::class, 'learn_quiz_bank', 'quiz_id', 'bank_id')->orderBy('learn_bank.id');
    }

    public function attempts(): HasMany
    {
        return $this->hasMany(Attempt::class);
    }

    /** What is given to a trainee, or in a teacher's subjects. */
    public static function of(Student|Teacher $who): Builder
    {
        return static::whereIn('subject_id', Subject::reaching($who)->select('id'))
            ->when(! $who->isTeacher(), fn ($q) => $q->where('is_published', true)->where(fn ($q) => $q->whereNull('batch_id')->orWhere('batch_id', $who->batch_id)));
    }

    /** With the trainee's own attempt in "attempts", and the time this trainee has. */
    public static function withMine(Student $me): Builder
    {
        return self::of($me)->with(['subject', 'extensions', 'attempts' => fn ($q) => $q->where('student_id', $me->id)])->withCount('questions')
            ->afterQuery(self::whole(fn ($some) => $some->each(fn (self $quiz) => $quiz->stretch($me))));
    }

    /** Open now, and not finished by this trainee, or to be taken again. */
    public static function waiting(Student $me): Builder
    {
        $again = fn ($q) => $q->where('student_id', $me->id)->where('again_until', '>', now());

        return self::withMine($me)->where('opens_at', '<=', now())
            ->where(fn ($q) => $q->where('closes_at', '>', now())->orWhereHas('extensions', self::runs($me, now()->addSecond()->toDateTimeString()))->orWhereHas('attempts', $again))
            ->where(fn ($q) => $q->whereDoesntHave('attempts', fn ($q) => $q->where('student_id', $me->id)->where(fn ($q) => $q->whereNotNull('done_at')->orWhere('ends_at', '<=', now())))->orWhereHas('attempts', $again))
            ->orderBy('closes_at')->orderBy('id')->afterQuery(self::whole(fn ($some) => $some->sortBy('closes_at')->values()));
    }

    /** Not over yet for someone: open or to come, with more time for some, or to be taken again. */
    public static function going(Builder $of): Builder
    {
        return $of->where(fn ($q) => $q->where('closes_at', '>', now())->orWhereHas('extensions', fn ($q) => $q->where('until', '>', now()))->orWhereHas('attempts', fn ($q) => $q->where('again_until', '>', now())));
    }

    /** When it closes for this trainee, with the time given to them or their batch. */
    public function closesFor(Student $who): CarbonImmutable
    {
        return $this->moreFor($who)->pluck('until')->filter()->push($this->closes_at)->max();
    }

    /** When the right answers may be shown: not while someone still has time. */
    public function tellsAt(): CarbonImmutable
    {
        return $this->extensions->pluck('until')->filter()->push($this->closes_at)->max();
    }

    /** Its time as this trainee has it. Their own attempt is in "attempts". */
    private function stretch(Student $me): void
    {
        $mine = $this->mine();
        $this->shown('closes_at', $mine?->mayRepeat() ? $mine->again_until->max($this->closesFor($me)) : $this->closesFor($me));
        if ($this->minutes) {
            $this->shown('minutes', $this->minutes + (int) $this->moreFor($me)->max('minutes'));
        }
    }

    /** When an attempt begun at that moment ends: after the minutes they have, but never past the quiz's own end. */
    public function endFor(Student $who, CarbonImmutable $begun): CarbonImmutable
    {
        $closes = $this->closesFor($who);

        return $this->minutes ? $begun->addMinutes($this->minutes + (int) $this->moreFor($who)->max('minutes'))->min($closes) : $closes;
    }

    /** It closes at another time now: those who are taking it end by that. */
    public function endAgain(): void
    {
        $again = PastAttempt::where('quiz_id', $this->id)->orderBy('id')->get()->keyBy('student_id');
        foreach ($this->attempts()->whereNull('done_at')->with('student')->get() as $a) {
            $past = $again->get($a->student_id);
            $ends = $this->endFor($a->student, CarbonImmutable::instance(($past ?? $a)->created_at));
            // Who takes it once more was given a time of their own: that is never made shorter.
            $ends = $past ? $ends->max($a->ends_at) : $ends->max(now());
            Attempt::whereKey($a->id)->whereNull('done_at')->update(['ends_at' => $ends]);
        }
    }

    /** How often it may be taken, for the trainee who is about to. */
    public function once(): string
    {
        return $this->mine() ? __('You may take it once more. The new result takes the place of the one you have now: :score.', ['score' => $this->mine()->outOf()]) : __('You can take it once.');
    }

    public function names(): array
    {
        return [$this->title, $this->title_en];
    }

    /** The active trainees it is given to. Who completed the course is one only if they took it. */
    public function students(): Builder
    {
        return $this->subject->students()->where(fn ($q) => $q->where('is_finished', false)->orWhereIn('id', $this->attempts()->select('student_id')))->when($this->batch_id, fn ($q) => $q->where('batch_id', $this->batch_id));
    }

    public function mine(): ?Attempt
    {
        return $this->attempts->first();
    }

    public function isOpen(): bool
    {
        return $this->opens_at->isPast() && $this->closes_at->isFuture();
    }

    /** How many questions each trainee gets. */
    public function size(): int
    {
        return min($this->draws ?: $this->questions_count, $this->questions_count);
    }

    /** What a trainee sees of it in a list: [word, colour]. */
    public function tag(): array
    {
        $mine = $this->mine();

        return match (true) {
            (bool) $mine?->mayRepeat() => [__('Take it again'), 'y'],
            (bool) $mine?->done_at => [$mine->outOf(), 'g'],
            (bool) $mine => [__('Go on'), 'y'],
            $this->isOpen() => [__('Start'), 'y'],
            $this->opens_at->isFuture() => [__('Soon'), ''],
            default => [__('Not taken'), 'r'],
        };
    }

    /** Where it stands for staff: [word, colour]. */
    public function stage(): array
    {
        return match (true) {
            ! $this->is_published => [__('Hidden'), ''],
            $this->isOpen() => [__('Open now'), 'g'],
            $this->opens_at->isFuture() => [__('Soon'), 'b'],
            default => [__('Over'), ''],
        };
    }

    /** "10 questions, 15 minutes, open until 24 December, 8:00 PM" */
    public function about(): string
    {
        return collect([
            trans_choice(':n question|:n questions', $this->size(), ['n' => Local::digits($this->size())]),
            $this->minutes ? trans_choice(':n minute|:n minutes', $this->minutes, ['n' => Local::digits($this->minutes)]) : null,
            match (true) {
                $this->closes_at->isPast() => __('closed'),
                $this->opens_at->isFuture() => __('opens :at', ['at' => self::at($this->opens_at)]),
                default => __('open until :at', ['at' => self::at($this->closes_at)]),
            },
        ])->filter()->join(', ');
    }

    public static function at($time): string
    {
        return Local::shortDate($time).', '.Local::digits($time->format('g:i A'));
    }
}
