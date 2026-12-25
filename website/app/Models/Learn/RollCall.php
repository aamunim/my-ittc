<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** Who was in a class on a day. */
class RollCall extends Model
{
    // Less than this, in percent, is worth a call.
    public const LOW = 75;

    protected $table = 'learn_roll_calls';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['day' => 'immutable_date'];
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    public function students(): BelongsToMany
    {
        return $this->belongsToMany(Student::class, 'learn_roll_call_student')->withPivot('state');
    }

    public function changes(): HasMany
    {
        return $this->hasMany(RollChange::class)->latest('id');
    }

    /** What someone can be: [state => name]. Late is there too. */
    public static function states(): array
    {
        return ['p' => __('Here'), 'l' => __('Late'), 'a' => __('Absent')];
    }

    /** The same with what is not marked but follows from an approved leave: "v", away with leave. */
    public static function names(): array
    {
        return self::states() + ['v' => __('On leave')];
    }

    /**
     * Every mark of these roll calls, a row each: call_id, class_id, subject_id, day, student_id and state, which is "v" when an absence falls on an approved leave.
     *
     * @param  callable(Builder): mixed  $which
     */
    public static function marks(callable $which): QueryBuilder
    {
        $inner = static::query()->join('learn_roll_call_student as x', 'x.roll_call_id', '=', 'learn_roll_calls.id')->tap($which)
            ->selectRaw("learn_roll_calls.id as call_id, class_id, subject_id, day, x.student_id, case when x.state = 'a' and exists (select 1 from learn_leaves as v where v.student_id = x.student_id and v.from_day <= learn_roll_calls.day and v.to_day >= learn_roll_calls.day) then 'v' else x.state end as state");

        return DB::query()->fromSub($inner, 'marks');
    }

    /** What each trainee was in this one: [student id => state]. */
    public function seen(): Collection
    {
        return self::marks(fn ($q) => $q->whereKey($this->id))->pluck('state', 'student_id');
    }

    /**
     * How often each was there: rows of the group ("student_id" or "subject_id") with here, late, absent, leave, all and percent.
     * A class missed with leave is not in "all", and one with nothing else has no row.
     *
     * @param  callable(Builder): mixed  $which
     */
    public static function sums(string $by, callable $which): Collection
    {
        return self::marks($which)->selectRaw("$by as id, state, count(*) as n")->groupBy($by, 'state')->get()->groupBy('id')->map(function ($rows) {
            $n = $rows->pluck('n', 'state');
            [$here, $late, $absent, $leave] = array_map(fn ($state) => (int) ($n[$state] ?? 0), ['p', 'l', 'a', 'v']);
            $all = $here + $late + $absent;

            return (object) (compact('here', 'late', 'absent', 'leave', 'all') + ['percent' => $all ? (int) round(100 * ($here + $late) / $all) : null]);
        })->filter(fn ($x) => $x->all);
    }

    /** The percent of all classes a trainee was in, or null before the first roll call. */
    public static function share(Student $student): ?int
    {
        return self::sums('student_id', fn ($q) => $q->where('x.student_id', $student->id))->first()?->percent;
    }
}
