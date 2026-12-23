<?php

namespace App\Models\Learn;

use App\Support\Learn;
use App\Support\Local;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/** What a trainee handed in for an assignment. */
class Paper extends Model
{
    protected $table = 'learn_papers';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['sent_at' => 'immutable_datetime', 'first_at' => 'immutable_datetime', 'times' => 'integer', 'marks' => 'array', 'pins' => 'array', 'cut' => 'integer', 'score' => 'float', 'published_at' => 'immutable_datetime'];
    }

    public function task(): BelongsTo
    {
        return $this->belongsTo(Task::class);
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    public function files(): BelongsToMany
    {
        return $this->belongsToMany(File::class, 'learn_paper_file')->orderBy('position');
    }

    public function voice(): BelongsTo
    {
        return $this->belongsTo(File::class, 'voice_id');
    }

    public function teacher(): BelongsTo
    {
        return $this->belongsTo(Teacher::class);
    }

    /** The trainee's own, or those of a teacher's subjects. */
    public static function seenBy(Student|Teacher $who): Builder
    {
        return static::whereIn('task_id', Task::of($who)->select('id'))->when(! $who->isTeacher(), fn ($q) => $q->where('student_id', $who->id));
    }

    /** May the trainee see what the teacher did with it? */
    public function isShown(): bool
    {
        return $this->state === 'back' || ($this->state === 'done' && ! $this->student->shut('result'));
    }

    /** "17.5 / 20" */
    public function outOf(): string
    {
        return Local::digits($this->score).' / '.Local::digits($this->task->points());
    }

    /** The receipt's number. */
    public function number(): string
    {
        return 'LMS-'.$this->created_at->format('y').'-'.str_pad($this->id, 4, '0', STR_PAD_LEFT);
    }

    /** What the trainee sees of it: [word, colour]. */
    public function tag(): array
    {
        return match ($this->state) {
            'back' => [__('Do it again'), 'r'],
            'done' => $this->student->shut('result') ? [__('Marked'), 'g'] : [$this->outOf(), 'g'],
            default => [__('Submitted'), 'b'],
        };
    }

    /** What the teacher sees of it. */
    public function mark(): array
    {
        return match ($this->state) {
            'back' => [__('Sent back'), 'r'],
            'draft' => [__('Draft'), 'b'],
            'done' => [__('Published'), 'g'],
            default => [__('To mark'), 'y'],
        };
    }

    public function sentAt(): string
    {
        return Local::shortDate($this->sent_at).', '.Local::digits($this->sent_at->format('g:i A'));
    }

    /** By how many days it came late, the first time: doing it again costs nothing more. */
    public function lateDays(): int
    {
        return max(0, (int) $this->task->dueFor($this->student)->diffInDays($this->first_at->startOfDay()));
    }

    /** How much is cut for being late, in percent, as the rule and the last day are now. */
    public function cutNow(): int
    {
        return Learn::late() === 'cut' ? min(100, Learn::CUT * $this->lateDays()) : 0;
    }

    /** Gives it these marks. A mark the trainee had seen leaves a trace when it changes. */
    public function score(?array $marks, string $who): void
    {
        $was = $this->state === 'done' ? $this->score : null;
        $this->marks = $marks;
        $this->cut = $marks === null ? 0 : $this->cutNow();
        $this->score = $marks === null ? null : round(array_sum($marks) * (100 - $this->cut) / 100, 1);
        if ($was !== null && $was !== $this->score) {
            MarkChange::create(['student_id' => $this->student_id, 'what' => mb_substr($this->task->t('title'), 0, 250), 'was' => $was, 'now' => $this->score, 'who' => $who]);
        }
    }

    public function late(): ?string
    {
        return ($days = $this->lateDays()) ? trans_choice(':n day late|:n days late', $days, ['n' => Local::digits($days)]) : null;
    }

    /** Takes it away with its files. */
    public function erase(): void
    {
        $files = $this->files()->get()->push($this->voice)->filter();
        $this->delete();
        $files->each->delete();
    }
}
