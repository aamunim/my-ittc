<?php

namespace App\Support;

use App\Models\Learn\Attempt;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Paper;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

/** Assignments, quizzes and their questions, with how the trainees did, for staff. */
class Work
{
    private const ENOUGH = 8; // fewer answers than this say nothing of a question

    private const PART = 150 * 1048576; // of the papers in one file

    /** Puts in "given" how many trainees each assignment or quiz is for. */
    public static function given(Collection $some): Collection
    {
        $count = [];

        return $some->each(function ($one) use (&$count) {
            $one->setAttribute('given', $count["$one->subject_id-$one->batch_id"] ??= $one->students()->count());
        });
    }

    /** How often each question was asked in the quizzes of these subjects, and answered right: id => ["asked", "percent"]. */
    public static function right(array $subjects): Collection
    {
        $sum = [];
        foreach (self::counts($subjects) as $of) {
            foreach ($of as $id => $kinds) {
                foreach ($kinds as $k) {
                    $sum[$id] = [($sum[$id][0] ?? 0) + $k['asked'], ($sum[$id][1] ?? 0) + $k['right']];
                }
            }
        }

        return collect($sum)->map(fn ($s) => ['asked' => $s[0], 'percent' => (int) round(100 * $s[1] / $s[0])]);
    }

    /**
     * The questions of these subjects that look wrong from how they were answered: id => what looks odd.
     * Only answers given while the right one was what it is now are counted, so one that is put right is not said again.
     */
    public static function odd(array $subjects): Collection
    {
        $all = self::counts($subjects);
        $ids = array_unique(array_merge(...array_map(array_keys(...), $all), ...[[]]));

        return collect(array_chunk($ids, 500))->flatMap(fn ($some) => BankQuestion::whereKey($some)->whereNull('fine_at')->get(['id', 'options']))->mapWithKeys(function (BankQuestion $q) use ($all) {
            $sum = ['asked' => 0, 'right' => 0, 'top' => [0, 0], 'low' => [0, 0], 'wrong' => []];
            foreach ($all as $of) {
                if ($k = $of[$q->id][$q->options[0]] ?? null) {
                    $sum['asked'] += $k['asked'];
                    $sum['right'] += $k['right'];
                    foreach (['top', 'low'] as $half) {
                        $sum[$half] = [$sum[$half][0] + $k[$half][0], $sum[$half][1] + $k[$half][1]];
                    }
                    foreach ($k['wrong'] as $text => $n) {
                        $sum['wrong'][$text] = ($sum['wrong'][$text] ?? 0) + $n;
                    }
                }
            }
            $most = $sum['wrong'] ? max($sum['wrong']) : 0;
            $share = fn ($half) => $sum[$half][0] ? $sum[$half][1] / $sum[$half][0] : 0;
            $why = match (true) {
                $sum['asked'] < self::ENOUGH => null,
                $most >= $sum['right'] + 2 && $most >= 0.4 * $sum['asked'] => __('Most of them chose ":answer". Is the right answer marked?', ['answer' => array_search($most, $sum['wrong'], true)]),
                1 / count($q->options) > $sum['right'] / $sum['asked'] => __('Fewer had it right than by guessing.'),
                $sum['top'][0] >= 5 && $sum['low'][0] >= 5 && $share('low') - $share('top') >= 0.2 => __('Those who did well in the quiz had it wrong more often than the others.'),
                default => null,
            };

            return $why ? [$q->id => $why] : [];
        });
    }

    /**
     * How the questions of each quiz were answered: [quiz => [question => [the right answer it had => numbers]]].
     * The answers are many and a finished one never changes, so a quiz is counted again only when another has finished it.
     */
    private static function counts(array $subjects): array
    {
        $done = Attempt::whereIn('subject_id', $subjects)->whereNotNull('quiz_id')->whereNotNull('done_at');

        return (clone $done)->selectRaw('quiz_id, count(*) as n, max(done_at) as last, sum(score) as sum')->groupBy('quiz_id')->toBase()->get()->mapWithKeys(fn ($of) => [$of->quiz_id => Cache::remember("learn-asked-$of->quiz_id-$of->n-".md5("$of->last $of->sum"), now()->addDays(30), function () use ($done, $of) {
            $done = (clone $done)->where('quiz_id', $of->quiz_id);
            // Those who did well in this quiz, and those who did not: the better half and the other, without the middle.
            $order = (clone $done)->where('out_of', '>', 0)->toBase()->get(['id', 'score', 'out_of'])->sortByDesc(fn ($a) => $a->score / $a->out_of)->pluck('id');
            $half = intdiv($order->count(), 2);
            [$top, $low] = [$order->take($half)->flip(), $half ? $order->take(-$half)->flip() : collect()];
            $counts = [];
            foreach ($done->lazyById(100) as $a) {
                foreach ($a->sheet as $i => $q) {
                    $k = &$counts[$q['id']][$q['options'][$q['right']]];
                    $k ??= ['asked' => 0, 'right' => 0, 'top' => [0, 0], 'low' => [0, 0], 'wrong' => []];
                    $mine = $a->answers[$i] ?? null;
                    $right = (int) ($mine === $q['right']);
                    $k['asked']++;
                    $k['right'] += $right;
                    foreach (['top' => $top, 'low' => $low] as $name => $some) {
                        if (isset($some[$a->id])) {
                            $k[$name] = [$k[$name][0] + 1, $k[$name][1] + $right];
                        }
                    }
                    if (! $right && $mine !== null) {
                        $k['wrong'][$q['options'][$mine]] = ($k['wrong'][$q['options'][$mine]] ?? 0) + 1;
                    }
                    unset($k);
                }
            }

            return $counts;
        })])->all();
    }

    /** The ids of the questions that are in a subject's bank more than once, the same ones one after another. */
    public static function twice(array $subjects): array
    {
        return collect($subjects)->flatMap(fn ($id) => BankQuestion::keys($id)->map(fn ($key, $q) => [$key, $q])->values()->groupBy(0)->filter(fn ($same) => $same->count() > 1)->flatten(1)->pluck(1))->all();
    }

    /**
     * The papers in parts that are not too large to be fetched in one file, by roll.
     *
     * @return Collection<int, Collection<int, Paper>>
     */
    public static function parts(Collection $papers): Collection
    {
        $size = $part = 0;

        return $papers->filter(fn (Paper $p) => $p->files->isNotEmpty())->sortBy(fn (Paper $p) => $p->student->code)->values()->groupBy(function (Paper $p) use (&$size, &$part) {
            $size += $of = $p->files->sum('size');
            if ($size > self::PART && $size > $of) {
                $part++;
                $size = $of;
            }

            return (int) $part;
        })->values();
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
