<?php

namespace App\Support;

use App\Models\Learn\Student;
use Illuminate\Support\Collection;
use RuntimeException;

/** One part of the marks from an Excel sheet, matched to the trainees by roll. Nothing is saved here. */
class MarkSheet
{
    /**
     * @param  list<list<string>>  $sheet
     * @return object{changes: Collection, same: int, wrong: list<string>} changes are rows of student, was and now
     */
    public static function read(array $sheet, Collection $students, Collection $grades, string $part, int $most): object
    {
        $find = self::finder($students);
        $rolls = self::rolls($sheet, $students, $find);
        // The headings are the line above the first roll; a title may stand over them.
        $first = array_key_first(array_filter(array_column($sheet, $rolls), $find));
        $heads = $sheet[$first - 1] ?? [];
        $sheet = array_slice($sheet, $first);
        $from = self::column($sheet, $heads, $rolls, $part, $find);

        $changes = $seen = $wrong = [];
        $same = 0;
        foreach ($sheet as $row) {
            [$roll, $cell] = [$row[$rolls], $row[$from]];
            if ($roll === '' || $cell === '') {
                continue;
            }
            $student = $find($roll);
            $mark = self::number($cell);
            $grade = $student ? $grades[$student->id] ?? null : null;
            $was = $grade?->typed[$part] ?? null;
            $why = match (true) {
                ! $student => __('not in this batch'),
                isset($seen[$student->id]) => __('is there twice'),
                $mark === null => __(':cell is not a mark', ['cell' => '"'.mb_substr($cell, 0, 20).'"']),
                $mark > $most => __(':n is more than :most', ['n' => Local::digits($mark), 'most' => Local::digits($most)]),
                $grade?->isLocked() && $was != $mark => __('published and locked'),
                default => null,
            };
            if ($student) {
                $seen[$student->id] = true;
            }
            if ($why) {
                $wrong[] = Local::digits(mb_substr($roll, 0, 30)).': '.$why;
            } elseif ($was !== null && $was == $mark) {
                $same++;
            } else {
                $changes[] = (object) ['student' => $student, 'was' => $was, 'now' => $mark];
            }
        }
        if (! $changes && ! $wrong && ! $same) {
            throw new RuntimeException(__('No marks were found in the file.'));
        }

        return (object) ['changes' => collect($changes), 'same' => $same, 'wrong' => $wrong];
    }

    /** Finds a trainee by roll. Excel drops what stands before the number, so its end alone will do when nobody else has the same. */
    private static function finder(Collection $students): callable
    {
        $plain = self::plain(...);
        $end = fn ($roll) => preg_match('/(\d+)(?:\.0+)?$/', $plain($roll), $m) ? ltrim($m[1], '0') : '';
        $whole = $students->keyBy(fn (Student $s) => $plain($s->code));
        $short = $students->groupBy(fn (Student $s) => $end($s->code))->filter(fn ($same, $key) => $key !== '' && $same->count() === 1)->map->first();

        return fn (string $roll) => $whole[$plain($roll)] ?? (preg_match('/^\d+(\.0+)?$/', $plain($roll)) ? $short[$end($roll)] ?? null : null);
    }

    private static function plain(string $roll): string
    {
        return preg_replace('/\s+/u', '', mb_strtoupper(Local::latin($roll)));
    }

    /** The column of the rolls: the one named so, or that with the most whole rolls. The number of a row can look like the end of a roll, so of two that are as likely none is taken. */
    private static function rolls(array $sheet, Collection $students, callable $find): int
    {
        $codes = $students->map(fn (Student $s) => self::plain($s->code))->flip();
        $likely = [];
        foreach (array_keys($sheet[0]) as $at) {
            $cells = array_filter(array_column($sheet, $at), fn ($cell) => $cell !== '');
            $known = count(array_filter($cells, $find));
            $likely[$at] = $known ? [(int) (bool) preg_grep('/^\W*(roll|রোল|student id|trainee id)/iu', $cells), count(array_filter($cells, fn ($cell) => isset($codes[self::plain($cell)]))), $known] : [0, 0, 0];
        }
        $best = max($likely);
        if (! $best[2]) {
            throw new RuntimeException(__('No roll of this batch was found in the file. One column must have the rolls.'));
        }
        if (count($at = array_keys($likely, $best, true)) > 1) {
            throw new RuntimeException(__('More than one column looks like rolls. Write "Roll" at the top of the right one.'));
        }

        return $at[0];
    }

    /** The column of the marks: the one named after the part, or the only one with numbers after the rolls. */
    private static function column(array $sheet, array $heads, int $rolls, string $part, callable $find): int
    {
        $plain = fn ($text) => preg_replace('/[^\p{L}\p{M}]+/u', '', mb_strtolower($text));
        $names = array_map(fn ($lang) => $plain(Gradebook::names($lang)[$part]), ['en', 'bn']);
        foreach ($heads as $at => $head) {
            if ($at !== $rolls && collect($names)->contains(fn ($name) => str_starts_with($plain($head), $name))) {
                return $at;
            }
        }
        $rows = array_filter($sheet, fn ($row) => $find($row[$rolls]));
        $with = [];
        for ($at = $rolls + 1; $at < count($sheet[0]); $at++) {
            $cells = array_filter(array_column($rows, $at), fn ($c) => $c !== '');
            if ($cells && count(array_filter($cells, fn ($c) => self::number($c) !== null)) * 2 >= count($cells)) {
                $with[] = $at;
            }
        }
        if (count($with) !== 1) {
            throw new RuntimeException($with ? __('More than one column has numbers. Write ":name" at the top of the right one.', ['name' => Gradebook::names()[$part]]) : __('No marks were found in the file.'));
        }

        return $with[0];
    }

    private static function number(string $cell): ?float
    {
        $cell = Local::latin($cell);

        return preg_match('/^\d{1,3}(\.\d+)?$/', $cell) ? round((float) $cell, 1) : null;
    }
}
