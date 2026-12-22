<?php

namespace App\Models\Learn;

use App\Models\Bilingual;
use App\Support\Local;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;
use Illuminate\Support\Collection;

class Subject extends Model
{
    use Bilingual;

    protected $table = 'learn_subjects';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['is_published' => 'boolean', 'position' => 'integer', 'split' => 'array'];
    }

    public function batches(): BelongsToMany
    {
        return $this->belongsToMany(Batch::class, 'learn_subject_batch');
    }

    public function teachers(): BelongsToMany
    {
        return $this->belongsToMany(Teacher::class, 'learn_subject_teacher');
    }

    public function chapters(): HasMany
    {
        return $this->hasMany(Chapter::class)->orderBy('position')->orderBy('id');
    }

    public function lessons(): HasManyThrough
    {
        return $this->hasManyThrough(Lesson::class, Chapter::class)->orderBy('learn_chapters.position')->orderBy('learn_chapters.id')->orderBy('learn_lessons.position')->orderBy('learn_lessons.id');
    }

    public function bank(): HasMany
    {
        return $this->hasMany(BankQuestion::class);
    }

    public function materials(): HasMany
    {
        return $this->hasMany(Material::class);
    }

    /** The subjects this one learns or teaches. */
    public static function of(Student|Teacher $who): Builder
    {
        return self::reaching($who)->orderBy('position')->orderBy('id');
    }

    public static function reaching(Student|Teacher $who): Builder
    {
        return $who->isTeacher()
            ? static::whereHas('teachers', fn ($q) => $q->whereKey($who->id))
            : static::where('is_published', true)->where(fn ($q) => $q->doesntHave('batches')->orWhereHas('batches', fn ($q) => $q->whereKey($who->batch_id)));
    }

    /** The active trainees who learn it. */
    public function students(): Builder
    {
        $batches = $this->batches->modelKeys();

        return Student::where('is_active', true)->when($batches, fn ($q) => $q->whereIn('batch_id', $batches));
    }

    /** For a notice: in both languages. */
    public function names(): array
    {
        return [$this->name, $this->name_en];
    }

    public function taughtBy(): string
    {
        return $this->teachers->map->t('name')->join(', ');
    }

    /** How much of each subject the trainee has finished: [subject id => percent]. */
    public static function progress(Student $student, Collection $subjects): Collection
    {
        $open = Lesson::open()->join('learn_chapters', 'learn_chapters.id', '=', 'learn_lessons.chapter_id')->whereIn('learn_chapters.subject_id', $subjects->modelKeys());
        $all = (clone $open)->selectRaw('learn_chapters.subject_id, count(*) as n')->groupBy('learn_chapters.subject_id')->pluck('n', 'subject_id');
        $done = $open->join('learn_progress', fn ($j) => $j->on('learn_progress.lesson_id', '=', 'learn_lessons.id')->where('learn_progress.student_id', $student->id)->whereNotNull('learn_progress.done_at'))
            ->selectRaw('learn_chapters.subject_id, count(*) as n')->groupBy('learn_chapters.subject_id')->pluck('n', 'subject_id');

        return $subjects->mapWithKeys(fn ($s) => [$s->id => (int) round(100 * ($done[$s->id] ?? 0) / max(1, $all[$s->id] ?? 0))]);
    }

    public function countLessons(): string
    {
        return trans_choice(':n lesson|:n lessons', $this->lessons_count, ['n' => Local::digits($this->lessons_count)]);
    }
}
