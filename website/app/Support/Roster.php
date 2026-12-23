<?php

namespace App\Support;

use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Contact;
use App\Models\Learn\Leave;
use App\Models\Learn\Lesson;
use App\Models\Learn\Paper;
use App\Models\Learn\Question;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/** The trainees and the teachers, each with how they are doing, for staff. */
class Roster
{
    // What the trainees can be put in order by.
    public const ORDERS = ['code', 'name', 'seen', 'share', 'attends', 'overdue'];

    /** Every active trainee, by roll: "share" is how much of the open lessons is finished and "attends" how often they came, in per cent or null, "why" the reasons for a call, "call" the last one made and "leave" the one that is running. */
    public static function trainees(): Collection
    {
        $students = AtRisk::look();
        $came = RollCall::sums('student_id', fn ($q) => $q);
        $lessons = Lesson::open()->join('learn_chapters as c', 'c.id', '=', 'learn_lessons.chapter_id')->join('learn_subjects as s', 's.id', '=', 'c.subject_id')->where('s.is_published', true);
        $open = (clone $lessons)->selectRaw('c.subject_id, count(*) as n')->groupBy('c.subject_id')->toBase()->pluck('n', 'subject_id');
        $done = $lessons->join('learn_progress as p', 'p.lesson_id', '=', 'learn_lessons.id')->whereNotNull('p.done_at')
            ->selectRaw('p.student_id, c.subject_id, count(*) as n')->groupBy('p.student_id', 'c.subject_id')->toBase()->get()->groupBy('student_id')->map(fn ($rows) => $rows->pluck('n', 'subject_id'));
        $subjects = Subject::whereKey($open->keys())->with('batches:id')->get();
        $of = Batch::pluck('id')->push(0)->mapWithKeys(fn ($id) => [$id => $subjects->filter(fn ($s) => $s->batches->isEmpty() || $s->batches->contains('id', $id))->modelKeys()]);

        $calls = Contact::last();
        $leaves = Leave::between(today(), today())->orderBy('to_day')->get()->keyBy('student_id');

        return $students->each(function (Student $s) use ($came, $open, $done, $of, $calls, $leaves) {
            $s->setAttribute('call', $calls[$s->id] ?? null);
            $s->setAttribute('leave', $leaves[$s->id] ?? null);
            $mine = $of[$s->batch_id ?? 0];
            $all = $open->only($mine)->sum();
            $s->setAttribute('share', $all ? (int) round(100 * ($done[$s->id] ?? collect())->only($mine)->sum() / $all) : null);
            $s->setAttribute('attends', ($came[$s->id] ?? null)?->percent);
        });
    }

    /** In this order; those of whom it is not known come last either way. */
    public static function sort(Collection $trainees, string $by, bool $down): Collection
    {
        $value = fn (Student $s) => match ($by) {
            'seen' => $s->seen_at?->timestamp,
            'name' => mb_strtolower($s->name),
            default => $s->$by,
        };
        [$none, $known] = $trainees->partition(fn ($s) => $value($s) === null);

        return $known->sortBy($value, SORT_NATURAL, $down)->concat($none)->values();
    }

    /** The teachers with what waits for each: "papers", the days the "oldest" paper has waited, "questions", and how many classes a "week" has. */
    public static function teachers(): Collection
    {
        $papers = Paper::where('state', 'sent')->join('learn_tasks as t', 't.id', '=', 'task_id')->selectRaw('t.subject_id, count(*) as n, min(sent_at) as oldest')->groupBy('t.subject_id')->toBase()->get()->keyBy('subject_id');
        $questions = Question::doesntHave('answers')->selectRaw('subject_id, count(*) as n')->groupBy('subject_id')->pluck('n', 'subject_id');
        $classes = ClassTime::whereNull('on_day')->get(['subject_id', 'teacher_id']);

        return Teacher::with('subjects')->orderByDesc('is_active')->orderBy('name')->get()->each(function (Teacher $t) use ($papers, $questions, $classes) {
            $ids = $t->subjects->modelKeys();
            $oldest = $papers->only($ids)->min('oldest');
            $t->setAttribute('papers', (int) $papers->only($ids)->sum('n'));
            $t->setAttribute('oldest', $oldest ? (int) Carbon::parse($oldest)->diffInDays(now()) : 0);
            $t->setAttribute('questions', (int) $questions->only($ids)->sum());
            $t->setAttribute('week', $classes->filter(fn ($c) => $c->teacher_id ? $c->teacher_id === $t->id : in_array($c->subject_id, $ids))->count());
        });
    }

    /** "Today", "3 days ago", or that they never came. */
    public static function ago(mixed $seen): string
    {
        $days = $seen ? (int) $seen->copy()->startOfDay()->diffInDays(today()) : null;

        return match ($days) {
            null => __('Not yet'),
            0 => __('Today'),
            1 => __('Yesterday'),
            default => trans_choice(':seenat day ago|:seenat days ago', $days, ['seenat' => Local::digits($days)]),
        };
    }
}
