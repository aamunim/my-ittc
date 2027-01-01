<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\ClassMove;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Holiday;
use App\Models\Learn\MeetFind;
use App\Models\Learn\RollCall;
use App\Support\Calendar;
use App\Support\ClassMoves;
use App\Support\Learn;
use App\Support\Local;
use App\Support\MeetFinds;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

/** A teacher moves one class of one day, and says which class it was that was held on another day. */
class MoveController extends Controller
{
    /** The class that stands in the routine on this day, and that day. */
    private function one(int $class, string $date): array
    {
        $one = ClassMoves::find($class, $date, Learn::me()) ?? abort(404);
        $at = $one->move?->at()->toDateString() ?? $date;
        abort_unless(ClassMoves::canMove($one, $at), 404);

        return [$one, CarbonImmutable::parse($date)];
    }

    public function edit(Request $request, int $class, string $date): View
    {
        [$one, $day] = $this->one($class, $date);
        $today = CarbonImmutable::today();
        $count = max(ClassMoves::DAYS, (int) $today->diffInDays($day) + 7);
        $holidays = Holiday::between($today, $today->addDays($count - 1))->get();
        $quick = ClassMoves::quick($one, $day);
        $move = $one->move;
        // What is pressed at first: where it is now, or the likeliest.
        [$to, $at] = $move ? [$move->to_day, Calendar::minutes($move->starts_at)] : [$quick[0][1] ?? $today->addDay(), $quick[0][2] ?? Calendar::minutes($one->usual())];

        return view('learn.teacher.move', [
            'class' => $one, 'day' => $day, 'move' => $move, 'quick' => $quick, 'length' => ClassMoves::length($one), 'usual' => Calendar::minutes($one->usual()),
            'to' => $to ?? $quick[0][1] ?? $today->addDay(), 'at' => $at, 'none' => $move && ! $move->to_day, 'why' => $move?->why,
            'days' => array_map(fn ($i) => (object) ['day' => $d = $today->addDays($i), 'note' => $d->isSameDay($day) ? __('routine') : ($holidays->first(fn ($h) => $h->has($d)) ? __('holiday') : null), 'taken' => ClassMoves::isTaken($one, $day, $d)], range(0, $count - 1)),
            'busy' => ClassMoves::busy($one, $date, $today, $count), 'told' => ClassMoves::trainees($one)->count(),
            'about' => collect([ClassMove::dayName($day).', '.ClassTime::time($one->usual()), $one->batch?->label()])->filter()->join(', '),
        ]);
    }

    public function save(Request $request, int $class, string $date): RedirectResponse
    {
        [$one, $day] = $this->one($class, $date);
        $data = $request->validate(['none' => 'nullable|boolean', 'to' => 'exclude_if:none,1|required|date_format:Y-m-d', 'at' => 'exclude_if:none,1|required|date_format:H:i', 'why' => 'nullable|string|max:200', 'sure' => 'nullable|boolean'], [], ['to' => __('Day'), 'at' => __('Starts at')]);
        $length = ClassMoves::length($one);
        $n = ClassMoves::trainees($one)->count();
        $who = Learn::me()->called();
        if ($data['none'] ?? false) {
            ClassMoves::put($one, $day, null, $one->usual(), ClassMoves::clock(Calendar::minutes($one->usual()) + $length), $data['why'] ?? null, $who, Learn::me());

            return redirect()->route('learn.today')->with('ok', __('Saved. The trainees are told that the day comes later.'));
        }
        $to = CarbonImmutable::parse($data['to']);
        $at = Calendar::minutes($data['at']);
        $wrong = match (true) {
            $to->isSameDay($day) && $at === Calendar::minutes($one->usual()) && ! $one->move => __('This is its time in the routine. Choose another.'),
            $to->gt(today()->addDays(ClassMoves::AHEAD + 7)) => __('That day is too far ahead.'),
            ! ClassMoves::isAhead($to, $at) => __('This time is over. Choose a later one.'),
            $at + $length > 24 * 60 => __('The class has to end on the same day.'),
            ClassMoves::isTaken($one, $day, $to) => __('The same class is already held on that day. Choose another day.'),
            default => null,
        };
        if ($wrong) {
            throw ValidationException::withMessages(['at' => $wrong]);
        }
        $clash = ClassMoves::clash(ClassMoves::busy($one, $date, $to, 1)[$to->toDateString()], $at, $length);
        if ($clash && ! $request->boolean('sure')) {
            throw ValidationException::withMessages(['sure' => $clash[0].($clash[1] === null ? '' : ' '.__(':time is free.', ['time' => ClassTime::time(ClassMoves::clock($clash[1]))]))]);
        }
        // Chosen by hand: back where it belongs.
        if ($to->isSameDay($day) && $at === Calendar::minutes($one->usual())) {
            return $this->back($class, $date);
        }
        ClassMoves::put($one, $day, $to, $data['at'], ClassMoves::clock($at + $length), $data['why'] ?? null, $who, Learn::me());

        return redirect()->route('learn.today')->with('ok', trans_choice('Moved. :n trainee is told.|Moved. :n trainees are told.', $n, ['n' => Local::digits($n)]));
    }

    public function back(int $class, string $date): RedirectResponse
    {
        [$one, $day] = $this->one($class, $date);
        ClassMoves::back($one, $day, Learn::me());

        return redirect()->route('learn.today')->with('ok', __('As in the routine again. The trainees are told.'));
    }

    // ---- a class held on a day without one

    public function held(int $id): View|RedirectResponse
    {
        $find = MeetFind::of(Learn::me())->with('meet')->findOrFail($id);
        if ($find->isDone()) {
            return redirect()->route('learn.routine', ['from' => $find->day->toDateString()]);
        }

        return view('learn.teacher.held', ['find' => $find, 'choices' => MeetFinds::choices($find)]);
    }

    public function answer(Request $request, int $id): RedirectResponse
    {
        $find = MeetFind::of(Learn::me())->with('meet')->findOrFail($id);
        $pick = (string) $request->input('pick');
        $one = in_array($pick, ['none', 'extra']) ? null : (MeetFinds::choices($find)->first(fn ($x) => "{$x->class->id}/$x->day" === $pick) ?? ($find->isDone() ? null : abort(404)));
        if ($find->isDone() || ! $find->answered($one ? 'class' : $pick)) {
            return redirect()->route('learn.today')->with('notice', __('This is answered already.'));
        }
        if ($pick === 'none') {
            return redirect()->route('learn.today')->with('ok', __('It is not counted.'));
        }
        if ($one) {
            MeetFinds::wasClass($find, $one->class, CarbonImmutable::parse($one->day), Learn::me()->called());
        }
        $class = $one?->class->id ?? MeetFinds::wasExtra($find)->id;
        $day = $find->day->toDateString();
        $filled = RollCall::where('class_id', $class)->whereDate('day', $day)->exists();

        return redirect()->route('learn.call', [$class, $day])->with('ok', $filled ? __('The attendance is filled in from Google Meet.') : __('Saved. Please look at the attendance.'));
    }
}
