<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\SavesQuizzes;
use App\Models\Activity;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Subject;
use App\Support\BankSheet;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Sheet;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use RuntimeException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** The question bank to and from Excel, and its questions that looked wrong. */
class BankController extends Controller
{
    use SavesQuizzes;

    /** The subject's questions, or an empty file with one as a pattern. */
    public function excel(Request $request, Subject $subject): BinaryFileResponse
    {
        $empty = $request->boolean('empty');
        $questions = $empty ? collect([new BankQuestion(['body' => __('How many days are there in a week?'), 'options' => [__('Seven'), __('Five'), __('Six'), __('Eight')], 'in_practice' => true])])
            : BankQuestion::where('subject_id', $subject->id)->with('chapter')->orderBy('id')->get();
        [$path, $type] = Sheet::make(BankSheet::rows($questions));

        return response()->download($path, $empty ? "questions-empty.$type" : "questions-$subject->id-".now()->format('Y-m-d').".$type")->deleteFileAfterSend();
    }

    public function import(Subject $subject): View
    {
        return Panel::beside('staff.lms.pane-bank-in', ['subject' => $subject->load('chapters'), 'question' => new BankQuestion], __('Questions from Excel'), [__('Question bank'), route('staff.lms.bank', ['subject' => $subject->id])]);
    }

    /** What the file has, before it is saved. */
    public function read(Request $request, Subject $subject): View
    {
        $data = $request->validate(['file' => 'nullable|file|max:10240', 'text' => 'nullable|string|max:500000|required_without:file', 'chapter_id' => 'nullable|integer'],
            ['text.required_without' => __('Give a file, or copy from Excel and paste.')], ['file' => __('File'), 'text' => __('Text')]);
        try {
            $sheet = $request->hasFile('file') ? Sheet::file($request->file('file')->getRealPath(), true) : Sheet::text($data['text'], true);
            $read = BankSheet::read($sheet, $subject->load('chapters'), $this->chapter($subject, $data['chapter_id'] ?? null), $request->boolean('in_practice'));
        } catch (RuntimeException $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }

        return view('staff.lms.bank-in', ['subject' => $subject, 'read' => $read]);
    }

    /** Keeps what was shown. */
    public function keep(Request $request, Subject $subject): RedirectResponse
    {
        $all = json_decode((string) $request->input('questions'), true);
        $good = collect(is_array($all) ? $all : [])->take(Sheet::MOST)->map(fn ($q) => is_array($q) ? [
            'body' => trim((string) ($q['body'] ?? '')), 'options' => array_map(fn ($o) => is_scalar($o) ? trim((string) $o) : '', array_values((array) ($q['options'] ?? ['']))) ?: [''], 'why' => isset($q['why']) ? (string) $q['why'] : null,
            'chapter_id' => $this->chapter($subject, isset($q['chapter_id']) ? (string) $q['chapter_id'] : null), 'in_practice' => (bool) ($q['in_practice'] ?? false),
        ] : null)->filter(fn ($q) => $q && ! BankSheet::fault($q))->values()->all();
        // Someone may have added some of them meanwhile.
        $new = self::news($subject, $good);
        DB::transaction(fn () => collect($new)->each(fn ($one) => BankQuestion::create($one + ['subject_id' => $subject->id])));
        $n = ['n' => Local::digits(count($new))];
        if ($new) {
            Activity::log('added', __('LMS question bank: :name, :n questions', ['name' => $subject->t('name')] + $n));
        }

        return redirect()->route('staff.lms.bank', ['subject' => $subject->id])->with($new ? 'ok' : 'notice', $new ? trans_choice(':n question added.|:n questions added.', count($new), $n) : __('The file has nothing new.'));
    }

    /** One that looked wrong was looked at, and stays as it is. */
    public function fine(BankQuestion $question): RedirectResponse
    {
        $question->update(['fine_at' => now()]);
        Activity::log('changed', __('LMS question bank: :name, 1 question', ['name' => $question->subject->t('name')]));

        return back()->with('ok', __('It is not marked any more.'));
    }
}
