<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\ShowsGrades;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\Grade;
use App\Models\Learn\MarkChange;
use App\Models\Learn\Subject;
use App\Support\Gradebook;
use App\Support\Local;
use App\Support\MarkSheet;
use App\Support\Panel;
use App\Support\Sheet;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use RuntimeException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** The in-course marks: written, published and taken away as an Excel file. */
class GradeController extends Controller
{
    use ShowsGrades;

    public function show(Request $request): View
    {
        $book = $this->book($request, Subject::orderBy('position')->orderBy('id'), true);

        return view('staff.lms.grades', $book + ['changes' => MarkChange::with('student')->whereNull('subject_id')->latest('id')->limit(20)->get(),
            'boxes' => $book['rows'] ? MarkChange::with('student')->where('subject_id', $book['of']->id)->whereHas('student', fn ($q) => $q->where('batch_id', $book['batch']->id))->latest('id')->limit(100)->get() : collect()]);
    }

    public function save(Request $request, Subject $subject, Batch $batch): RedirectResponse
    {
        // The page sends the boxes that changed; without its script, all of them.
        $marks = $request->input('marks');
        // Those of an Excel file come as one text: a large batch has more boxes than the server takes.
        $sheet = is_string($marks);
        if ($wrong = Gradebook::type($subject, Gradebook::students($subject, $batch), $sheet ? json_decode($marks, true) : $marks, (string) session('staff.name'), $request->boolean('some'))) {
            throw ValidationException::withMessages(['marks' => $wrong]);
        }
        Activity::often('changed', __('LMS marks: :name, :batch', ['name' => $subject->t('name'), 'batch' => $batch->label()]));

        return ($sheet ? redirect()->route('staff.lms.grades', ['subject' => $subject->id, 'batch' => $batch->id]) : back())->with('ok', __('Saved. Trainees do not see them until they are published.'));
    }

    /** Opens the published marks for a change, or locks them again. */
    public function open(Request $request, Subject $subject, Batch $batch): RedirectResponse
    {
        $open = $request->boolean('open');
        Gradebook::open($subject, Gradebook::students($subject, $batch), $open);
        $of = ['name' => $subject->t('name'), 'batch' => $batch->label()];
        Activity::log('changed', $open ? __('LMS marks opened for a change: :name, :batch', $of) : __('LMS marks locked: :name, :batch', $of));

        return back()->with('ok', $open ? __('The published marks can be changed now. They are locked again when you publish.') : __('The published marks are locked.'));
    }

    /** One part of the marks from an Excel file: the form for it. */
    public function import(Subject $subject, Batch $batch): View
    {
        return Panel::beside('staff.lms.pane-marks-in', ['subject' => $subject, 'batch' => $batch, 'split' => Gradebook::split($subject)], __('Marks from Excel'), self::from($subject, $batch));
    }

    /** What the file would change, before it is saved. */
    public function read(Request $request, Subject $subject, Batch $batch): View
    {
        $split = Gradebook::split($subject);
        $data = $request->validate(['part' => ['required', Rule::in(array_keys($split))], 'file' => 'nullable|file|max:10240', 'text' => 'nullable|string|max:500000|required_without:file'],
            ['text.required_without' => __('Give a file, or copy from Excel and paste.')], ['file' => __('File'), 'text' => __('Text')]);
        $students = Gradebook::students($subject, $batch);
        $grades = Grade::where('subject_id', $subject->id)->whereIn('student_id', $students->modelKeys())->get()->keyBy('student_id');
        try {
            $sheet = $request->hasFile('file') ? Sheet::file($request->file('file')->getRealPath()) : Sheet::text($data['text']);
            $read = MarkSheet::read($sheet, $students, $grades, $data['part'], $split[$data['part']]);
        } catch (RuntimeException $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }

        return view('staff.lms.marks-in', ['subject' => $subject, 'batch' => $batch, 'part' => $data['part'], 'most' => $split[$data['part']], 'read' => $read, 'left' => $students->count() - $read->changes->count() - $read->same]);
    }

    /** The page the panels of a subject and batch belong to: [name, address]. */
    private static function from(Subject $subject, Batch $batch): array
    {
        return [__('Marks and results'), route('staff.lms.grades', ['subject' => $subject->id, 'batch' => $batch->id])];
    }

    /** What publishing now would do, before it is done. */
    public function check(Subject $subject, Batch $batch): View
    {
        $rows = Gradebook::rows($subject, Gradebook::students($subject, $batch));

        return Panel::beside('staff.lms.pane-publish', ['subject' => $subject, 'batch' => $batch, 'changed' => $rows->filter(fn ($r) => $r->changed && $r->total !== null), 'new' => $rows->filter(fn ($r) => $r->total !== null && ! $r->grade?->published), 'gaps' => $rows->whereNull('total')],
            __('Publish the results?'), self::from($subject, $batch));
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
