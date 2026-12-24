<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** What was changed in a roll call that was already there, for one trainee. The office says why; a teacher is not asked. */
class RollChange extends Model
{
    protected $table = 'learn_roll_changes';

    protected $guarded = [];

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }
}
