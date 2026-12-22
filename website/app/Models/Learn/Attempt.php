<?php

namespace App\Models\Learn;

use App\Support\Local;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Collection;

/** A trainee's answers to a quiz, or to some practice questions. */
class Attempt extends Model
{
    // The last answers may still be on their way when the time is up.
    private const GRACE = 20;

    protected $table = 'learn_attempts';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['sheet' => 'array', 'answers' => 'array', 'ends_at' => 'immutable_datetime', 'done_at' => 'immutable_datetime'];
    }

    public function quiz(): BelongsTo
    {
        return $this->belongsTo(Quiz::class);
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    /** The questions with their options shuffled, kept as they are now: a later change of the bank does not touch them. */
    public static function sheet(Collection $questions): array
    {
        return $questions->map(function (BankQuestion $q) {
            $order = collect($q->options)->keys()->shuffle();

            return ['id' => $q->id, 'body' => $q->body, 'options' => $order->map(fn ($i) => $q->options[$i])->values()->all(), 'right' => $order->search(0), 'why' => $q->why];
        })->values()->all();
    }

    /** The answers that belong to the sheet: question's place => option's place. */
    public function clean(mixed $answers): array
    {
        return collect(is_array($answers) ? $answers : [])->filter(fn ($a, $i) => is_numeric($a) && isset($this->sheet[$i]['options'][(int) $a]))->map(fn ($a) => (int) $a)->all();
    }

    public function isOver(): bool
    {
        return $this->done_at !== null || ($this->ends_at && $this->ends_at->addSeconds(self::GRACE)->isPast());
    }

    /** Counts what is right. The time it ended: now, or when the time was up. */
    public function finish(?CarbonInterface $at = null): void
    {
        $right = collect($this->sheet)->filter(fn ($q, $i) => ($this->answers[$i] ?? null) === $q['right'])->count();
        $this->update(['score' => $right, 'done_at' => $at ?? now()]);
    }

    /** Those left open when their time ran out are finished with what was answered. */
    public static function settle(?Builder $of = null): void
    {
        ($of ?? static::query())->whereNull('done_at')->where('ends_at', '<', now()->subSeconds(self::GRACE))->get()->each(fn ($a) => $a->finish($a->ends_at));
    }

    /** "8 / 10" */
    public function outOf(): string
    {
        return Local::digits($this->score).' / '.Local::digits($this->out_of);
    }

    /** May the trainee see which answers are right? */
    public function tells(): bool
    {
        return ! $this->quiz || $this->quiz->tells_now || $this->quiz->closes_at->isPast();
    }
}
