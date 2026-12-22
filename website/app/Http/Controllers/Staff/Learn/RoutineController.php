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
use App\Support\Local;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

/** The class routine, and the days on which a class is not held. */
class RoutineController extends Controller
{
    public function index(Request $request): View
    {
        $batch = $request->integer('batch') ?: null;
        $from = self::week($request->query('from'));
        $classes = ClassTime::query()->when($batch, fn ($q) => $q->where(fn ($q) => $q->where('batch_id', $batch)
            ->orWhere(fn ($q) => $q->whereNull('batch_id')->whereHas('subject', fn ($q) => $q->where(fn ($q) => $q->doesntHave('batches')->orWhereHas('batches', fn ($q) => $q->whereKey($batch)))))));

        return view('staff.lms.routine', ['days' => ClassTime::days($classes, $from, 7), 'from' => $from, 'batch' => $batch, 'batches' => Batch::orderBy('course')->orderByDesc('name')->get(), 'subjects' => Subject::exists()]);
    }

    /** The Saturday that begins the week of a day. */
    public static function week(mixed $day): CarbonImmutable
    {
        $day = is_string($day) && preg_match('/^\d{4}-\d\d-\d\d$/', $day) && strtotime($day) ? CarbonImmutable::parse($day) : CarbonImmutable::today();

        return $day->subDays(($day->dayOfWeek + 1) % 7)->startOfDay();
    }

    public function edit(Request $request, ?ClassTime $class = null): View
    {
        return view('staff.lms.class', [
            'class' => $class ?? new ClassTime(['weekday' => 0, 'batch_id' => $request->integer('batch') ?: null]), 'day' => self::next($class, $request->query('day')),
            'subjects' => Subject::orderBy('position')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get(), 'teachers' => Teacher::where('is_active', true)->orderBy('name')->get(),
        ]);
    }

    /** The day asked for, or the next on which this class is held. */
    private static function next(?ClassTime $class, mixed $day): ?string
    {
        if (! $class?->exists) {
            return null;
        }
        if (is_string($day) && preg_match('/^\d{4}-\d\d-\d\d$/', $day) && strtotime($day) && $class->falls(CarbonImmutable::parse($day))) {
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
        ], ['ends_at.after' => 'শেষের সময় শুরুর পরে হতে হবে।', 'on_day.required_if' => 'কোন দিন তা দিন।'], ['subject_id' => 'বিষয়', 'starts_at' => 'শুরু', 'ends_at' => 'শেষ', 'link' => 'অনলাইন ক্লাসের লিংক', 'on_day' => 'দিন']);
        $class ??= new ClassTime;
        $new = ! $class->exists;
        $weekly = $data['every'] === 'week';
        unset($data['every']);
        $class->fill(['weekday' => $weekly ? $data['weekday'] : null, 'on_day' => $weekly ? null : $data['on_day']] + $data)->save();
        // Days off that no longer fall on it.
        $class->offs()->get()->reject(fn ($off) => $class->falls($off->day))->each->delete();
        Activity::log($new ? 'যোগ করেছেন' : 'বদলেছেন', 'LMS রুটিন: '.$class->subject->t('name'));

        return redirect()->route('staff.lms.routine', array_filter(['batch' => $class->batch_id, 'from' => $class->on_day?->toDateString()]))->with('ok', $new ? 'ক্লাস যোগ হয়েছে।' : 'সেভ হয়েছে।');
    }

    public function delete(ClassTime $class): RedirectResponse
    {
        $class->delete();
        Activity::log('মুছেছেন', 'LMS রুটিন: '.$class->subject->t('name'));

        return redirect()->route('staff.lms.routine')->with('ok', 'ক্লাসটা রুটিন থেকে মোছা হয়েছে।');
    }

    /** Calls a class off on one day, or takes that back. */
    public function off(Request $request, ClassTime $class): RedirectResponse
    {
        $data = $request->validate(['day' => 'required|date_format:Y-m-d', 'why' => 'nullable|string|max:200']);
        $day = CarbonImmutable::parse($data['day']);
        if (! $class->falls($day)) {
            return back()->with('notice', 'ওই দিন এই ক্লাস নেই।');
        }
        $on = $request->boolean('back');
        $on ? $class->offs()->whereDate('day', $day)->delete() : $this->cancel($class, $day, $data['why'] ?? null);
        Activity::log($on ? 'ফিরিয়ে এনেছেন' : 'বাতিল করেছেন', 'LMS ক্লাস: '.$class->subject->t('name').', '.Local::date($day));

        return redirect()->route('staff.lms.routine', ['from' => $data['day']])->with('ok', $on ? 'ক্লাসটা আবার হবে।' : 'ক্লাসটা বাতিল হয়েছে।');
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

    /** A holiday: every class of the day is off. */
    public function holiday(Request $request): RedirectResponse
    {
        $data = $request->validate(['day' => 'required|date_format:Y-m-d', 'why' => 'nullable|string|max:200'], [], ['day' => 'দিন']);
        $day = CarbonImmutable::parse($data['day']);
        $classes = ClassTime::all()->filter(fn ($c) => $c->falls($day));
        foreach ($classes as $class) {
            $this->cancel($class, $day, $data['why'] ?? null);
        }
        if ($classes->isNotEmpty()) {
            Activity::log('বাতিল করেছেন', 'LMS: '.Local::date($day).' তারিখের সব ক্লাস');
        }

        return redirect()->route('staff.lms.routine', ['from' => $data['day']])->with($classes->isEmpty() ? 'notice' : 'ok', $classes->isEmpty() ? 'ওই দিন কোনো ক্লাস নেই।' : Local::digits($classes->count()).'টা ক্লাস বাতিল হয়েছে।');
    }
}
