<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\ShowsGrades;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\MarkChange;
use App\Models\Learn\Subject;
use App\Support\Gradebook;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Sheet;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** The in-course marks: written, published and taken away as an Excel file. */
class GradeController extends Controller
{
    use ShowsGrades;

    public function show(Request $request): View
    {
        return view('staff.lms.grades', $this->book($request, Subject::orderBy('position')->orderBy('id'), true) + ['changes' => MarkChange::with('student')->latest('id')->limit(20)->get()]);
    }

    public function save(Request $request, Subject $subject, Batch $batch): RedirectResponse
    {
        // The page sends the boxes that changed; without its script, all of them.
        if ($wrong = Gradebook::type($subject, Gradebook::students($subject, $batch), $request->input('marks'), $request->boolean('some'))) {
            throw ValidationException::withMessages(['marks' => $wrong]);
        }
        Activity::often('changed', __('LMS marks: :name, :batch', ['name' => $subject->t('name'), 'batch' => $batch->label()]));

        return back()->with('ok', __('Saved. Trainees do not see them until they are published.'));
    }

    /** What publishing now would do, before it is done. */
    public function check(Subject $subject, Batch $batch): View
    {
        $rows = Gradebook::rows($subject, Gradebook::students($subject, $batch));

        return Panel::beside('staff.lms.pane-publish', ['subject' => $subject, 'batch' => $batch, 'changed' => $rows->filter(fn ($r) => $r->changed && $r->total !== null), 'new' => $rows->filter(fn ($r) => $r->total !== null && ! $r->grade?->published), 'gaps' => $rows->whereNull('total')],
            __('Publish the results?'), [__('Marks and results'), route('staff.lms.grades', ['subject' => $subject->id, 'batch' => $batch->id])]);
    }

    public function parts(Subject $subject): View
    {
        return Panel::beside('staff.lms.pane-split', ['subject' => $subject, 'split' => Gradebook::split($subject)], __('Parts of the marks'), [__('Marks and results'), route('staff.lms.grades', ['subject' => $subject->id])]);
    }

    public function publish(Request $request, Subject $subject, Batch $batch): RedirectResponse
    {
        $rows = Gradebook::rows($subject, Gradebook::students($subject, $batch));
        $data = $request->validate(['why' => [$rows->contains(fn ($r) => $r->changed && $r->total !== null) ? 'required' : 'nullable', 'string', 'max:300']], ['why.required' => __('Published marks are changing, so write why.')]);
        $n = Gradebook::publish($subject, $rows, session('staff.name'), $data['why'] ?? null);
        $left = $rows->whereNull('total')->count();
        if ($n) {
            Activity::log('published', __('LMS results: :name, :batch, :n trainees', ['name' => $subject->t('name'), 'batch' => $batch->label(), 'n' => Local::digits($n)]));
        }

        return back()->with($n ? 'ok' : 'notice', collect([$n ? __('Results published: :n.', ['n' => Local::digits($n)]) : __('There was nothing new to publish.'), $left ? __('Not published because of empty boxes: :left.', ['left' => Local::digits($left)]) : null])->filter()->join(' '));
    }

    public function excel(Subject $subject, Batch $batch): BinaryFileResponse
    {
        $split = Gradebook::split($subject);
        $rows = [[__('Roll'), __('Name'), ...array_map(fn ($part, $most) => Gradebook::names()[$part]." ($most)", array_keys($split), $split), __('Total (100)'), __('Published total')]];
        foreach (Gradebook::rows($subject, Gradebook::students($subject, $batch)) as $row) {
            $rows[] = [$row->student->code, $row->student->name, ...array_map(fn ($m) => $m ?? '', array_values($row->parts)), $row->total ?? '', $row->grade?->published['total'] ?? ''];
        }
        [$path, $type] = Sheet::make($rows);

        return response()->download($path, 'marks-'.$subject->id.'-'.$batch->id.'-'.now()->format('Y-m-d').".$type")->deleteFileAfterSend();
    }

    /** The subject's own split, or back to the LMS's. */
    public function split(Request $request, Subject $subject): RedirectResponse
    {
        $split = $request->boolean('common') ? null : Gradebook::readSplit($request->input('split'));
        $next = $split ?? Gradebook::split();
        if (is_string($next)) {
            throw ValidationException::withMessages(['split' => $next]);
        }
        if (Gradebook::tooMuch($next, $subject)) {
            throw ValidationException::withMessages(['split' => __('Higher marks than this are already written. Correct those first.')]);
        }
        $subject->update(['split' => $split]);
        Activity::log('changed', __('LMS parts of the marks: :name', ['name' => $subject->t('name')]));

        return back()->with('ok', __('The parts of the marks are saved.'));
    }
}
