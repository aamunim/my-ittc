<?php

namespace App\Models\Learn;

use App\Models\Bilingual;
use App\Support\Learn;
use App\Support\Local;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** An assignment. */
class Task extends Model
{
    use Bilingual, TakesMoreTime;

    // What a new one is marked by, until its teacher changes it.
    public const RUBRIC = [['Content', 10], ['Presentation', 5], ['Language', 5]];

    /** The same, in the language of the one who gives the task. */
    public static function rubric(): array
    {
        return array_map(fn ($line) => [__($line[0]), $line[1]], self::RUBRIC);
    }

    protected $table = 'learn_tasks';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['due_on' => 'immutable_date', 'rubric' => 'array', 'counts' => 'boolean', 'is_published' => 'boolean'];
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(Batch::class);
    }

    public function file(): BelongsTo
    {
        return $this->belongsTo(File::class);
    }

    public function papers(): HasMany
    {
        return $this->hasMany(Paper::class);
    }

    /** What is given to a trainee, or in a teacher's subjects. */
    public static function of(Student|Teacher $who): Builder
    {
        return static::whereIn('subject_id', Subject::reaching($who)->select('id'))
            ->when(! $who->isTeacher(), fn ($q) => $q->where('is_published', true)->where(fn ($q) => $q->whereNull('batch_id')->orWhere('batch_id', $who->batch_id)));
    }

    /** With the trainee's own paper in "mine", and the last day this trainee has. */
    public static function withMine(Student $me): Builder
    {
        return self::of($me)->with(['subject', 'extensions', 'papers' => fn ($q) => $q->where('student_id', $me->id)->with('task.extensions', 'student')])
            ->afterQuery(self::whole(fn ($some) => $some->each(fn (self $task) => $task->shown('due_on', $task->dueFor($me)))));
    }

    /** The last day for this trainee, with the time given to them or their batch. */
    public function dueFor(Student $who): CarbonImmutable
    {
        return $this->moreFor($who)->pluck('until')->filter()->push($this->due_on)->max();
    }

    /** What a trainee still has to hand in, the nearest day first. */
    public static function waiting(Student $me): Builder
    {
        return self::withMine($me)->whereDoesntHave('papers', fn ($q) => $q->where('student_id', $me->id)->where('state', '!=', 'back'))
            ->when(Learn::late() === 'no', fn ($q) => $q->where(fn ($q) => $q->where('due_on', '>=', today()->toDateString())->orWhereHas('papers', fn ($q) => $q->where('student_id', $me->id))->orWhereHas('extensions', self::runs($me, today()->toDateTimeString()))))
            ->orderBy('due_on')->orderBy('id')->afterQuery(self::whole(fn ($some) => $some->sortBy('due_on')->values()));
    }

    /** For withCount: its papers, those that wait, and the marks not yet published. */
    public static function counts(): array
    {
        return ['papers', 'papers as new_count' => fn ($q) => $q->where('state', 'sent'), 'papers as draft_count' => fn ($q) => $q->where('state', 'draft')];
    }

    /** Where it stands for staff: "draft", "open", "mark" when its last day is over and papers wait, or "done". Needs counts(). */
    public function stage(): string
    {
        return match (true) {
            ! $this->is_published => 'draft',
            $this->lateBy() === 0 => 'open',
            $this->new_count + $this->draft_count > 0 => 'mark',
            default => 'done',
        };
    }

    /** For a notice: in both languages. */
    public function names(): array
    {
        return [$this->title, $this->title_en];
    }

    public function mine(): ?Paper
    {
        return $this->papers->first();
    }

    /** The active trainees it is given to. Who completed the course is one only with something handed in. */
    public function students(): Builder
    {
        return $this->subject->students()->where(fn ($q) => $q->where('is_finished', false)->orWhereIn('id', $this->papers()->select('student_id')))->when($this->batch_id, fn ($q) => $q->where('batch_id', $this->batch_id));
    }

    public function points(): int
    {
        return array_sum(array_column($this->rubric, 1));
    }

    /** How many days past its last day it is now: for all, or for this trainee. */
    public function lateBy(?Student $for = null): int
    {
        return max(0, (int) ($for ? $this->dueFor($for) : $this->due_on)->diffInDays(CarbonImmutable::today()));
    }

    /** May this trainee hand it in now? For the first time, again when it came back, or in place of what is not marked yet. */
    public function takes(?Paper $mine): bool
    {
        return match ($mine?->state) {
            null => $this->lateBy() === 0 || Learn::late() !== 'no',
            'back' => true,
            'sent' => $this->lateBy() === 0,
            default => false,
        };
    }

    /** What a trainee sees of it in a list: [word, colour]. */
    public function tag(): array
    {
        return $this->mine()?->tag() ?? ($this->takes(null) ? [__('To do'), 'y'] : [__('Not submitted'), 'r']);
    }

    /** "Educational Psychology, 2 days left": the day, or when it was handed in. */
    public function about(): string
    {
        $paper = $this->mine();

        return $this->subject->t('name').', '.($paper && $paper->state !== 'back' ? $paper->sentAt() : $this->left());
    }

    /** "Due today", "4 days left", "2 days late" */
    public function left(): string
    {
        $days = (int) CarbonImmutable::today()->diffInDays($this->due_on);
        $n = ['n' => Local::digits(abs($days))];

        return match (true) {
            $days === 0 => __('Last day today'),
            $days > 0 => trans_choice(':n day left|:n days left', $days, $n),
            Learn::late() === 'no' => __('Closed'),
            default => trans_choice(':n day late|:n days late', -$days, $n),
        };
    }
}
