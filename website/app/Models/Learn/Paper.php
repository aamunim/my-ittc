<?php

namespace App\Models\Learn;

use App\Support\Local;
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
        return ['sent_at' => 'immutable_datetime', 'first_at' => 'immutable_datetime', 'times' => 'integer'];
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
            default => [__('Submitted'), 'b'],
        };
    }

    /** What the teacher sees of it. */
    public function mark(): array
    {
        return match ($this->state) {
            'back' => [__('Sent back'), 'r'],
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
        return max(0, (int) $this->task->due_on->diffInDays($this->first_at->startOfDay()));
    }

    public function late(): ?string
    {
        return ($days = $this->lateDays()) ? trans_choice(':n day late|:n days late', $days, ['n' => Local::digits($days)]) : null;
    }

    /** Takes it away with its files. */
    public function erase(): void
    {
        $files = $this->files()->get();
        $this->delete();
        $files->each->delete();
    }
}
