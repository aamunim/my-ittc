<?php

namespace App\Models\Learn;

use App\Support\Local;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;

/** A class that was held on Google Meet: who was in it and when. What is counted lies between "from" and "till". */
class MeetDay extends Model
{
    protected $table = 'learn_meet_days';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['day' => 'immutable_date', 'from' => 'immutable_datetime', 'till' => 'immutable_datetime'];
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    public function call(): BelongsTo
    {
        return $this->belongsTo(RollCall::class, 'roll_call_id');
    }

    public function guests(): HasMany
    {
        return $this->hasMany(MeetGuest::class)->orderBy('name')->orderBy('id');
    }

    public static function at(ClassTime $class, string $date): ?self
    {
        return static::where('class_id', $class->id)->whereDate('day', $date)->first();
    }

    /** Those nobody knows yet. */
    public function unknown(): Collection
    {
        return $this->guests->filter(fn (MeetGuest $g) => ! $g->student_id && ! $g->is_teacher && ! $g->is_out)->values();
    }

    /** How long the class was, in minutes. */
    public function length(): int
    {
        return max(1, (int) round($this->from->diffInSeconds($this->till) / 60));
    }

    /** When a trainee was in the class, also with more than one phone or account: [[second, second], ...]. */
    public function partsOf(int $student): array
    {
        return self::join($this->guests->where('student_id', $student)->flatMap->parts->all(), $this->from->getTimestamp(), $this->till->getTimestamp());
    }

    /** Stretches of time put together where they meet, and what of them lies between two moments. */
    public static function join(array $parts, int $from, int $till): array
    {
        usort($parts, fn ($a, $b) => $a[0] <=> $b[0]);
        $all = [];
        foreach ($parts as [$a, $b]) {
            [$a, $b] = [max($a, $from), min($b, $till)];
            if ($b <= $a) {
                continue;
            }
            $last = array_key_last($all);
            if ($last !== null && $a <= $all[$last][1]) {
                $all[$last][1] = max($all[$last][1], $b);
            } else {
                $all[] = [$a, $b];
            }
        }

        return $all;
    }

    public static function seconds(array $parts): int
    {
        return array_sum(array_map(fn ($p) => $p[1] - $p[0], $parts));
    }

    /** "53 min, joined 2 times" */
    public static function about(array $parts): string
    {
        if (! $parts) {
            return __('Did not join');
        }

        return __(':n min', ['n' => Local::digits((int) round(self::seconds($parts) / 60))]).', '.(count($parts) > 1 ? __('joined :n times', ['n' => Local::digits(count($parts))]) : __('joined :at', ['at' => self::clock($parts[0][0])]));
    }

    public static function clock(int $second): string
    {
        return Local::digits(CarbonImmutable::createFromTimestamp($second, config('app.timezone'))->format('g:i A'));
    }

    /** Some of its time as percents of the whole, for a strip: [[begins, long], ...]. */
    public function strip(array $parts): array
    {
        $from = $this->from->getTimestamp();
        $all = max(1, $this->till->getTimestamp() - $from);

        return array_map(fn ($p) => [round(100 * ($p[0] - $from) / $all, 1), round(100 * ($p[1] - $p[0]) / $all, 1)], $parts);
    }
}
