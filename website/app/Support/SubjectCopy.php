<?php

namespace App\Support;

use App\Models\Learn\File;
use App\Models\Learn\Quiz;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** The same subject once more, for a new session: its lessons and what goes with them, without anything the trainees did. */
class SubjectCopy
{
    // Without a first day the assignments and quizzes stand so many days ahead.
    private const AHEAD = 30;

    /** The first date in a subject: of a lesson that opens, an assignment or a quiz. */
    public static function first(Subject $of): ?CarbonImmutable
    {
        return collect([$of->lessons()->min('opens_on'), Task::where('subject_id', $of->id)->min('due_on'), Quiz::where('subject_id', $of->id)->min('opens_at')])->filter()->map(fn ($d) => CarbonImmutable::parse($d)->startOfDay())->min();
    }

    /**
     * Hidden until it is shown. Assignments and quizzes are hidden too. All dates move so that the first one falls on $begins.
     *
     * @param  array{name: ?string, name_en: ?string}  $names
     * @param  list<string>  $what  materials, tasks and bank (with the quizzes)
     */
    public static function make(Subject $from, array $names, array $batches, array $what, ?CarbonImmutable $begins): Subject
    {
        $first = $begins ? self::first($from) : null;
        $days = $first ? (int) $first->diffInDays($begins) : null;
        $files = [];
        $file = function (?File $of) use (&$files) {
            return $of ? ($files[] = $of->twin())->id : null;
        };
        try {
            return DB::transaction(function () use ($from, $names, $batches, $what, $days, $file) {
                $to = $from->replicate()->fill($names + ['is_published' => false, 'position' => 1 + (int) Subject::max('position')]);
                $to->save();
                $to->batches()->sync($batches);
                $to->teachers()->sync($from->teachers()->pluck('learn_teachers.id'));
                $chapters = $lessons = $bank = [];
                foreach ($from->chapters()->with('lessons.file')->get() as $chapter) {
                    $chapters[$chapter->id] = $to->chapters()->create($chapter->only('title', 'title_en', 'position'))->id;
                    foreach ($chapter->lessons as $lesson) {
                        $new = $lesson->replicate()->fill(['chapter_id' => $chapters[$chapter->id], 'file_id' => $file($lesson->file), 'opens_on' => $days === null ? null : $lesson->opens_on?->addDays($days)]);
                        $new->save();
                        $lessons[$lesson->id] = $new->id;
                    }
                }
                foreach (in_array('materials', $what) ? $from->materials()->with('file', 'source')->orderBy('id')->get() : [] as $m) {
                    $m->replicate()->fill(['subject_id' => $to->id, 'lesson_id' => $lessons[$m->lesson_id] ?? null, 'file_id' => $file($m->file), 'original_id' => $file($m->source)])->save();
                }
                foreach (in_array('tasks', $what) ? Task::where('subject_id', $from->id)->with('file')->orderBy('id')->get() : [] as $t) {
                    $t->replicate()->fill(['subject_id' => $to->id, 'batch_id' => null, 'file_id' => $file($t->file), 'is_published' => false, 'due_on' => $days === null ? today()->addDays(self::AHEAD) : $t->due_on->addDays($days)])->save();
                }
                if (in_array('bank', $what)) {
                    foreach ($from->bank()->orderBy('id')->get() as $q) {
                        $new = $q->replicate(['fine_at'])->fill(['subject_id' => $to->id, 'chapter_id' => $chapters[$q->chapter_id] ?? null]);
                        $new->save();
                        $bank[$q->id] = $new->id;
                    }
                    foreach (Quiz::where('subject_id', $from->id)->with('questions:id')->orderBy('id')->get() as $quiz) {
                        $move = $days ?? (int) $quiz->opens_at->startOfDay()->diffInDays(today()->addDays(self::AHEAD));
                        $new = $quiz->replicate()->fill(['subject_id' => $to->id, 'batch_id' => null, 'is_published' => false, 'opens_at' => $quiz->opens_at->addDays($move), 'closes_at' => $quiz->closes_at->addDays($move)]);
                        $new->save();
                        $new->questions()->sync(array_values(array_intersect_key($bank, $quiz->questions->keyBy('id')->all())));
                    }
                }

                return $to;
            });
        } catch (Throwable $e) {
            // Their rows are gone already, not what is on the disk.
            array_map(fn ($one) => $one->drop(), $files);
            throw $e;
        }
    }
}
