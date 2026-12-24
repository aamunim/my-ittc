<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A mark that was changed: after the trainee had seen it, or, with a subject_id, one box of the marks of that subject. */
class MarkChange extends Model
{
    protected $table = 'learn_mark_changes';

    protected $guarded = [];

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }
}
