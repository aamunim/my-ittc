<?php

namespace App\Models\Learn;

use App\Support\Learn;
use App\Support\Local;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A class of Practice Teaching: the trainee's plan and thoughts, and the observer's points. */
class Taught extends Model
{
    public const MOST = 10; // for each line of the observation

    protected $table = 'learn_taught';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['day' => 'immutable_date', 'points' => 'array', 'score' => 'integer', 'observed_at' => 'immutable_datetime'];
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    public function school(): BelongsTo
    {
        return $this->belongsTo(School::class);
    }

    public function teacher(): BelongsTo
    {
        return $this->belongsTo(Teacher::class);
    }

    /** What is observed, in the order of "points". */
    public static function lines(): array
    {
        return [__('Lesson plan'), __('Clear speech'), __('Use of aids'), __('Class control'), __('Checking learning')];
    }

    /** The parts of a plan the trainee writes. */
    public static function plan(): array
    {
        return ['outcomes' => __('Learning outcomes'), 'aids' => __('Teaching aids'), 'steps' => __('Steps of the class'), 'checks' => __('Checking what was learnt'), 'reflection' => __('What went well, what to change')];
    }

    public static function most(): int
    {
        return self::MOST * count(self::lines());
    }

    /** How many classes each trainee has to teach. */
    public static function goal(): int
    {
        return (int) (Learn::raw('classes') ?: 40);
    }

    /** The trainees a teacher observes. */
    public static function trainees(Teacher $teacher): Builder
    {
        return Student::where('is_active', true)->whereHas('school', fn ($q) => $q->where('teacher_id', $teacher->id));
    }

    /** "41 / 50" */
    public function outOf(): string
    {
        return Local::digits($this->score).' / '.Local::digits(self::most());
    }

    public function names(): array
    {
        return [$this->topic, null];
    }
}
