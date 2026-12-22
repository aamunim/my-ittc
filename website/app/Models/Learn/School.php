<?php

namespace App\Models\Learn;

use App\Models\Bilingual;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A school where trainees do their Practice Teaching. */
class School extends Model
{
    use Bilingual;

    protected $table = 'learn_schools';

    protected $guarded = [];

    /** Who observes there. */
    public function teacher(): BelongsTo
    {
        return $this->belongsTo(Teacher::class);
    }

    public function students(): HasMany
    {
        return $this->hasMany(Student::class)->where('is_active', true)->orderBy('code');
    }
}
