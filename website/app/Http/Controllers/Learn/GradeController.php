<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Attempt;
use App\Models\Learn\Batch;
use App\Models\Learn\Grade;
use App\Models\Learn\Paper;
use App\Models\Learn\RollCall;
use App\Models\Learn\Subject;
use App\Support\Gradebook;
use App\Support\Learn;
use App\Support\Results;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

/** A trainee sees the published marks, a teacher writes those of the own subjects. */
class GradeController extends Controller
{
    use ShowsGrades;

    public function index(Request $request): View
    {
        $me = Learn::me();
        if ($me->isTeacher()) {
            return view('learn.teacher.marks', $this->book($request, Subject::of($me)));
        }
        if ($me->shut('result')) {
            return view('learn.closed', ['title' => __('Marks')]);
        }
        Attempt::settle(Attempt::where('student_id', $me->id));

        $grades = Grade::where('student_id', $me->id)->whereNotNull('published')->with('subject')->latest('published_at')->get();

        return view('learn.marks', [
            'grades' => $grades,
            'sheet' => $me->batch && $grades->isNotEmpty(),
            'papers' => Paper::seenBy($me)->where('state', 'done')->with('task.subject')->latest('published_at')->get(),
            'attempts' => Attempt::where('student_id', $me->id)->whereNotNull('quiz_id')->whereNotNull('done_at')->with('quiz.subject')->latest('done_at')->get(),
        ]);
    }

    /** The trainee's own result sheet, as the office prints it, to keep or to print. */
    public function sheet(): View|RedirectResponse
    {
        $me = Learn::me();
        if (! $me->isTeacher() && $me->shut('result')) {
            return view('learn.closed', ['title' => __('Result sheet')]);
        }
        if ($me->isTeacher() || ! $me->batch || ! Grade::where('student_id', $me->id)->whereNotNull('published')->exists()) {
            return redirect()->route('learn.marks')->with('notice', __('No result yet'));
        }
        $options = Results::options('result');

        return view('learn.sheet', ['batch' => $me->batch, 'options' => $options, 'rules' => Results::rules(), 'result' => Results::of($me->batch, collect([$me])),
            'came' => $options['attendance'] ? RollCall::sums('student_id', fn ($q) => $q->where('x.student_id', $me->id)) : collect()]);
    }

    public function save(Request $request, int $subject, int $batch): RedirectResponse
    {
        $subject = Subject::of(Learn::me())->findOrFail($subject);
        $wrong = Gradebook::type($subject, Gradebook::students($subject, Batch::findOrFail($batch)), $request->input('marks'), Learn::me()->called());

        return $wrong ? back()->withInput()->withErrors(['marks' => $wrong]) : back()->with('ok', __('Saved. The office publishes the result.'));
    }
}
