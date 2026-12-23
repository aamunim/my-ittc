<?php

namespace App\Models\Learn;

use App\Models\Bilingual;
use App\Support\Local;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Quiz extends Model
{
    use Bilingual;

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

    /** With the trainee's own attempt in "attempts". */
    public static function withMine(Student $me): Builder
    {
        return self::of($me)->with(['subject', 'attempts' => fn ($q) => $q->where('student_id', $me->id)])->withCount('questions');
    }

    /** Open now, and not finished by this trainee. */
    public static function waiting(Student $me): Builder
    {
        return self::withMine($me)->where('opens_at', '<=', now())->where('closes_at', '>', now())
            ->whereDoesntHave('attempts', fn ($q) => $q->where('student_id', $me->id)->where(fn ($q) => $q->whereNotNull('done_at')->orWhere('ends_at', '<=', now())))->orderBy('closes_at')->orderBy('id');
    }

    public function names(): array
    {
        return [$this->title, $this->title_en];
    }

    /** The active trainees it is given to. */
    public function students(): Builder
    {
        return $this->subject->students()->when($this->batch_id, fn ($q) => $q->where('batch_id', $this->batch_id));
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
