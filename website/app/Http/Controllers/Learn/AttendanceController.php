<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Leave;
use App\Models\Learn\MeetDay;
use App\Models\Learn\RollCall;
use App\Models\Learn\Subject;
use App\Support\Calendar;
use App\Support\Learn;
use App\Support\MeetRoll;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\View\View;

/** A trainee's own attendance, and a teacher's roll call. */
class AttendanceController extends Controller
{
    public function index(): View
    {
        $me = Learn::me();
        $mine = fn ($q) => $q->where('x.student_id', $me->id);
        $sums = RollCall::sums('subject_id', $mine);

        return view('learn.attendance', ['online' => MeetDay::whereHas('call.students', $own = fn ($q) => $q->whereKey($me->id))->with(['subject', 'guests', 'call.students' => $own])->orderByDesc('day')->orderByDesc('from')->limit(20)->get(),
            'sums' => $sums, 'subjects' => Subject::whereKey($sums->keys())->orderBy('position')->get(),
            'missed' => RollCall::whereIn('id', RollCall::marks($mine)->where('state', 'a')->select('call_id'))->with('subject')->orderByDesc('day')->limit(30)->get()]);
    }

    /** The roll call of a class of the routine on one of its days, today or before. */
    public function call(Request $request, int $class, string $date): View|RedirectResponse
    {
        $me = Learn::me();
        $day = Calendar::day($date);
        $class = $day ? ClassTime::days($me, $day, 1)->first()->firstWhere('id', $class) : null;
        abort_if(! $class || $class->off || $day->isFuture(), 404);
        $students = $class->subject->studying()->when($class->batch_id, fn ($q) => $q->where('batch_id', $class->batch_id))->orderBy('code')->get();
        $call = RollCall::where('class_id', $class->id)->whereDate('day', $day)->first();
        $held = MeetDay::at($class, $day->toDateString());
        if ($request->isMethod('GET')) {
            $leaves = Leave::between($day, $day)->whereIn('student_id', $students->modelKeys())->pluck('student_id');

            return view('learn.teacher.call', ['class' => $class, 'day' => $day, 'students' => $students, 'call' => $call, 'leaves' => $leaves, 'held' => $held, 'filled' => $held && (! $call || $held->roll_call_id === $call->id), 'unknown' => $held?->unknown() ?? collect(),
                // Those with leave are taken to be away until the teacher says otherwise.
                'was' => ($call ? $call->students()->pluck('state', 'learn_students.id') : collect())->union($leaves->mapWithKeys(fn ($id) => [$id => 'a']))->union($held ? $students->mapWithKeys(fn ($s) => [$s->id => MeetRoll::state($held, $s->id)]) : [])]);
        }
        $given = (array) $request->input('state');
        $states = $students->mapWithKeys(fn ($s) => [$s->id => ['state' => is_string($given[$s->id] ?? null) && isset(RollCall::states()[$given[$s->id]]) ? $given[$s->id] : null]]);
        if ($states->isEmpty() || $states->contains('state', null)) {
            return back()->withInput()->withErrors(['state' => __('Please mark everyone.')]);
        }
        DB::transaction(function () use ($call, $class, $day, $states, $me) {
            $call ??= RollCall::createOrFirst(['class_id' => $class->id, 'day' => $day->toDateString()], ['subject_id' => $class->subject_id, 'starts_at' => $class->starts_at, 'who' => $me->called()]);
            // What it was before stays, with who changed it.
            foreach ($call->students()->lockForUpdate()->get() as $student) {
                $now = $states[$student->id]['state'] ?? $student->pivot->state;
                $now === $student->pivot->state || $call->changes()->create(['student_id' => $student->id, 'was' => $student->pivot->state, 'now' => $now, 'why' => '', 'who' => mb_substr($me->called(), 0, 150)]);
            }
            // Someone who has left the batch since then keeps what was marked.
            $call->students()->syncWithoutDetaching($states->all());
            $call->update(['who' => $me->called()]);
        });

        return redirect()->route('learn.routine', ['from' => $day->toDateString()])->with('ok', __('The attendance is saved.'));
    }
}
