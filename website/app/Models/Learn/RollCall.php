<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Support\Collection;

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

    /** What someone can be: [state => name]. Late is there too. */
    public static function states(): array
    {
        return ['p' => __('Here'), 'l' => __('Late'), 'a' => __('Absent')];
    }

    /**
     * How often each was there: rows of the group ("student_id" or "subject_id") with here, late, absent, all and percent.
     *
     * @param  callable(Builder): mixed  $which
     */
    public static function sums(string $by, callable $which): Collection
    {
        $of = $by === 'student_id' ? 'x.student_id' : 'learn_roll_calls.subject_id';

        return static::query()->join('learn_roll_call_student as x', 'x.roll_call_id', '=', 'learn_roll_calls.id')->tap($which)
            ->selectRaw("$of as id, sum(case when x.state = 'p' then 1 else 0 end) as here, sum(case when x.state = 'l' then 1 else 0 end) as late, sum(case when x.state = 'a' then 1 else 0 end) as absent, count(*) as n")
            ->groupBy($of)->toBase()->get()->keyBy('id')->map(fn ($r) => (object) ['here' => (int) $r->here, 'late' => (int) $r->late, 'absent' => (int) $r->absent, 'all' => (int) $r->n, 'percent' => (int) round(100 * ($r->n - $r->absent) / $r->n)]);
    }
}
