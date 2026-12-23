<?php

namespace App\Models\Learn;

use App\Support\Local;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Support\Collection;
use Normalizer;

/** A multiple-choice question of the bank. The first of its options is the right one; trainees get them shuffled. */
class BankQuestion extends Model
{
    public const MOST = 6; // options

    protected $table = 'learn_bank';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['options' => 'array', 'in_practice' => 'boolean', 'fine_at' => 'immutable_datetime'];
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    public function chapter(): BelongsTo
    {
        return $this->belongsTo(Chapter::class);
    }

    public function quizzes(): BelongsToMany
    {
        return $this->belongsToMany(Quiz::class, 'learn_quiz_bank', 'bank_id', 'quiz_id');
    }

    /** The same for two questions that ask the same and have the same right answer, however they are typed. */
    public static function key(string $body, string $right): string
    {
        $plain = function (string $text) {
            $text = Local::latin(mb_strtolower(Normalizer::normalize($text) ?: $text));

            // Marks between two digits, as in 2.5, say something.
            return preg_replace(['/[\x{200B}-\x{200D}\x{FEFF}]+/u', '/(?<!\d)[.,:]|[.,:](?!\d)|[\s?!;।"\'‘’“”]+/u'], '', $text);
        };

        return $plain($body).'|'.$plain($right);
    }

    /** The keys of what is in a subject's bank: id => key. */
    public static function keys(int $subject): Collection
    {
        return static::where('subject_id', $subject)->orderBy('id')->get(['id', 'body', 'options'])->mapWithKeys(fn (self $q) => [$q->id => self::key($q->body, $q->options[0] ?? '')]);
    }

    /**
     * Many questions typed at once: one after another with an empty line between them, the right option
     * with a star before it, and "ব্যাখ্যা:" or "Why:" for the reason.
     *
     * @return array{0: list<array{body: string, options: list<string>, why: ?string}>, 1: list<int>} the questions, and the numbers of those that are not right
     */
    public static function read(string $text): array
    {
        $good = $bad = [];
        foreach (preg_split('/\R\s*\R/u', trim($text), -1, PREG_SPLIT_NO_EMPTY) as $n => $part) {
            $body = $options = $why = [];
            $right = null;
            foreach (preg_split('/\R/u', trim($part)) as $line) {
                $line = trim($line);
                if (preg_match('/^(?:ব্যাখ্যা|why)\s*[:ঃ]\s*(.+)$/iu', $line, $m) || $why) {
                    $why[] = $m[1] ?? $line;
                } elseif (preg_match('/^(\*?)\s*\(?(?:[a-f]|[ক-চ])\s*[).।]\s*(\*?)\s*(.+)$/iu', $line, $m)) {
                    if ($m[1] || $m[2]) {
                        $right = $right === null ? count($options) : -1;
                    }
                    $options[] = trim($m[3]);
                } elseif ($options) {
                    // An option that goes on in the next line.
                    $options[count($options) - 1] .= ' '.$line;
                } else {
                    $body[] = $body ? $line : preg_replace('/^[0-9০-৯]{1,3}\s*[).।]\s*/u', '', $line);
                }
            }
            $one = ['body' => trim(implode("\n", $body)), 'options' => $options, 'why' => $why ? implode("\n", $why) : null];
            if ($one['body'] === '' || mb_strlen($one['body']) > 2000 || count($options) < 2 || count($options) > self::MOST || $right === null || $right < 0 || count(array_unique($options)) < count($options) || max(array_map('mb_strlen', $options)) > 300) {
                $bad[] = $n + 1;

                continue;
            }
            // The right one goes first.
            array_unshift($one['options'], ...array_splice($one['options'], $right, 1));
            $good[] = $one;
        }

        return [$good, $bad];
    }
}
