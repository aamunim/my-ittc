<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Leave;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Support\Local;
use App\Support\Overview;
use App\Support\Panel;
use App\Support\Sheet;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** How often the trainees came, and those worth a call. */
class AttendanceController extends Controller
{
    private const DAYS = 31; // that fit in the table

    public function index(Request $request): View|BinaryFileResponse
    {
        $data = $request->validate(['batch' => 'nullable|integer', 'subject' => 'nullable|integer', 'from' => 'nullable|date_format:Y-m-d', 'to' => 'nullable|date_format:Y-m-d', 'month' => ['nullable', 'regex:/^(all|20\d\d-(0[1-9]|1[0-2]))$/']]);
        [$from, $to, $month] = self::dates($data);
        $subject = $data['subject'] ?? null;
        $which = fn ($q) => $q->when($subject, fn ($q) => $q->where('subject_id', $subject))->when($from, fn ($q) => $q->where('day', '>=', $from))->when($to, fn ($q) => $q->whereDate('day', '<=', $to));
        $sums = RollCall::sums('student_id', $which);
        $students = Student::where('is_active', true)->whereKey($sums->keys())->when($data['batch'] ?? null, fn ($q, $id) => $q->where('batch_id', $id))->with('batch')->orderBy('code');
        if ($request->has('excel')) {
            $rows = [[__('Roll'), __('Name'), __('Batch'), __('Here'), __('Late'), __('Absent'), __('On leave'), __('Classes'), __('Rate (%)')]];
            foreach ($students->get() as $s) {
                $x = $sums[$s->id];
                $rows[] = [$s->code, $s->name, $s->batch?->label() ?? '', $x->here, $x->late, $x->absent, $x->leave, $x->all, $x->percent];
            }
            [$path, $type] = Sheet::make($rows);

            return response()->download($path, 'attendance-'.now()->format('Y-m-d').".$type")->deleteFileAfterSend();
        }

        $ids = (clone $students)->reorder()->pluck('id');
        $low = $sums->only((clone $students)->where('is_finished', false)->reorder()->pluck('id'))->filter(fn ($x) => $x->percent < RollCall::LOW)->sortBy('percent');
        $page = $students->paginate(60)->withQueryString();
        [$days, $cells] = self::grid($which, $page->modelKeys());

        return view('staff.lms.attendance', [
            'sums' => $sums, 'students' => $page, 'days' => $days, 'cells' => $cells, 'month' => $month, 'low' => $low, 'lowest' => Student::with('batch')->findMany($low->keys()->take(8))->sortBy(fn ($s) => $low[$s->id]->percent),
            'bySubject' => RollCall::sums('subject_id', fn ($q) => $which($q)->whereIn('x.student_id', $ids)), 'subjects' => Subject::orderBy('position')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get(),
            'of' => $data + ['batch' => null, 'subject' => null, 'from' => null, 'to' => null, 'month' => null],
            'leaves' => Leave::with('student.batch')->when($from, fn ($q) => $q->whereDate('to_day', '>=', $from))->when($to, fn ($q) => $q->whereDate('from_day', '<=', $to))
                ->whereHas('student', fn ($q) => $q->where('is_active', true)->when($data['batch'] ?? null, fn ($q, $id) => $q->where('batch_id', $id)))->orderByDesc('from_day')->orderByDesc('id')->limit(100)->get(),
            'last' => RollCall::with('subject')->withCount(['students', 'students as absent_count' => fn ($q) => $q->where('state', 'a')])->latest('day')->latest('id')->limit(10)->get(),
        ]);
    }

    /** From, until and the month: the dates asked for, or a month, which is the last one with a roll call when none is chosen. */
    private static function dates(array $of): array
    {
        if (isset($of['from']) || isset($of['to'])) {
            return [$of['from'] ?? null, $of['to'] ?? null, null];
        }
        if (($of['month'] ?? null) === 'all') {
            return [null, null, null];
        }
        $month = CarbonImmutable::parse(isset($of['month']) ? $of['month'].'-01' : (RollCall::max('day') ?? today()))->startOfMonth();

        return [$month->toDateString(), $month->endOfMonth()->toDateString(), $month];
    }

    /** The class days, and what each of these trainees was on them: [student => [day => [state, tooltip]]]. */
    private static function grid(callable $which, array $students): array
    {
        $rows = RollCall::marks(fn ($q) => $which($q)->whereIn('x.student_id', $students))
            ->selectRaw("student_id, day, count(*) as n, sum(case when state = 'a' then 1 else 0 end) as absent, sum(case when state = 'l' then 1 else 0 end) as late, sum(case when state = 'v' then 1 else 0 end) as away")->groupBy('student_id', 'day')->get()
            ->each(fn ($r) => $r->day = substr($r->day, 0, 10));
        $days = $rows->pluck('day')->unique()->sort()->values()->take(-self::DAYS);
        $cells = [];
        foreach ($rows->whereIn('day', $days) as $r) {
            // With several classes on a day: absent from all, from some, or late for one.
            $state = match (true) {
                $r->away == $r->n => 'v',
                $r->absent + $r->away == $r->n => 'a',
                $r->absent > 0 => 's',
                $r->late > 0 => 'l',
                default => 'p',
            };
            $cells[$r->student_id][$r->day] = [$state, collect([[$r->n - $r->absent - $r->late - $r->away, 'p'], [$r->late, 'l'], [$r->absent, 'a'], [$r->away, 'v']])->filter(fn ($x) => $x[0] > 0)->map(fn ($x) => RollCall::names()[$x[1]].($r->n > 1 ? ' '.Local::digits($x[0]) : ''))->join(', ')];
        }

        return [$days, $cells];
    }

    /** One roll call: who was there, or with "fix" the form that corrects it. */
    public function call(Request $request, RollCall $call): View
    {
        return Panel::beside($request->boolean('fix') ? 'staff.lms.pane-correct' : 'staff.lms.pane-call', ['call' => $call->load(['subject', 'changes.student', 'students' => fn ($q) => $q->orderBy('code')])], $call->subject->t('name'), [__('Attendance'), route('staff.lms.attendance')]);
    }

    /** Corrects a roll call for the office. Who did it and why stays with it. */
    public function correct(Request $request, RollCall $call): RedirectResponse
    {
        $data = $request->validate(['state' => 'required|array', 'state.*' => ['required', Rule::in(array_keys(RollCall::states()))], 'was' => 'array', 'why' => 'required|string|max:300'], ['why.required' => __('Write why it is corrected.')], ['why' => __('Reason')]);
        $changed = DB::transaction(function () use ($data, $call) {
            $count = 0;
            foreach ($call->students()->lockForUpdate()->get() as $student) {
                $now = $data['state'][$student->id] ?? null;
                $was = $student->pivot->state;
                // Only what was changed in this form: the teacher may have saved the roll again in the meantime.
                if ($now === null || $now === $was || $now === ($data['was'][$student->id] ?? null)) {
                    continue;
                }
                $call->students()->updateExistingPivot($student->id, ['state' => $now]);
                $call->changes()->create(['student_id' => $student->id, 'was' => $was, 'now' => $now, 'why' => $data['why'], 'who' => mb_substr(session('staff.name'), 0, 150)]);
                $count++;
            }

            return $count;
        });
        if (! $changed) {
            return back()->with('notice', __('Nothing was changed.'));
        }
        Activity::log('changed', __('LMS roll call: :name, :day', ['name' => $call->subject->t('name'), 'day' => Local::date($call->day)]));

        return back()->with('ok', trans_choice('The attendance of :n trainee is corrected.|The attendance of :n trainees is corrected.', $changed, ['n' => Local::digits($changed)]));
    }

    /** A class of today, for the panel beside the page: who takes it, and who was there. */
    public function today(Request $request, int $class): View|RedirectResponse
    {
        if (! $request->ajax()) {
            return redirect()->route('staff.lms.class', [$class, 'day' => today()->toDateString()]);
        }
        $class = ClassTime::days(ClassTime::whereKey($class), today(), 1)->first()->first() ?? abort(404);
        $call = RollCall::where('class_id', $class->id)->whereDate('day', today())->with(['changes.student', 'students' => fn ($q) => $q->orderBy('code')])->first();

        return view('staff.lms.pane-class', ['class' => $class, 'call' => $call, 'state' => Overview::state($class, (bool) $call),
            'count' => $class->subject->studying()->when($class->batch_id, fn ($q) => $q->where('batch_id', $class->batch_id))->count()]);
    }

    /** Its address of before. */
    public function risk(): RedirectResponse
    {
        return redirect()->route('staff.lms.students', ['show' => 'call']);
    }
}
