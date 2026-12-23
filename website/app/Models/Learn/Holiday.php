<?php

namespace App\Models\Learn;

use App\Models\Bilingual;
use App\Support\Local;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use RuntimeException;

/** Days without a class: the weekly classes of these days are off. */
class Holiday extends Model
{
    use Bilingual;

    public const LONGEST = 92; // days

    private const SOON = 7; // Everyone is told of one that begins within so many days.

    protected $table = 'learn_holidays';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['from_day' => 'immutable_date', 'to_day' => 'immutable_date', 'is_told' => 'boolean'];
    }

    /** Those with a day from one to the other, the first first. */
    public static function between(CarbonInterface $from, CarbonInterface $to): Builder
    {
        return static::whereDate('from_day', '<=', $to)->whereDate('to_day', '>=', $from)->orderBy('from_day')->orderBy('id');
    }

    public function has(CarbonInterface $day): bool
    {
        return $day->betweenIncluded($this->from_day, $this->to_day);
    }

    /** "21 February 2027", or from one day to the other. */
    public function days(): string
    {
        return $this->from_day->isSameDay($this->to_day) ? Local::date($this->from_day) : __(':from to :fromb', ['from' => Local::shortDate($this->from_day), 'fromb' => Local::date($this->to_day)]);
    }

    /** Tells every trainee and teacher of those that are near, once each. */
    public static function tellDue(): void
    {
        foreach (static::where('is_told', false)->whereDate('from_day', '<=', today()->addDays(self::SOON))->whereDate('to_day', '>=', today())->get() as $one) {
            $data = ['name' => [$one->name, $one->name_en], 'day' => $one->from_day->toDateString(), 'till' => $one->to_day->toDateString(), 'go' => ['routine']];
            Notice::nudge('student', Student::where('is_active', true)->pluck('id'), 'holiday', $data, "holiday-$one->id");
            Notice::nudge('teacher', Teacher::where('is_active', true)->pluck('id'), 'holiday', $data, "holiday-$one->id");
            $one->update(['is_told' => true]);
        }
    }

    /**
     * Holidays from lines like "21/2/2027 Language Day" or "2027-03-10 to 2027-03-15 Eid", in either language's digits.
     *
     * @return list<array{from_day: string, to_day: string, name: ?string, name_en: ?string}>
     */
    public static function read(string $text): array
    {
        $date = '(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})';
        $all = [];
        foreach (preg_split('/\R/u', $text) as $line) {
            if (trim($line) === '') {
                continue;
            }
            $ok = preg_match("/^\s*$date(?:\s*(?:to|-|–|—|থেকে|হতে|\s)\s*$date)?(?:\s*পর্যন্ত)?[\s,:;|–—-]+(\S.*)$/iu", Local::latin($line), $m);
            $from = $ok ? self::date($m[1]) : null;
            $to = $ok && $m[2] !== '' ? self::date($m[2]) : $from;
            if (! $from || ! $to) {
                throw new RuntimeException(__('This line was not understood: :line', ['line' => mb_strimwidth(trim($line), 0, 80, '…')]));
            }
            // The digits of the name stay as they were written.
            $name = mb_substr(trim($line), -mb_strlen(trim($m[3])));
            $all[] = ['from_day' => $from, 'to_day' => $to] + (preg_match('/\p{Bengali}/u', $name) ? ['name' => $name, 'name_en' => null] : ['name' => null, 'name_en' => $name]);
        }

        return $all;
    }

    /** The day comes before the month, as it is written here. */
    private static function date(string $text): ?string
    {
        [$a, $b, $c] = array_map(intval(...), preg_split('/[\/.-]/', $text));
        [$year, $month, $day] = $a > 999 ? [$a, $b, $c] : [$c, $b, $a];

        return checkdate($month, $day, $year) ? CarbonImmutable::create($year, $month, $day)->toDateString() : null;
    }
}
