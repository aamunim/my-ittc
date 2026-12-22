<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\SavesQuizzes;
use App\Models\Activity;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Batch;
use App\Models\Learn\Quiz;
use App\Models\Learn\Subject;
use App\Support\Local;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

/** All quizzes and the whole question bank. */
class QuizController extends Controller
{
    use SavesQuizzes;

    public function index(Request $request): View
    {
        return view('staff.lms.quizzes', [
            'quizzes' => Quiz::with('subject', 'batch')->withCount('questions', 'attempts')->when($request->integer('subject'), fn ($q, $id) => $q->where('subject_id', $id))->latest('opens_at')->latest('id')->paginate(30)->withQueryString(),
            'subjects' => Subject::orderBy('position')->withCount('bank')->get(),
        ]);
    }

    public function edit(Request $request, ?Quiz $quiz = null): View
    {
        $results = $quiz ? $this->quizResults($quiz->load('subject.batches')->loadCount('questions')) : [];

        return view('staff.lms.quiz', $this->quizForm($quiz ?? $this->newQuiz(), $quiz->subject ?? Subject::findOrFail($request->integer('subject'))) + $results + ['batches' => Batch::orderBy('course')->orderByDesc('name')->get()]);
    }

    public function save(Request $request, ?Quiz $quiz = null): RedirectResponse
    {
        $new = ! $quiz?->exists;
        $quiz = $this->saveQuiz($request, $quiz ?? new Quiz, $quiz->subject ?? Subject::findOrFail($request->integer('subject')));
        Activity::log($new ? 'যোগ করেছেন' : 'বদলেছেন', 'LMS কুইজ: '.$quiz->t('title'));

        return redirect()->route('staff.lms.quiz', $quiz)->with('ok', 'সেভ হয়েছে।');
    }

    public function delete(Quiz $quiz): RedirectResponse
    {
        if (! $this->dropQuiz($quiz)) {
            return back()->with('notice', 'কেউ কুইজটা দিয়েছেন, তাই মোছা যাবে না। চাইলে লুকিয়ে রাখুন।');
        }
        Activity::log('মুছেছেন', 'LMS কুইজ: '.$quiz->t('title'));

        return redirect()->route('staff.lms.quizzes')->with('ok', 'কুইজ মোছা হয়েছে।');
    }

    public function bank(Request $request): View
    {
        return view('staff.lms.bank', $this->bankList($request, Subject::orderBy('position')));
    }

    public function question(Subject $subject, ?BankQuestion $question = null): View
    {
        abort_if($question && $question->subject_id !== $subject->id, 404);

        return view('staff.lms.question', ['subject' => $subject->load('chapters'), 'question' => $question ?? new BankQuestion(['options' => []])]);
    }

    public function saveQuestion(Request $request, Subject $subject, ?BankQuestion $question = null): RedirectResponse
    {
        abort_if($question && $question->subject_id !== $subject->id, 404);
        if (! $question && $request->has('many')) {
            $n = $this->pasteBank($request, $subject);
            Activity::log('যোগ করেছেন', 'LMS প্রশ্নব্যাংক: '.$subject->t('name').', '.Local::digits($n).'টি প্রশ্ন');

            return redirect()->route('staff.lms.bank', ['subject' => $subject->id])->with('ok', Local::digits($n).'টি প্রশ্ন যোগ হয়েছে।');
        }
        $this->saveBank($request, $question ?? new BankQuestion, $subject);
        Activity::log($question ? 'বদলেছেন' : 'যোগ করেছেন', 'LMS প্রশ্নব্যাংক: '.$subject->t('name').', ১টি প্রশ্ন');

        return ($question ? redirect()->route('staff.lms.bank', ['subject' => $subject->id]) : redirect()->route('staff.lms.bank.question', $subject))->with('ok', $question ? 'সেভ হয়েছে।' : 'যোগ হয়েছে। পরের প্রশ্নটা লিখতে পারেন।');
    }

    public function deleteQuestion(Subject $subject, BankQuestion $question): RedirectResponse
    {
        abort_if($question->subject_id !== $subject->id, 404);
        if (! $this->dropBank($question)) {
            return back()->with('notice', 'এটা এমন কুইজে আছে যা শেষ হয়নি, তাই এখন মোছা যাবে না।');
        }
        Activity::log('মুছেছেন', 'LMS প্রশ্নব্যাংক: '.$subject->t('name').', ১টি প্রশ্ন');

        return redirect()->route('staff.lms.bank', ['subject' => $subject->id])->with('ok', 'প্রশ্নটা মোছা হয়েছে।');
    }
}
