<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Support\Overview;
use App\Support\Sheet;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** How often the trainees came, and those worth a call. */
class AttendanceController extends Controller
{
    public function index(Request $request): View|BinaryFileResponse
    {
        $data = $request->validate(['batch' => 'nullable|integer', 'subject' => 'nullable|integer', 'from' => 'nullable|date_format:Y-m-d', 'to' => 'nullable|date_format:Y-m-d']);
        $subject = $data['subject'] ?? null;
        $sums = RollCall::sums('student_id', fn ($q) => $q->when($subject, fn ($q) => $q->where('subject_id', $subject))
            ->when($data['from'] ?? null, fn ($q, $day) => $q->where('day', '>=', $day))->when($data['to'] ?? null, fn ($q, $day) => $q->whereDate('day', '<=', $day)));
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

        return view('staff.lms.attendance', ['sums' => $sums, 'students' => $students->paginate(60)->withQueryString(), 'subjects' => Subject::orderBy('position')->get(),
            'batches' => Batch::orderBy('course')->orderByDesc('name')->get(), 'of' => $data + ['batch' => null, 'subject' => null, 'from' => null, 'to' => null], 'last' => RollCall::with('subject')->withCount(['students', 'students as absent_count' => fn ($q) => $q->where('state', 'a')])->latest('day')->latest('id')->limit(10)->get()]);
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
