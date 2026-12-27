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

    /** The active trainees who learn it, also those who completed the course. */
    public function students(): Builder
    {
        $batches = $this->batches->modelKeys();

        return Student::where('is_active', true)->when($batches, fn ($q) => $q->whereIn('batch_id', $batches));
    }

    /** Those of them who are taught now. */
    public function studying(): Builder
    {
        return $this->students()->where('is_finished', false);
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

    /** Its own colour everywhere in the LMS: a class of learn.css. */
    public function colour(): string
    {
        return 'c'.($this->id % 5);
    }

    /**
     * How much of each subject the trainee has finished: [subject id => percent in "share", and in "parts" the percent of each chapter, a pillar for each].
     * Only the lessons that are open now are counted; a chapter that has not opened is an empty pillar.
     */
    public static function progress(Student $student, Collection $subjects): Collection
    {
        $open = '(learn_lessons.opens_on is null or learn_lessons.opens_on <= ?)';
        $rows = Lesson::query()->join('learn_chapters as c', 'c.id', '=', 'learn_lessons.chapter_id')->whereIn('c.subject_id', $subjects->pluck('id'))->where('learn_lessons.is_published', true)
            ->leftJoin('learn_progress as p', fn ($j) => $j->on('p.lesson_id', '=', 'learn_lessons.id')->where('p.student_id', $student->id)->whereNotNull('p.done_at'))
            ->selectRaw("c.id, c.subject_id, c.position, sum(case when $open then 1 else 0 end) as lessons, sum(case when p.id is not null and $open then 1 else 0 end) as done", [today()->toDateString(), today()->toDateString()])
            ->groupBy('c.id', 'c.subject_id', 'c.position')->orderBy('c.position')->orderBy('c.id')->toBase()->get()->groupBy('subject_id');
        $percent = fn ($chapters) => (int) round(100 * $chapters->sum('done') / max(1, $chapters->sum('lessons')));

        return $subjects->mapWithKeys(fn ($s) => [$s->id => (object) ['share' => $percent($rows[$s->id] ?? collect()), 'parts' => ($rows[$s->id] ?? collect())->map(fn ($c) => $percent(collect([$c])))->all(),
            'done' => (int) ($rows[$s->id] ?? collect())->sum('done'), 'lessons' => (int) ($rows[$s->id] ?? collect())->sum('lessons')]]);
    }

    /** How much of each subject its trainees have finished on average: [subject id => percent], without those that have no open lesson or no trainee. */
    public static function finished(Collection $subjects): Collection
    {
        $lessons = Lesson::open()->join('learn_chapters as c', 'c.id', '=', 'learn_lessons.chapter_id');
        $open = (clone $lessons)->selectRaw('c.subject_id, count(*) as n')->groupBy('c.subject_id')->toBase()->pluck('n', 'subject_id');
        $done = $lessons->join('learn_progress as p', 'p.lesson_id', '=', 'learn_lessons.id')->whereNotNull('p.done_at')->join('learn_students as s', 's.id', '=', 'p.student_id')->where('s.is_active', true)->where('s.is_finished', false)
            ->selectRaw('c.subject_id, s.batch_id, count(*) as n')->groupBy('c.subject_id', 's.batch_id')->toBase()->get()->groupBy('subject_id');
        $trainees = Student::studying()->selectRaw('batch_id, count(*) as n')->groupBy('batch_id')->toBase()->get();

        return $subjects->mapWithKeys(function (self $s) use ($open, $done, $trainees) {
            $mine = fn ($rows) => $rows->filter(fn ($r) => $s->batches->isEmpty() || $s->batches->contains('id', $r->batch_id))->sum('n');
            $all = ($open[$s->id] ?? 0) * $mine($trainees);

            return [$s->id => $all ? (int) round(100 * $mine($done[$s->id] ?? collect()) / $all) : null];
        })->reject(fn ($n) => $n === null);
    }

    public function countLessons(): string
    {
        return trans_choice(':n lesson|:n lessons', $this->lessons_count, ['n' => Local::digits($this->lessons_count)]);
    }
}
