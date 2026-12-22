<?php

namespace App\Models\Learn;

use App\Support\Learn;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A trainee's question in a subject, seen by all who learn or teach it. */
class Question extends Model
{
    protected $table = 'learn_questions';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['is_anonymous' => 'boolean', 'is_pinned' => 'boolean'];
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    public function lesson(): BelongsTo
    {
        return $this->belongsTo(Lesson::class);
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    /** The best one first, then as they came. */
    public function answers(): HasMany
    {
        return $this->hasMany(Answer::class)->orderByDesc('is_best')->orderBy('id');
    }

    /** The trainees who ask the same. */
    public function others(): BelongsToMany
    {
        return $this->belongsToMany(Student::class, 'learn_question_student');
    }

    /** The questions of one's subjects, with all a list shows. */
    public static function of(Student|Teacher $who): Builder
    {
        return static::whereIn('subject_id', Subject::reaching($who)->select('id'))->with('subject', 'lesson', 'student', 'answers.teacher', 'answers.student')
            ->withCount(['others', 'others as mine_count' => fn ($q) => $q->whereKey($who->isTeacher() ? 0 : $who->id)]);
    }

    /** The asker's name, as this one may see it. */
    public function by(): string
    {
        $me = Learn::me();
        if (! $this->is_anonymous) {
            return $this->student->name;
        }

        // Staff only has nobody in "me".
        return match (true) {
            ! $me || $me->isTeacher() => __(':name (hidden from classmates)', ['name' => $this->student->name]),
            $me->id === $this->student_id => __('You (your name is hidden)'),
            default => __('A classmate'),
        };
    }

    /** Takes it away with the voices in its answers. */
    public function erase(): void
    {
        $voices = File::whereIn('id', $this->answers()->reorder()->whereNotNull('voice_id')->pluck('voice_id'))->get();
        $this->delete();
        $voices->each->delete();
    }
}
