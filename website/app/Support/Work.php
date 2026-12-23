<?php

namespace App\Support;

use App\Models\Learn\Attempt;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

/** Assignments, quizzes and their questions, with how the trainees did, for staff. */
class Work
{
    /** Puts in "given" how many trainees each assignment or quiz is for. */
    public static function given(Collection $some): Collection
    {
        $count = [];

        return $some->each(function ($one) use (&$count) {
            $one->setAttribute('given', $count["$one->subject_id-$one->batch_id"] ??= $one->students()->count());
        });
    }

    /**
     * How often each question was asked in the quizzes of these subjects, and answered right: id => ["asked", "percent"].
     * The answers are many and a finished one never changes, so each quiz is counted again only when more have finished it.
     */
    public static function right(array $subjects): Collection
    {
        $sum = [];
        $done = Attempt::whereIn('subject_id', $subjects)->whereNotNull('quiz_id')->whereNotNull('done_at');
        foreach ((clone $done)->selectRaw('quiz_id, count(*) as n')->groupBy('quiz_id')->toBase()->pluck('n', 'quiz_id') as $quiz => $n) {
            $of = Cache::remember("learn-right-$quiz-$n", now()->addDays(30), function () use ($done, $quiz) {
                $of = [];
                foreach ((clone $done)->where('quiz_id', $quiz)->lazyById(100) as $attempt) {
                    foreach ($attempt->sheet as $i => $q) {
                        $of[$q['id']] = [($of[$q['id']][0] ?? 0) + 1, ($of[$q['id']][1] ?? 0) + (int) (($attempt->answers[$i] ?? null) === $q['right'])];
                    }
                }

                return $of;
            });
            foreach ($of as $id => [$asked, $right]) {
                $sum[$id] = [($sum[$id][0] ?? 0) + $asked, ($sum[$id][1] ?? 0) + $right];
            }
        }

        return collect($sum)->map(fn ($s) => ['asked' => $s[0], 'percent' => (int) round(100 * $s[1] / $s[0])]);
    }

    /** How hard a question proved to be: [word, colour]. */
    public static function level(?array $right): array
    {
        return match (true) {
            ! $right => [__('Not asked yet'), ''],
            $right['percent'] >= 80 => [__('Easy'), 'g'],
            $right['percent'] >= 50 => [__('Medium'), 'y'],
            default => [__('Hard'), 'r'],
        };
    }
}
