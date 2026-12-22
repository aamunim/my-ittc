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
use App\Support\Sheet;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** The in-course marks: written, published and taken away as an Excel file. */
class GradeController extends Controller
{
    use ShowsGrades;

    public function show(Request $request): View
    {
        return view('staff.lms.grades', $this->book($request, Subject::orderBy('position')->orderBy('id')) + ['changes' => MarkChange::with('student')->latest('id')->limit(20)->get()]);
    }

    public function save(Request $request, Subject $subject, Batch $batch): RedirectResponse
    {
        if ($wrong = Gradebook::type($subject, Gradebook::students($subject, $batch), $request->input('marks'))) {
            return back()->withInput()->withErrors(['marks' => $wrong]);
        }
        Activity::log('বদলেছেন', 'LMS নম্বর: '.$subject->t('name').', '.$batch->label());

        return back()->with('ok', 'সেভ হয়েছে। প্রকাশ না করা পর্যন্ত ছাত্ররা দেখবেন না।');
    }

    public function publish(Request $request, Subject $subject, Batch $batch): RedirectResponse
    {
        $rows = Gradebook::rows($subject, Gradebook::students($subject, $batch));
        $data = $request->validate(['why' => [$rows->contains(fn ($r) => $r->changed && $r->total !== null) ? 'required' : 'nullable', 'string', 'max:300']], ['why.required' => 'প্রকাশিত নম্বর বদলাচ্ছে, তাই কারণটা লিখুন।']);
        $n = Gradebook::publish($subject, $rows, session('staff.name'), $data['why'] ?? null);
        $left = $rows->whereNull('total')->count();
        if ($n) {
            Activity::log('প্রকাশ করেছেন', 'LMS ফল: '.$subject->t('name').', '.$batch->label().', '.Local::digits($n).' জন');
        }

        return back()->with($n ? 'ok' : 'notice', collect([$n ? Local::digits($n).' জনের ফল প্রকাশ হয়েছে।' : 'নতুন কিছু প্রকাশ করার ছিল না।', $left ? Local::digits($left).' জনের সব ঘর পূরণ হয়নি, তাঁদেরটা প্রকাশ হয়নি।' : null])->filter()->join(' '));
    }

    public function excel(Subject $subject, Batch $batch): BinaryFileResponse
    {
        $split = Gradebook::split($subject);
        $rows = [['রোল', 'নাম', ...array_map(fn ($part, $most) => Gradebook::names()[$part]." ($most)", array_keys($split), $split), 'মোট (100)', 'প্রকাশিত মোট']];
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
            return back()->withInput()->withErrors(['split' => $next]);
        }
        if (Gradebook::tooMuch($next, $subject)) {
            return back()->withInput()->withErrors(['split' => 'এর চেয়ে বেশি নম্বর আগেই লেখা আছে। আগে সেগুলো ঠিক করুন।']);
        }
        $subject->update(['split' => $split]);
        Activity::log('বদলেছেন', 'LMS নম্বরের ভাগ: '.$subject->t('name'));

        return back()->with('ok', 'নম্বরের ভাগ সেভ হয়েছে।');
    }
}
