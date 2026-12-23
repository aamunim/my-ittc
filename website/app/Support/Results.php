<?php

namespace App\Support;

use App\Models\Learn\Batch;
use App\Models\Learn\Grade;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use Illuminate\Support\Collection;

/** The published in-course marks of a batch as its result: the grades, the pass mark, and what the printed sheets show. */
class Results
{
    // What the form begins with; nothing of it counts until the office turns it on.
    public const GRADES = ['A+' => 80, 'A' => 75, 'A-' => 70, 'B+' => 65, 'B' => 60, 'B-' => 55, 'C+' => 50, 'C' => 45, 'D' => 40];

    private const PASS = 40;

    // The printed sheets: their switches, and who signs until the office writes others.
    public const SHEETS = [
        'result' => ['grade' => true, 'attendance' => true, 'waiting' => true],
        'tabulation' => ['parts' => false, 'grade' => true, 'place' => true],
        'register' => ['fill' => true, 'only' => false],
    ];

    private const SIGNS = ['result' => ['Examination committee', 'Principal', ''], 'tabulation' => ['Prepared by', 'Examination committee', 'Principal'], 'register' => ['Class teacher', 'Principal', '']];

    /** on, pass, marks ({grade: its lowest mark}) and optional: may a trainee go without some of the subjects? */
    public static function rules(): object
    {
        $kept = json_decode((string) Learn::raw('grades'), true) ?: [];

        return (object) ['on' => (bool) ($kept['on'] ?? false), 'pass' => (int) ($kept['pass'] ?? self::PASS), 'marks' => $kept['marks'] ?? self::GRADES, 'optional' => (bool) ($kept['optional'] ?? false)];
    }

    /** Keeps the rules of a form, or says what is wrong with them. A grade left empty is not used. */
    public static function saveRules(array $given): ?string
    {
        $number = fn ($x) => is_string($x) && preg_match('/^\d{1,3}$/', $x = trim(Local::latin($x))) && $x <= 100 ? (int) $x : null;
        $pass = $number($given['pass'] ?? null);
        $marks = [];
        foreach (array_keys(self::GRADES) as $grade) {
            $value = $given['marks'][$grade] ?? '';
            if ($value !== '' && $value !== null && ($marks[$grade] = $number($value)) === null) {
                return __('Write a whole number from 0 to 100 in each box.');
            }
        }
        if ($pass === null) {
            return __('Write the pass mark.');
        }
        $before = 101;
        foreach ($marks as $grade => $mark) {
            if ($mark >= $before) {
                return __('The mark of :grade must be lower than that of the grade above it.', ['grade' => $grade]);
            }
            $before = $mark;
        }
        if (! $marks || end($marks) > $pass) {
            return __('The lowest grade must begin at the pass mark or below it, so that everyone who passes has a grade.');
        }
        Learn::save('grades', json_encode(['on' => ! empty($given['on']), 'pass' => $pass, 'marks' => $marks, 'optional' => ! empty($given['optional'])]));

        return null;
    }

    /** The grade of a mark out of 100. */
    public static function grade(float $mark): string
    {
        $rules = self::rules();
        if ($mark < $rules->pass) {
            return 'F';
        }

        return collect($rules->marks)->search(fn ($least) => $mark >= $least) ?: 'F';
    }

    /** "Published 3 January 2027", with the grade before it once grades are on. */
    public static function said(Grade $grade): string
    {
        $day = Local::date($grade->published_at);

        return self::rules()->on ? __('Grade :grade, published :day', ['grade' => self::grade($grade->published['total']), 'day' => $day]) : __('Published :day', ['day' => $day]);
    }

    /** Those of a batch who stand on its sheets: the active ones; once none is left, all who have a result. */
    public static function people(Batch $batch): Collection
    {
        $all = $batch->students()->where(fn ($q) => $q->where('is_active', true)->orWhereIn('id', Grade::whereNotNull('published')->select('student_id')))->orderBy('code')->get();

        return $all->contains('is_active', true) ? $all->where('is_active', true)->values() : $all;
    }

    /**
     * subjects (with a result), waiting (without one yet), parts (those that count in any of them) and a row for each trainee:
     * student, marks ({subject id: what was published}), sum, average, grade, passed and place; null where it is not known.
     */
    public static function of(Batch $batch, Collection $students): object
    {
        $rules = self::rules();
        $all = Grade::whereNotNull('published')->whereHas('student', fn ($q) => $q->where('batch_id', $batch->id))->get();
        $reach = Subject::where(fn ($q) => $q->doesntHave('batches')->orWhereHas('batches', fn ($q) => $q->whereKey($batch->id)))->orderBy('position')->orderBy('id')->get();
        [$subjects, $waiting] = $reach->partition(fn ($s) => $all->contains('subject_id', $s->id));
        $mine = $all->whereIn('subject_id', $subjects->modelKeys())->groupBy('student_id');

        $rows = $students->map(function (Student $student) use ($mine, $subjects, $rules) {
            $marks = ($mine[$student->id] ?? collect())->keyBy('subject_id')->map(fn ($g) => $g->published)->all();
            $sum = $average = $grade = $passed = null;
            if ($marks && ($rules->optional || count($marks) === $subjects->count())) {
                $totals = array_column($marks, 'total');
                $sum = round(array_sum($totals), 1);
                $average = round($sum / count($totals), 1);
                if ($rules->on) {
                    $passed = min($totals) >= $rules->pass;
                    $grade = $passed ? self::grade($average) : 'F';
                }
            }

            return (object) compact('student', 'marks', 'sum', 'average', 'grade', 'passed');
        });
        // Those with the same average share a place, and the next one goes past them.
        $stands = fn ($r) => $r->average !== null && $r->passed !== false;
        $ranked = $rows->filter($stands)->pluck('average');
        foreach ($rows as $row) {
            $row->place = $stands($row) ? 1 + $ranked->filter(fn ($average) => $average > $row->average)->count() : null;
        }
        $used = $all->whereIn('subject_id', $subjects->modelKeys())->flatMap(fn ($g) => array_keys($g->published['split']))->unique();

        return (object) ['subjects' => $subjects->values(), 'waiting' => $waiting->where('is_published', true)->values(), 'parts' => array_values(array_intersect(array_keys(Gradebook::SPLIT), $used->all())), 'rows' => $rows];
    }

    /** The most each part gives, when that is the same for all of these marks; otherwise null. */
    public static function most(iterable $marks): ?array
    {
        $splits = collect($marks)->pluck('split')->unique();

        return $splits->count() === 1 ? $splits->first() : null;
    }

    /** What a sheet shows, as the office last left it: lang, its switches and signs. */
    public static function options(string $sheet): array
    {
        $kept = json_decode((string) Learn::raw("sheet_$sheet"), true) ?: [];

        return ['lang' => ($kept['lang'] ?? '') === 'bn' ? 'bn' : 'en', 'signs' => $kept['signs'] ?? self::SIGNS[$sheet]] + array_intersect_key($kept, self::SHEETS[$sheet]) + self::SHEETS[$sheet];
    }

    public static function saveOptions(string $sheet, array $given): void
    {
        $signs = [];
        foreach ([0, 1, 2] as $i) {
            $sign = trim((string) ($given['signs'][$i] ?? ''));
            // One of ours is kept in English, and so is printed in the language of the paper.
            $signs[] = collect(self::known())->first(fn ($known) => $sign === __($known)) ?? $sign;
        }
        Learn::save("sheet_$sheet", json_encode(['lang' => ($given['lang'] ?? '') === 'bn' ? 'bn' : 'en', 'signs' => $signs] + array_map(fn ($key) => ! empty($given[$key]), array_combine($keys = array_keys(self::SHEETS[$sheet]), $keys))));
    }

    public static function sign(string $sign): string
    {
        return in_array($sign, self::known(), true) ? __($sign) : $sign;
    }

    private static function known(): array
    {
        return array_values(array_unique(array_filter(array_merge(...array_values(self::SIGNS)))));
    }

    /** What is made while the page's language is another one. */
    public static function in(string $lang, callable $make): mixed
    {
        $was = app()->getLocale();
        app()->setLocale($lang);
        try {
            return $make();
        } finally {
            app()->setLocale($was);
        }
    }
}
