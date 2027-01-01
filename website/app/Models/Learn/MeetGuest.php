<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One who was in a class on Google Meet, with the name Google gives. */
class MeetGuest extends Model
{
    protected $table = 'learn_meet_guests';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['parts' => 'array', 'is_signed_in' => 'boolean', 'is_teacher' => 'boolean', 'is_out' => 'boolean'];
    }

    public function meeting(): BelongsTo
    {
        return $this->belongsTo(MeetDay::class, 'meet_day_id');
    }

    /** What of its time lies in the class. */
    public function within(): array
    {
        return MeetDay::join($this->parts, $this->meeting->from->getTimestamp(), $this->meeting->till->getTimestamp());
    }
}
