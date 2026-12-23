<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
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
            $rows = [[__('Roll'), __('Name'), __('Batch'), __('Here'), __('Late'), __('Absent'), __('Classes'), __('Rate (%)')]];
            foreach ($students->get() as $s) {
                $x = $sums[$s->id];
                $rows[] = [$s->code, $s->name, $s->batch?->label() ?? '', $x->here, $x->late, $x->absent, $x->all, $x->percent];
            }
            [$path, $type] = Sheet::make($rows);

            return response()->download($path, 'attendance-'.now()->format('Y-m-d').".$type")->deleteFileAfterSend();
        }

        $ids = (clone $students)->reorder()->pluck('id');
        $low = $sums->only($ids)->filter(fn ($x) => $x->percent < RollCall::LOW)->sortBy('percent');
        $page = $students->paginate(60)->withQueryString();
        [$days, $cells] = self::grid($which, $page->modelKeys());

        return view('staff.lms.attendance', [
            'sums' => $sums, 'students' => $page, 'days' => $days, 'cells' => $cells, 'month' => $month, 'low' => $low, 'lowest' => Student::with('batch')->findMany($low->keys()->take(8))->sortBy(fn ($s) => $low[$s->id]->percent),
            'bySubject' => RollCall::sums('subject_id', fn ($q) => $which($q)->whereIn('x.student_id', $ids)), 'subjects' => Subject::orderBy('position')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get(),
            'of' => $data + ['batch' => null, 'subject' => null, 'from' => null, 'to' => null, 'month' => null],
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
        $rows = RollCall::query()->join('learn_roll_call_student as x', 'x.roll_call_id', '=', 'learn_roll_calls.id')->tap($which)->whereIn('x.student_id', $students)
            ->selectRaw("x.student_id, day, count(*) as n, sum(case when x.state = 'a' then 1 else 0 end) as absent, sum(case when x.state = 'l' then 1 else 0 end) as late")->groupBy('x.student_id', 'day')->toBase()->get()
            ->each(fn ($r) => $r->day = substr($r->day, 0, 10));
        $days = $rows->pluck('day')->unique()->sort()->values()->take(-self::DAYS);
        $cells = [];
        foreach ($rows->whereIn('day', $days) as $r) {
            // With several classes on a day: absent from all, from some, or late for one.
            $state = $r->absent == $r->n ? 'a' : ($r->absent > 0 ? 's' : ($r->late > 0 ? 'l' : 'p'));
            $cells[$r->student_id][$r->day] = [$state, collect([[$r->n - $r->absent - $r->late, 'p'], [$r->late, 'l'], [$r->absent, 'a']])->filter(fn ($x) => $x[0] > 0)->map(fn ($x) => RollCall::states()[$x[1]].($r->n > 1 ? ' '.Local::digits($x[0]) : ''))->join(', ')];
        }

        return [$days, $cells];
    }

    /** One roll call: who was there. */
    public function call(RollCall $call): View
    {
        return Panel::beside('staff.lms.pane-call', ['call' => $call->load(['subject', 'students' => fn ($q) => $q->orderBy('code')])], $call->subject->t('name'), [__('Attendance'), route('staff.lms.attendance')]);
    }

    /** A class of today, for the panel beside the page: who takes it, and who was there. */
    public function today(Request $request, int $class): View|RedirectResponse
    {
        if (! $request->ajax()) {
            return redirect()->route('staff.lms.class', [$class, 'day' => today()->toDateString()]);
        }
        $class = ClassTime::days(ClassTime::whereKey($class), today(), 1)->first()->first() ?? abort(404);
        $call = RollCall::where('class_id', $class->id)->whereDate('day', today())->with(['students' => fn ($q) => $q->orderBy('code')])->first();

        return view('staff.lms.pane-class', ['class' => $class, 'call' => $call, 'state' => Overview::state($class, (bool) $call),
            'count' => $class->subject->students()->when($class->batch_id, fn ($q) => $q->where('batch_id', $class->batch_id))->count()]);
    }

    /** Its address of before. */
    public function risk(): RedirectResponse
    {
        return redirect()->route('staff.lms.students', ['show' => 'call']);
    }
}
