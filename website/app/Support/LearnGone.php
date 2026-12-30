<?php

namespace App\Support;

use App\Models\Learn\Batch;
use App\Models\Learn\Quiz;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Task;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** Trainees and batches of the LMS that MY ITTC no longer has: those tried out before real use, mostly. */
class LearnGone
{
    /** At most this many trainees in one go, so the page answers in time. */
    public const MOST = 60;

    /**
     * Who and what is gone, asked of MY ITTC now, as the signed-in staff member. Null when it does not take
     * them for staff: it would then show them nobody, and everyone would look gone.
     *
     * @return array{students: Collection, batches: Collection, left: int}|null left: how many trainees MY ITTC has
     */
    public static function find(StaffAuth $auth, string $token): ?array
    {
        if (! $auth->isStaff($token)) {
            return null;
        }
        $there = array_flip(array_map(strtolower(...), array_column($auth->rows($token, 'students', ['select' => 'id', 'order' => 'id']), 'id')));
        $named = [];
        foreach ($auth->rows($token, 'batches', ['select' => 'id,name,courses(name)', 'order' => 'id']) as $one) {
            $named[self::name($one['courses']['name'] ?? '', $one['name'] ?? '')] = true;
        }
        $students = Student::with('batch')->orderBy('code')->get()->reject(fn ($s) => isset($there[strtolower($s->ittc_id)]))->values();
        // A batch goes when none of its trainees stays, and none who stays handed in work or took a quiz set for it.
        $stay = fn ($q) => $q->whereNotIn('student_id', $students->modelKeys());
        $batches = Batch::whereDoesntHave('students', fn ($q) => $q->whereKeyNot($students->modelKeys()))->orderBy('course')->orderBy('name')->get()
            ->reject(fn ($b) => isset($named[self::name($b->course, $b->name)]) || Task::where('batch_id', $b->id)->whereHas('papers', $stay)->exists() || Quiz::where('batch_id', $b->id)->whereHas('attempts', $stay)->exists())->values();

        return ['students' => $students, 'batches' => $batches, 'left' => count($there)];
    }

    /** Into the trash, with all their work. The last to go is the first to be brought back: a batch before those who were in it. */
    public static function drop(Collection $students, Collection $batches): void
    {
        $calls = [];
        foreach ($students as $s) {
            array_push($calls, ...DB::table('learn_roll_call_student')->where('student_id', $s->id)->pluck('roll_call_id'));
            Bin::drop($s, 'trainee', $s->name, __('Roll :code', ['code' => $s->code]));
        }
        // A roll call nobody is left in says nothing, but would count as a class held.
        foreach (RollCall::whereKey(array_unique($calls))->whereDoesntHave('students')->with('subject')->get() as $call) {
            Bin::drop($call, 'call', $call->subject->t('name').', '.Local::shortDate($call->day));
        }
        foreach ($batches as $b) {
            // Without its batch, work would be everyone's.
            foreach ([Task::class => 'task', Quiz::class => 'quiz'] as $model => $kind) {
                foreach ($model::where('batch_id', $b->id)->with('subject')->get() as $one) {
                    Bin::drop($one, $kind, $one->t('title'), $one->subject->t('name'));
                }
            }
            Bin::drop($b, 'batch', $b->label());
        }
    }

    private static function name(?string $course, ?string $batch): string
    {
        return mb_strtolower(mb_substr(trim((string) $course), 0, 150)."\n".mb_substr(trim((string) $batch), 0, 150));
    }
}
