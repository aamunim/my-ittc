<?php

namespace App\Models\Learn;

use App\Support\Local;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** More time for one trainee or one batch, for an assignment or a quiz. */
class Extension extends Model
{
    protected $table = 'learn_extensions';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['until' => 'immutable_datetime'];
    }

    public function task(): BelongsTo
    {
        return $this->belongsTo(Task::class);
    }

    public function quiz(): BelongsTo
    {
        return $this->belongsTo(Quiz::class);
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    public function batch(): BelongsTo
    {
        return $this->belongsTo(Batch::class);
    }

    public function isFor(Student $who): bool
    {
        return $this->student_id ? $this->student_id === $who->id : $this->batch_id === $who->batch_id;
    }

    /** "until 5 January, 8:00 PM, 10 minutes more" */
    public function gives(): string
    {
        return collect([
            $this->until ? __('until :at', ['at' => $this->task_id ? Local::date($this->until) : Quiz::at($this->until)]) : null,
            $this->minutes ? trans_choice(':n minute more|:n minutes more', $this->minutes, ['n' => Local::digits($this->minutes)]) : null,
        ])->filter()->join(', ');
    }
}
