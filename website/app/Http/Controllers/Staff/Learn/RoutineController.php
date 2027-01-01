<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassCover;
use App\Models\Learn\ClassMove;
use App\Models\Learn\ClassOff;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Holiday;
use App\Models\Learn\Notice;
use App\Models\Learn\Phone;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use App\Support\Bin;
use App\Support\Calendar;
use App\Support\ClassMoves;
use App\Support\Learn;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Results;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use RuntimeException;

/** The class routine, and the days on which a class is not held. */
class RoutineController extends Controller
{
    public function index(Request $request): View
    {
        [$batch, $teacher, $room] = self::whose($request);
        $day = Calendar::day($request->query('day'));
        $from = self::week($day?->toDateString() ?? $request->query('from'));
        $all = ClassTime::days(ClassTime::with('subject.batches'), $from, 7);
        // A clash counts too when the other class is one of another batch.
        $clashes = Calendar::clashes($all);
        $mine = self::only($batch, $teacher, $room);
        $week = $all->map(fn ($classes) => Calendar::place($classes->filter($mine)->values()));
        // Friday is there when something is held on it.
        $week = $week->reject(fn ($classes, $date) => $classes->isEmpty() && CarbonImmutable::parse($date)->isFriday() && $date !== $day?->toDateString());
        $days = $day ? $week->only($day->toDateString()) : $week;

        return view('staff.lms.routine', ['week' => $week->keys(), 'days' => $days, 'hours' => Calendar::hours($days), 'from' => $from, 'day' => $day, 'batch' => $batch, 'holidays' => Holiday::between($day ?? $from, $day ?? $from->addDays(6))->get(),
            'clashes' => array_filter($clashes, fn ($x) => isset($days[$x->day]) && ($mine($x->one) || $mine($x->two))),
            'batches' => Batch::orderBy('course')->orderByDesc('name')->get(), 'subjects' => Subject::exists(), 'of' => self::of($batch, $teacher, $room)] + self::whom());
    }

    /** Whose routine is asked for: "t5" is a teacher, "b3" a batch and "r204" a room. @return array{?int, ?Teacher, ?string} */
    private static function whose(Request $request): array
    {
        $of = is_string($of = $request->query('of')) ? $of : '';
        $id = (int) mb_substr($of, 1);

        return match (mb_substr($of, 0, 1)) {
            'b' => [$id, null, null],
            't' => [null, Teacher::find($id), null],
            'r' => [null, null, self::room(mb_substr($of, 1)) ?: null],
            default => [$request->integer('batch') ?: null, null, null],
        };
    }

    private static function of(?int $batch, ?Teacher $teacher, ?string $room): string
    {
        return $batch ? "b$batch" : ($teacher ? "t$teacher->id" : ($room !== null ? "r$room" : ''));
    }

    private static function room(?string $room): string
    {
        return mb_strtolower(trim((string) $room));
    }

    /** @return callable(ClassTime): bool */
    private static function only(?int $batch, ?Teacher $teacher, ?string $room): callable
    {
        return fn (ClassTime $c) => (! $batch || ($of = Calendar::batches($c)) === null || in_array($batch, $of)) && (! $teacher || $c->isBy($teacher)) && ($room === null || self::room($c->room) === $room);
    }

    /** The teachers and rooms a routine can be of. */
    private static function whom(): array
    {
        return ['teachers' => Teacher::where('is_active', true)->with('subjects:id')->orderBy('name')->get(), 'rooms' => ClassTime::whereNotNull('room')->distinct()->orderBy('room')->pluck('room')->unique(self::room(...))->values()];
    }

    /** The weekly routine on paper, of everyone, a batch, a teacher or a room. */
    public function paper(Request $request): View
    {
        [$batch, $teacher, $room] = self::whose($request);
        $lang = $request->query('lang') === 'bn' ? 'bn' : 'en';
        $classes = ClassTime::whereNull('on_day')->with('subject.batches', 'subject.teachers', 'teacher', 'batch')->orderBy('starts_at')->orderBy('id')->get()->filter(self::only($batch, $teacher, $room));
        $batches = Batch::orderBy('course')->orderByDesc('name')->get();
        $paper = $classes->isEmpty() ? null : Results::in($lang, fn () => view('staff.lms.paper-routine', [
            'days' => array_values(array_filter(ClassTime::WEEK, fn ($d) => $d !== 5 || $classes->contains('weekday', 5))), 'times' => $classes->groupBy(fn ($c) => "$c->starts_at-$c->ends_at")->sortKeys(),
            'under' => $batch ? $batches->find($batch)?->label() : ($teacher ? $teacher->t('name') : ($room !== null ? __('Room :room', ['room' => Local::digits($classes->first()->room)]) : __('All batches'))),
            'hide' => $batch ? 'batch' : ($teacher ? 'teacher' : ($room !== null ? 'room' : null)), 'options' => ['signs' => ['', 'Principal', '']],
        ])->render());

        return view('staff.lms.routine-paper', ['paper' => $paper, 'batches' => $batches, 'of' => self::of($batch, $teacher, $room), 'lang' => $lang] + self::whom());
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
            'subjects' => Subject::orderBy('position')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get(), 'teachers' => Teacher::where('is_active', true)->with('subjects:id')->orderBy('name')->get(),
        ] + self::onDay($class, self::next($class, $request->query('day'))), $class ? __('Change the class') : __('New class'), [__('Routine'), route('staff.lms.routine')]);
    }

    /** How the class stands on this day, and who already has another at that time. */
    private static function onDay(?ClassTime $class, ?string $day): array
    {
        if (! $class?->exists || ! $day) {
            return ['that' => null, 'busy' => []];
        }
        $day = CarbonImmutable::parse($day);

        // With its hour of that day, when it is moved.
        $that = ClassTime::days(ClassTime::whereKey($class->id), $day, 1)->first()->first();

        return ['that' => $that, 'busy' => self::busy($that ?? $class, Calendar::busy($day))];
    }

    /** The ids of the teachers who have another class at the time of this one. */
    public static function busy(ClassTime $class, array $all): array
    {
        return array_keys(array_filter($all, fn ($times) => array_filter($times, fn ($t) => $t[2] !== $class->id && $t[0] < $class->ends_at && $class->starts_at < $t[1])));
    }

    /** Another teacher takes it on one day, or its own again. */
    public function cover(Request $request, ClassTime $class): RedirectResponse
    {
        $data = $request->validate(['day' => 'required|date_format:Y-m-d', 'teacher_id' => ['nullable', Rule::exists('learn_teachers', 'id')->where('is_active', true)]], [], ['teacher_id' => __('Teacher')]);
        $day = CarbonImmutable::parse($data['day']);
        if (! $class->comesOn($day)) {
            return back()->with('notice', __('This class is not held on that day.'));
        }
        $to = Teacher::find($data['teacher_id'] ?? null);
        if (ClassCover::put($class, $day, $to)) {
            Activity::log('changed', __('LMS class: :name, :day', ['name' => $class->subject->t('name'), 'day' => Local::date($day)]));
        }

        return redirect()->route('staff.lms.routine', ['from' => $data['day']])->with('ok', $to ? __(':name takes the class on that day.', ['name' => $to->t('name')]) : __('Its own teacher takes the class.'));
    }

    /** The day asked for, or the next on which this class is held. */
    private static function next(?ClassTime $class, mixed $day): ?string
    {
        if (! $class?->exists) {
            return null;
        }
        if (($asked = Calendar::day($day)) && ($class->falls($asked) || $class->comesOn($asked))) {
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
        if (! $new && $class->wasChanged('link')) {
            $class->putLink($class->link);
        }
        // Days off that no longer fall on it.
        $class->dropStray(true);
        ClassCover::tidy();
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
        $class->dropStray(false);
        Activity::often('changed', __('LMS routine: :name', ['name' => $class->subject->t('name')]));
        $where = ['name' => $class->subject->t('name'), 'day' => $class->on_day ? Local::shortDate($day) : Learn::day($day), 'time' => ClassTime::time($class->starts_at)];

        return back()->with('ok', $class->on_day ? __(':name is now on :day at :time.', $where) : __(':name is now every :day at :time.', $where));
    }

    public function delete(ClassTime $class): RedirectResponse
    {
        Bin::drop($class, 'class', $class->subject->t('name').', '.($class->on_day ? Local::shortDate($class->on_day) : Learn::day($class->weekday)).', '.ClassTime::time($class->starts_at));
        Activity::log('deleted', __('LMS routine: :name', ['name' => $class->subject->t('name')]));

        return redirect()->route('staff.lms.routine')->with('ok', __('The class is deleted from the routine.'));
    }

    /** Calls a class off on one day, or takes that back. */
    public function off(Request $request, ClassTime $class): RedirectResponse
    {
        $data = $request->validate(['day' => 'required|date_format:Y-m-d', 'why' => 'nullable|string|max:200']);
        $day = CarbonImmutable::parse($data['day']);
        if (! $class->comesOn($day)) {
            return back()->with('notice', __('This class is not held on that day.'));
        }
        $on = $request->boolean('back');
        $on ? self::hold($class, $day) : self::cancel($class, $day, $data['why'] ?? null);
        Activity::log($on ? 'brought back' : 'cancelled', __('LMS class: :name, :day', ['name' => $class->subject->t('name'), 'day' => Local::date($day)]));

        return redirect()->route('staff.lms.routine', ['from' => $data['day']])->with('ok', $on ? __('The class will be held after all.') : __('The class is cancelled.'));
    }

    /** Calls it off and tells those who would come. */
    public static function cancel(ClassTime $class, CarbonImmutable $day, ?string $why): void
    {
        $off = ClassOff::updateOrCreate(['class_id' => $class->id, 'day' => $day], ['why' => $why]);
        if (! $off->wasRecentlyCreated || $day->isPast() && ! $day->isToday()) {
            return;
        }
        self::tell($class, $day, 'off', 'held');
    }

    /** Takes that back, and tells those who heard it was off. */
    public static function hold(ClassTime $class, CarbonImmutable $day): void
    {
        if (! $class->offs()->whereDate('day', $day)->delete() || $day->isPast() && ! $day->isToday()) {
            return;
        }
        // On a holiday a weekly class stays off.
        if ($class->on_day || ! Holiday::between($day, $day)->exists()) {
            self::tell($class, $day, 'held', 'off');
        }
    }

    /** Tells those who would come. What was said before ($not) is not true any more. */
    private static function tell(ClassTime $class, CarbonImmutable $day, string $kind, string $not): void
    {
        $of = "$class->id-".$day->format('ymd');
        Notice::whereIn('once', ["$kind-$of", "$not-$of"])->delete();
        $data = ['name' => $class->subject->names(), 'day' => $day->toDateString(), 'go' => ['routine']];
        $teachers = ($by = $class->covers()->whereDate('day', $day)->value('teacher_id')) ? [$by] : $class->ownTeachers()->modelKeys();
        Notice::tell('student', $students = ClassMoves::trainees($class), $kind, $data, "$kind-$of");
        Notice::tell('teacher', $teachers, $kind, $data, "$kind-$of");
        Phone::wake($students, $teachers);
    }

    /** Which classes of a month were moved, by whom and why. */
    public function moves(Request $request): View
    {
        $month = Calendar::day($request->query('month').'-01') ?? CarbonImmutable::today()->startOfMonth();
        $moves = ClassMoves::month($month);

        return view('staff.lms.moves', ['month' => $month, 'moves' => $moves, 'counts' => ClassMoves::counts($month, $moves)]);
    }

    public function putBack(ClassMove $move): RedirectResponse
    {
        return ClassMoves::undo($move) ? back()->with('ok', __('As in the routine again. The trainees are told.')) : back()->with('notice', __('This class has been held already.'));
    }

    /** The holidays of the year, and a form for more. */
    public function holidays(Request $request): View
    {
        $day = Calendar::day($request->query('day'));

        return Panel::beside('staff.lms.pane-holiday', ['day' => $day ?? today(), 'ahead' => Holiday::whereDate('to_day', '>=', today())->orderBy('from_day')->get(), 'past' => Holiday::whereDate('to_day', '<', today())->whereDate('to_day', '>=', today()->subYear())->orderByDesc('from_day')->get()], __('Holidays'), [__('Routine'), route('staff.lms.routine')]);
    }

    /** One holiday, or a list of them. No weekly class is held on these days. */
    public function holiday(Request $request): RedirectResponse
    {
        if ($request->has('many')) {
            $text = $request->validate(['many' => 'required|string|max:20000'], [], ['many' => __('Holidays')])['many'];
            try {
                $all = Holiday::read($text);
            } catch (RuntimeException $e) {
                throw ValidationException::withMessages(['many' => $e->getMessage()]);
            }
        } else {
            $all = [$request->validate(['from_day' => 'required|date_format:Y-m-d', 'to_day' => 'nullable|date_format:Y-m-d', 'name' => 'nullable|string|max:150|required_without:name_en', 'name_en' => 'nullable|string|max:150'],
                ['name.required_without' => __('Give the name of the holiday.')], ['from_day' => __('Day'), 'to_day' => __('Until')])];
        }
        $new = 0;
        foreach ($all as $i => $one) {
            $one['to_day'] ??= $one['from_day'];
            $long = CarbonImmutable::parse($one['from_day'])->diffInDays($one['to_day'], false);
            if ($long < 0 || $long >= Holiday::LONGEST || mb_strlen((string) ($one['name'] ?? $one['name_en'])) > 150) {
                throw ValidationException::withMessages(['to_day' => $long < 0 ? __('The last day must not be before the first.') : __('Holiday :n is too long.', ['n' => Local::digits($i + 1)])]);
            }
            $all[$i] = $one;
        }
        foreach ($all as $one) {
            if (Holiday::whereDate('from_day', $one['from_day'])->whereDate('to_day', $one['to_day'])->exists()) {
                continue;
            }
            Holiday::create($one);
            $new++;
        }
        Holiday::tellDue();
        $n = ['n' => Local::digits($new)];
        $new && Activity::log('added', trans_choice('LMS: :n holiday|LMS: :n holidays', $new, $n));

        return redirect()->route('staff.lms.routine', ['from' => $all[0]['from_day'] ?? null])->with($new ? 'ok' : 'notice', $new ? trans_choice(':n holiday added.|:n holidays added.', $new, $n) : __('These holidays are there already.'));
    }

    public function deleteHoliday(Holiday $holiday): RedirectResponse
    {
        Bin::drop($holiday, 'holiday', $holiday->t('name'));
        $told = Notice::where('once', "holiday-$holiday->id")->get(['id', 'student_id', 'teacher_id', 'data']);
        Notice::where('once', "holiday-$holiday->id")->delete();
        if ($told->isNotEmpty() && $holiday->to_day->gte(today())) {
            foreach (['student', 'teacher'] as $as) {
                Notice::tell($as, $told->pluck("{$as}_id")->filter(), 'workday', $told[0]->data);
            }
        }
        Activity::log('deleted', __('LMS holiday: :name', ['name' => $holiday->t('name')]));

        return redirect()->route('staff.lms.routine', ['from' => $holiday->from_day->toDateString()])->with('ok', __('It is not a holiday any more: the classes will be held.'));
    }
}
