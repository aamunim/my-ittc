<?php

namespace App\Support;

use App\Models\Learn\Paper;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Task;
use Illuminate\Support\Collection;

/** The trainees worth a call: long away, work not handed in, or often absent. */
class AtRisk
{
    public const AWAY = 14; // days without a visit

    private const MISSED = 2; // assignments

    private const LAST = 60; // days that are looked at

    private const CLASSES = 4; // fewer roll calls than this say nothing

    /** Those with the most reasons first. */
    public static function all(): Collection
    {
        return self::look()->filter(fn ($s) => $s->why)->sortByDesc(fn ($s) => count($s->why))->values();
    }

    /** Every active trainee, by roll, with the reasons in "why", a list. */
    public static function look(): Collection
    {
        $from = today()->subDays(self::LAST);
        $students = Student::where('is_active', true)->with('batch')->orderBy('code')->get();
        $tasks = Task::where('is_published', true)->where('due_on', '<', today()->toDateString())->where('due_on', '>=', $from->toDateString())->whereHas('subject', fn ($q) => $q->where('is_published', true))->with('subject.batches', 'extensions')->get();
        $papers = Paper::whereIn('task_id', $tasks->modelKeys())->get(['student_id', 'task_id'])->groupBy('student_id')->map(fn ($p) => $p->pluck('task_id')->flip());
        $calls = RollCall::sums('student_id', fn ($q) => $q->where('day', '>=', $from->toDateString()));

        return $students->each(function (Student $s) use ($tasks, $papers, $calls) {
            $why = [];
            if ($s->is_finished) {
                return $s->setAttribute('why', $why);
            }
            if ($s->seen_at && ($days = (int) $s->seen_at->diffInDays(now())) >= self::AWAY) {
                $why[] = trans_choice(':days day away from the LMS|:days days away from the LMS', $days, ['days' => Local::digits($days)]);
            }
            $missed = $tasks->filter(fn ($t) => ($t->batch_id === null || $t->batch_id === $s->batch_id) && ($t->subject->batches->isEmpty() || $t->subject->batches->contains('id', $s->batch_id)) && ! isset($papers[$s->id][$t->id]) && $t->lateBy($s))->count();
            if ($missed >= self::MISSED) {
                $why[] = trans_choice(':missed assignment not handed in|:missed assignments not handed in', $missed, ['missed' => Local::digits($missed)]);
            }
            if (($c = $calls[$s->id] ?? null) && $c->all >= self::CLASSES && $c->percent < RollCall::LOW) {
                $why[] = __('Attendance :percent%', ['percent' => Local::digits($c->percent)]);
            }
            $s->setAttribute('why', $why);
        });
    }
}
