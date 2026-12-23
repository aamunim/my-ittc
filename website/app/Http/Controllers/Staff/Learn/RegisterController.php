<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Batch;
use App\Models\Learn\RollCall;
use App\Support\Local;
use App\Support\Register;
use App\Support\Results;
use App\Support\Sheet;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** The attendance register of a month, printed or as an Excel file. */
class RegisterController extends Controller
{
    private const ROWS = 23; // on one landscape page

    public function show(Request $request): View
    {
        $of = $this->chosen($request);
        $options = Results::options('register');
        $paper = null;
        if ($of['batch'] && $of['subject']) {
            $paper = Results::in($options['lang'], function () use ($of, $options) {
                $register = Register::of($of['batch'], $of['subject'], $of['month'], $options['fill'], $options['only']);

                return $register->rows->isEmpty() || $register->columns->isEmpty() ? null : view('staff.lms.paper-register', $of + ['options' => $options, 'columns' => $register->columns, 'leave' => $register->rows->contains(fn ($r) => $r->leave), 'pages' => $register->rows->chunk(self::ROWS)])->render();
            });
        }

        return view('staff.lms.sheet', $of + ['sheet' => 'register', 'months' => Register::months(), 'options' => $options, 'paper' => $paper, 'all' => false, 'who' => null]);
    }

    public function excel(Request $request): BinaryFileResponse
    {
        ['batch' => $batch, 'subject' => $subject, 'month' => $month] = $this->chosen($request);
        abort_unless($batch && $subject, 404);
        $options = Results::options('register');
        $register = Register::of($batch, $subject, $month, $options['fill'], $options['only']);
        $rows = [[__('Roll'), __('Name'), ...$register->columns->map(fn ($c) => Local::digits($c->day->day).' '.Register::weekday($c->day)), __('Here'), __('Late'), __('Absent'), __('On leave'), __('Rate (%)')]];
        foreach ($register->rows as $r) {
            $rows[] = [$r->student->code, $r->student->name, ...$register->columns->map(fn ($c, $i) => $c->off ?? Register::sign($r->was[$i])), ...$options['fill'] ? [$r->here, $r->late, $r->absent, $r->leave, $r->percent ?? ''] : ['', '', '', '', '']];
        }
        [$path, $type] = Sheet::make($rows);

        return response()->download($path, "register-$batch->id-$subject->id-".$month->format('Y-m').".$type")->deleteFileAfterSend();
    }

    /** The batch, subject and month asked for, or the first ones and the last month with a roll call. */
    private function chosen(Request $request): array
    {
        $batches = Batch::whereHas('students', fn ($q) => $q->where('is_active', true)->orWhereIn('id', RollCall::marks(fn ($q) => $q)->select('student_id')))->orderBy('course')->orderByDesc('name')->get();
        $batch = $batches->find($request->integer('batch')) ?? $batches->first();
        $subjects = $batch ? Register::subjects($batch) : collect();
        $asked = $request->query('month');
        $month = CarbonImmutable::parse(is_string($asked) && preg_match('/^20\d\d-(0[1-9]|1[0-2])$/', $asked) ? "$asked-01" : (RollCall::max('day') ?? today()))->startOfMonth();

        return ['batches' => $batches, 'batch' => $batch, 'subjects' => $subjects, 'subject' => $subjects->firstWhere('id', $request->integer('subject')) ?? $subjects->first(), 'month' => $month];
    }
}
