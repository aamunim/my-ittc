<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One of those a notice was sent to. */
class PostReader extends Model
{
    public $timestamps = false;

    protected $table = 'learn_post_readers';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['read_at' => 'immutable_datetime'];
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    public function teacher(): BelongsTo
    {
        return $this->belongsTo(Teacher::class);
    }

    public static function of(Student|Teacher $who): Builder
    {
        return static::where($who->isTeacher() ? 'teacher_id' : 'student_id', $who->id);
    }
}
