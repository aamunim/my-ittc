<?php

namespace App\Models\Learn;

use App\Support\Local;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** A trainee's answers to a quiz, or to some practice questions. */
class Attempt extends Model
{
    // The last answers may still be on their way when the time is up.
    private const GRACE = 20;

    protected $table = 'learn_attempts';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['sheet' => 'array', 'answers' => 'array', 'ends_at' => 'immutable_datetime', 'done_at' => 'immutable_datetime', 'again_until' => 'immutable_datetime'];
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

    /** Was this trainee let to take the quiz once more, and did not begin yet? */
    public function mayRepeat(): bool
    {
        return $this->done_at !== null && $this->again_until?->isFuture();
    }

    /** Begins again with these questions. What there was is kept as a past attempt. */
    public function repeat(array $sheet, CarbonInterface $ends): void
    {
        DB::transaction(function () use ($sheet, $ends) {
            // Pressed twice: the first one stands.
            $was = self::lockForUpdate()->find($this->id);
            if (! $was?->mayRepeat()) {
                return;
            }
            PastAttempt::create(['quiz_id' => $was->quiz_id, 'student_id' => $was->student_id, 'sheet' => $was->sheet, 'answers' => $was->answers, 'score' => $was->score, 'out_of' => $was->out_of, 'done_at' => $was->done_at]);
            $was->update(['sheet' => $sheet, 'answers' => null, 'score' => null, 'out_of' => count($sheet), 'ends_at' => $ends, 'done_at' => null, 'again_until' => null]);
        });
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
        return ! $this->quiz || $this->quiz->tells_now || $this->quiz->tellsAt()->isPast();
    }
}
