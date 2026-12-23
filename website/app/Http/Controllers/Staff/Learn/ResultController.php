<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\Grade;
use App\Models\Learn\RollCall;
use App\Support\Gradebook;
use App\Support\Panel;
use App\Support\Results;
use App\Support\Sheet;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** The printed sheets of the published marks: a trainee's result, and a whole batch's tabulation. */
class ResultController extends Controller
{
    // So many rows, and subjects with their parts, with their grades, or with the total alone, on one landscape page.
    private const ROWS = 22;

    private const ACROSS = ['parts' => 5, 'grade' => 9, '' => 14];

    public function sheet(Request $request): View
    {
        [$batches, $batch] = $this->batches($request);
        $data = ['sheet' => 'result', 'batches' => $batches, 'batch' => $batch, 'options' => $options = Results::options('result'), 'rules' => $rules = Results::rules(), 'people' => collect(), 'who' => null, 'all' => false, 'paper' => null];
        if (! $batch) {
            return view('staff.lms.sheet', $data);
        }
        // One who has left still gets a sheet.
        $people = Results::people($batch);
        $gone = $batch->students()->whereKeyNot($people->modelKeys())->find($request->integer('student'));
        $all = $request->query('student') === 'all';
        $who = $gone ?? $people->find($request->integer('student')) ?? $people->first();
        $shown = $all ? $people : collect(array_filter([$who]));
        $result = Results::of($batch, $shown);
        $came = $options['attendance'] ? RollCall::sums('student_id', fn ($q) => $q->whereIn('x.student_id', $shown->pluck('id'))) : collect();

        $of = compact('batch', 'options', 'rules', 'result', 'came');

        return view('staff.lms.sheet', ['people' => $gone ? $people->push($gone) : $people, 'who' => $who, 'all' => $all,
            'paper' => $shown->isEmpty() ? null : Results::in($options['lang'], fn () => view('staff.lms.paper-result', $of)->render())] + $data);
    }

    public function tabulation(Request $request): View
    {
        [$batches, $batch] = $this->batches($request);
        $options = Results::options('tabulation');
        $rules = Results::rules();
        $result = $batch ? Results::of($batch, Results::people($batch)) : null;
        $across = self::ACROSS[$options['parts'] ? 'parts' : ($options['grade'] && $rules->on ? 'grade' : '')];

        $paper = null;
        if ($result?->subjects->isNotEmpty()) {
            $of = compact('batch', 'options', 'rules', 'result') + ['groups' => $result->subjects->chunk($across)->values(), 'pages' => $result->rows->chunk(self::ROWS)->values()];
            $paper = Results::in($options['lang'], fn () => view('staff.lms.paper-tabulation', $of)->render());
        }

        return view('staff.lms.sheet', ['sheet' => 'tabulation'] + compact('batches', 'batch', 'options', 'rules', 'paper'));
    }

    /** The tabulation as an Excel file, with the same columns. */
    public function excel(Batch $batch): BinaryFileResponse
    {
        $options = Results::options('tabulation');
        $rules = Results::rules();
        $result = Results::of($batch, Results::people($batch));
        [$grades, $names] = [$options['grade'] && $rules->on, Gradebook::names()];
        $head = [__('Roll'), __('Name')];
        foreach ($result->subjects as $subject) {
            $name = $subject->t('name');
            array_push($head, ...array_map(fn ($part) => "$name: $names[$part]", $options['parts'] ? $result->parts : []), ...["$name: ".__('Total')], ...$grades ? ["$name: ".__('Grade')] : []);
        }
        $last = fn ($row) => array_filter(['sum' => $row->sum ?? '', 'average' => $row->average ?? '', 'grade' => $row->grade ?? '', 'place' => $row->place ?? '', 'passed' => $row->passed === null ? '' : ($row->passed ? __('Passed') : __('Not passed'))],
            fn ($key) => ['grade' => $grades, 'place' => $options['place'], 'passed' => $rules->on][$key] ?? true, ARRAY_FILTER_USE_KEY);
        $rows = [[...$head, __('Total'), __('Average'), ...$grades ? [__('Grade')] : [], ...$options['place'] ? [__('Place in the batch')] : [], ...$rules->on ? [__('Result')] : []]];
        foreach ($result->rows as $row) {
            $line = [$row->student->code, $row->student->name];
            foreach ($result->subjects as $subject) {
                $mark = $row->marks[$subject->id] ?? null;
                array_push($line, ...array_map(fn ($part) => $mark['parts'][$part] ?? '', $options['parts'] ? $result->parts : []), ...[$mark['total'] ?? ''], ...$grades ? [$mark ? Results::grade($mark['total']) : ''] : []);
            }
            $rows[] = [...$line, ...array_values($last($row))];
        }
        [$path, $type] = Sheet::make($rows);

        return response()->download($path, "tabulation-$batch->id-".now()->format('Y-m-d').".$type")->deleteFileAfterSend();
    }

    /** What a sheet shows and who signs it, kept for the next time. */
    public function options(Request $request, string $sheet): RedirectResponse
    {
        $request->validate(['signs' => 'array', 'signs.*' => 'nullable|string|max:60'], [], ['signs.*' => __('Signatures at the bottom')]);
        Results::saveOptions($sheet, $request->only(['lang', 'signs', ...array_keys(Results::SHEETS[$sheet])]));

        return back()->with('ok', __('Saved.'));
    }

    public function rules(): View
    {
        return Panel::beside('staff.lms.pane-rules', ['rules' => Results::rules()], __('Grades and pass mark'), [__('Result sheet'), route('staff.lms.result')]);
    }

    public function saveRules(Request $request): RedirectResponse
    {
        if ($wrong = Results::saveRules($request->only(['on', 'pass', 'marks', 'optional']))) {
            throw ValidationException::withMessages(['marks' => $wrong]);
        }
        Activity::log('changed', __('LMS grades and pass mark'));

        return back()->with('ok', __('Saved.'));
    }

    /** The batches that have someone now or a result, and the one chosen. @return array{Collection, ?Batch} */
    private function batches(Request $request): array
    {
        $batches = Batch::whereHas('students', fn ($q) => $q->where(fn ($q) => $q->where('is_active', true)->orWhereIn('id', Grade::whereNotNull('published')->select('student_id'))))->orderBy('course')->orderByDesc('name')->get();

        return [$batches, $batches->find($request->integer('batch')) ?? $batches->first()];
    }
}
