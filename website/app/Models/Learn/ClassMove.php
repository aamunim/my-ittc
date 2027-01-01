<?php

namespace App\Models\Learn;

use App\Support\Local;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One class of one day ("day"), held at another time or on another day ("to_day"; null: not decided yet). The routine stays as it is. */
class ClassMove extends Model
{
    protected $table = 'learn_class_moves';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['day' => 'immutable_date', 'to_day' => 'immutable_date'];
    }

    public function lesson(): BelongsTo
    {
        return $this->belongsTo(ClassTime::class, 'class_id');
    }

    /** The teacher who moved it. */
    public function teacher(): BelongsTo
    {
        return $this->belongsTo(Teacher::class);
    }

    /** On this day it stands in the routine, but is held on another. */
    public function leaves(CarbonImmutable $day): bool
    {
        return $this->day->isSameDay($day) && ! $this->to_day?->isSameDay($day);
    }

    /** The day under which everything about it is kept: its roll, link, recording and who stands in. */
    public function at(): CarbonImmutable
    {
        return $this->to_day ?? $this->day;
    }

    /** "Moved to Mon, 5 Jan, 9:00 PM" */
    public function words(): string
    {
        return $this->to_day ? __('Moved to :when', ['when' => $this->newTime()]) : __('The new day will be told');
    }

    /** "Moved from Sun, 4 Jan, 3:00 PM" */
    public function from(ClassTime $class): string
    {
        return __('Moved from :when', ['when' => ($this->to_day?->isSameDay($this->day) ? '' : self::dayName($this->day).', ').ClassTime::time($class->usual())]);
    }

    public function newTime(): string
    {
        return ! $this->to_day ? __('Day not decided yet') : ($this->to_day->isSameDay($this->day) ? '' : self::dayName($this->to_day).', ').ClassTime::time($this->starts_at);
    }

    /** "Mon, 5 Jan": short, two of them stand in one line. */
    public static function dayName(CarbonImmutable $day): string
    {
        return Local::weekday($day).', '.(Local::bangla() ? Local::shortDate($day) : $day->format('j M'));
    }
}
