<?php

namespace App\Models\Learn;

use App\Support\Local;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A class held in a room made here on a day on which no class has that room. Its teacher says which one it was. */
class MeetFind extends Model
{
    private const DAYS = 14; // it is asked for so long

    protected $table = 'learn_meet_finds';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['day' => 'immutable_date', 'from' => 'immutable_datetime', 'till' => 'immutable_datetime', 'people' => 'integer'];
    }

    public function meet(): BelongsTo
    {
        return $this->belongsTo(Meet::class);
    }

    public static function of(Teacher $who): Builder
    {
        return static::whereHas('meet', fn ($q) => $q->where('teacher_id', $who->id))->whereDate('day', '>=', today()->subDays(self::DAYS))->orderBy('day')->orderBy('id');
    }

    public function isDone(): bool
    {
        return in_array($this->answer, ['class', 'extra']);
    }

    /** Writes the answer down; false when it was given at this very moment. */
    public function answered(string $answer): bool
    {
        return static::whereKey($this->id)->where(fn ($q) => $q->whereNull('answer')->orWhere('answer', 'none'))->update(['answer' => $answer]) === 1;
    }

    /** "Tue, 5 Jan, 8:02 PM to 8:51 PM, 29 people" */
    public function about(): string
    {
        $time = fn ($at) => ClassTime::time($at->format('H:i'));

        return ClassMove::dayName($this->day).', '.__(':from to :to', ['from' => $time($this->from), 'to' => $time($this->till)]).($this->people ? ', '.trans_choice(':n person|:n people', $this->people, ['n' => Local::digits($this->people)]) : '');
    }
}
