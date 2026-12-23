<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassOff;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Notice;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use App\Support\Calendar;
use App\Support\Learn;
use App\Support\Local;
use App\Support\Panel;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

/** The class routine, and the days on which a class is not held. */
class RoutineController extends Controller
{
    public function index(Request $request): View
    {
        $batch = $request->integer('batch') ?: null;
        $day = Calendar::day($request->query('day'));
        $from = self::week($day?->toDateString() ?? $request->query('from'));
        $all = ClassTime::days(ClassTime::with('subject.batches'), $from, 7);
        // A clash counts too when the other class is one of another batch.
        $clashes = Calendar::clashes($all);
        $mine = fn ($c) => ! $batch || ($of = Calendar::batches($c)) === null || in_array($batch, $of);
        $week = $all->map(fn ($classes) => Calendar::place($classes->filter($mine)->values()));
        // Friday is there when something is held on it.
        $week = $week->reject(fn ($classes, $date) => $classes->isEmpty() && CarbonImmutable::parse($date)->isFriday() && $date !== $day?->toDateString());
        $days = $day ? $week->only($day->toDateString()) : $week;

        return view('staff.lms.routine', ['week' => $week->keys(), 'days' => $days, 'hours' => Calendar::hours($days), 'from' => $from, 'day' => $day, 'batch' => $batch,
            'clashes' => array_filter($clashes, fn ($x) => isset($days[$x->day]) && ($mine($x->one) || $mine($x->two))),
            'batches' => Batch::orderBy('course')->orderByDesc('name')->get(), 'subjects' => Subject::exists()]);
    }

    /** The Saturday that begins the week of a day. */
    public static function week(mixed $day): CarbonImmutable
    {
        $day = Calendar::day($day) ?? CarbonImmutable::today();

        return $day->subDays(($day->dayOfWeek + 1) % 7)->startOfDay();
    }

    public function edit(Request $request, ?ClassTime $class = null): View
    {
        // A new one begins where the calendar was pressed.
        $on = Calendar::day($request->query('on'));
        $at = is_string($at = $request->query('at')) && preg_match('/^([01]\d|2[0-2]):[0-5]\d$/', $at) ? CarbonImmutable::parse($at) : null;

        return Panel::beside('staff.lms.pane-class-form', [
            'class' => $class ?? new ClassTime(['weekday' => $on->dayOfWeek ?? 0, 'batch_id' => $request->integer('batch') ?: null, 'starts_at' => $at?->format('H:i'), 'ends_at' => $at?->addHour()->format('H:i')]), 'day' => self::next($class, $request->query('day')),
            'subjects' => Subject::orderBy('position')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get(), 'teachers' => Teacher::where('is_active', true)->orderBy('name')->get(),
        ], $class ? __('Change the class') : __('New class'), [__('Routine'), route('staff.lms.routine')]);
    }

    /** The day asked for, or the next on which this class is held. */
    private static function next(?ClassTime $class, mixed $day): ?string
    {
        if (! $class?->exists) {
            return null;
        }
        if (($asked = Calendar::day($day)) && $class->falls($asked)) {
            return $day;
        }

        return $class->on_day?->toDateString() ?? collect(range(0, 6))->map(fn ($i) => today()->addDays($i))->first(fn ($d) => $class->falls($d))->toDateString();
    }

    public function save(Request $request, ?ClassTime $class = null): RedirectResponse
    {
        $data = $request->validate([
            'subject_id' => ['required', Rule::exists('learn_subjects', 'id')], 'batch_id' => ['nullable', Rule::exists('learn_batches', 'id')], 'teacher_id' => ['nullable', Rule::exists('learn_teachers', 'id')],
            'every' => ['required', Rule::in(['week', 'once'])], 'weekday' => 'required_if:every,week|nullable|integer|between:0,6', 'on_day' => 'required_if:every,once|nullable|date',
            'starts_at' => 'required|date_format:H:i', 'ends_at' => 'required|date_format:H:i|after:starts_at', 'room' => 'nullable|string|max:100', 'link' => 'nullable|string|max:500|url:https',
        ], ['ends_at.after' => __('The end must be after the start.'), 'on_day.required_if' => __('Give the day.')], ['subject_id' => __('Subject'), 'starts_at' => __('Begins'), 'ends_at' => __('Ends'), 'link' => __('Link of the online class'), 'on_day' => __('Day')]);
        $class ??= new ClassTime;
        $new = ! $class->exists;
        $weekly = $data['every'] === 'week';
        unset($data['every']);
        $class->fill(['weekday' => $weekly ? $data['weekday'] : null, 'on_day' => $weekly ? null : $data['on_day']] + $data)->save();
        // Days off that no longer fall on it.
        $class->offs()->get()->reject(fn ($off) => $class->falls($off->day))->each->delete();
        Activity::log($new ? 'added' : 'changed', __('LMS routine: :name', ['name' => $class->subject->t('name')]));

        return redirect()->route('staff.lms.routine', array_filter(['batch' => $class->batch_id, 'from' => $class->on_day?->toDateString()]))->with('ok', $new ? __('The class is added.') : __('Saved.'));
    }

    /** Drags it to another time or day; it stays as long as it was. One of every week moves for all weeks. */
    public function move(Request $request, ClassTime $class): RedirectResponse
    {
        $data = $request->validate(['day' => 'required|date_format:Y-m-d', 'starts_at' => 'required|date_format:H:i']);
        $day = CarbonImmutable::parse($data['day']);
        $ends = Calendar::minutes($data['starts_at']) + Calendar::minutes($class->ends_at) - Calendar::minutes($class->starts_at);
        if ($ends >= 24 * 60) {
            throw ValidationException::withMessages(['starts_at' => __('The class has to end on the same day.')]);
        }
        // The days off stay: when it is dragged back, they are its own again.
        $class->update(($class->on_day ? ['on_day' => $day] : ['weekday' => $day->dayOfWeek]) + ['starts_at' => $data['starts_at'], 'ends_at' => sprintf('%02d:%02d', intdiv($ends, 60), $ends % 60)]);
        Activity::often('changed', __('LMS routine: :name', ['name' => $class->subject->t('name')]));
        $where = ['name' => $class->subject->t('name'), 'day' => $class->on_day ? Local::shortDate($day) : Learn::day($day), 'time' => ClassTime::time($class->starts_at)];

        return back()->with('ok', $class->on_day ? __(':name is now on :day at :time.', $where) : __(':name is now every :day at :time.', $where));
    }

    public function delete(ClassTime $class): RedirectResponse
    {
        $class->delete();
        Activity::log('deleted', __('LMS routine: :name', ['name' => $class->subject->t('name')]));

        return redirect()->route('staff.lms.routine')->with('ok', __('The class is deleted from the routine.'));
    }

    /** Calls a class off on one day, or takes that back. */
    public function off(Request $request, ClassTime $class): RedirectResponse
    {
        $data = $request->validate(['day' => 'required|date_format:Y-m-d', 'why' => 'nullable|string|max:200']);
        $day = CarbonImmutable::parse($data['day']);
        if (! $class->falls($day)) {
            return back()->with('notice', __('This class is not held on that day.'));
        }
        $on = $request->boolean('back');
        $on ? $class->offs()->whereDate('day', $day)->delete() : $this->cancel($class, $day, $data['why'] ?? null);
        Activity::log($on ? 'brought back' : 'cancelled', __('LMS class: :name, :day', ['name' => $class->subject->t('name'), 'day' => Local::date($day)]));

        return redirect()->route('staff.lms.routine', ['from' => $data['day']])->with('ok', $on ? __('The class will be held after all.') : __('The class is cancelled.'));
    }

    /** Calls it off and tells those who would come. */
    private function cancel(ClassTime $class, CarbonImmutable $day, ?string $why): void
    {
        $off = ClassOff::updateOrCreate(['class_id' => $class->id, 'day' => $day], ['why' => $why]);
        if (! $off->wasRecentlyCreated || $day->isPast() && ! $day->isToday()) {
            return;
        }
        $data = ['name' => $class->subject->names(), 'day' => $day->toDateString(), 'go' => ['routine']];
        Notice::tell('student', $class->subject->students()->when($class->batch_id, fn ($q, $id) => $q->where('batch_id', $id))->pluck('id'), 'off', $data);
        Notice::tell('teacher', $class->teacher_id ? [$class->teacher_id] : $class->subject->teachers()->pluck('learn_teachers.id'), 'off', $data);
    }

    public function holidayForm(Request $request): View
    {
        return Panel::beside('staff.lms.pane-holiday', ['day' => Calendar::day($request->query('day')) ?? today()], __('Holiday'), [__('Routine'), route('staff.lms.routine')]);
    }

    /** A holiday: every class of the day is off. */
    public function holiday(Request $request): RedirectResponse
    {
        $data = $request->validate(['day' => 'required|date_format:Y-m-d', 'why' => 'nullable|string|max:200'], [], ['day' => __('Day')]);
        $day = CarbonImmutable::parse($data['day']);
        $classes = ClassTime::all()->filter(fn ($c) => $c->falls($day));
        foreach ($classes as $class) {
            $this->cancel($class, $day, $data['why'] ?? null);
        }
        if ($classes->isNotEmpty()) {
            Activity::log('cancelled', __('LMS: all classes of :day', ['day' => Local::date($day)]));
        }

        return redirect()->route('staff.lms.routine', ['from' => $data['day']])->with($classes->isEmpty() ? 'notice' : 'ok', $classes->isEmpty() ? __('There are no classes on that day.') : trans_choice(':classes class cancelled.|:classes classes cancelled.', $classes->count(), ['classes' => Local::digits($classes->count())]));
    }
}
