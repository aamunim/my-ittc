<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A trainee's in-course marks in one subject. */
class Grade extends Model
{
    protected $table = 'learn_grades';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['typed' => 'array', 'published' => 'array', 'published_at' => 'immutable_datetime'];
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }
}
