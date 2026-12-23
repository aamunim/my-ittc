<?php

namespace App\Models\Learn;

use App\Support\Local;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Days a trainee was allowed to stay away: an absence on them does not count. */
class Leave extends Model
{
    protected $table = 'learn_leaves';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['from_day' => 'immutable_date', 'to_day' => 'immutable_date'];
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    /** Those with a day in this time. */
    public static function between(CarbonInterface|string $from, CarbonInterface|string $to): Builder
    {
        return static::whereDate('from_day', '<=', $to)->whereDate('to_day', '>=', $from);
    }

    /** "3 January", or "3 January – 9 January". */
    public function days(): string
    {
        return Local::shortDate($this->from_day).($this->to_day->isSameDay($this->from_day) ? '' : ' – '.Local::shortDate($this->to_day));
    }
}
