<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\SavesQuizzes;
use App\Models\Activity;
use App\Models\Learn\Attempt;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Batch;
use App\Models\Learn\PastAttempt;
use App\Models\Learn\Quiz;
use App\Models\Learn\Subject;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Work;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

/** All quizzes and the whole question bank. */
class QuizController extends Controller
{
    use SavesQuizzes;

    public function index(Request $request): View
    {
        Attempt::settle();
        $of = $request->integer('subject') ?: null;
        $quizzes = Quiz::with('subject.batches', 'batch')->withCount('questions', 'attempts')
            ->addSelect(['average' => Attempt::selectRaw('avg(100.0 * score / out_of)')->whereColumn('quiz_id', 'learn_quizzes.id')->whereNotNull('done_at')->where('out_of', '>', 0)])
            ->when($of, fn ($q) => $q->where('subject_id', $of))->latest('opens_at')->latest('id')->paginate(24)->withQueryString();

        return view('staff.lms.quizzes', ['quizzes' => $quizzes->setCollection(Work::given($quizzes->getCollection())), 'of' => $of, 'subjects' => Subject::orderBy('position')->get(), 'bank' => BankQuestion::count()]);
    }

    /** The subject comes first: for a new quiz, and for new questions. */
    public function choose(Request $request): View
    {
        $bank = $request->routeIs('staff.lms.bank.new');

        return Panel::beside('staff.lms.pane-choose', ['subjects' => Subject::orderBy('position')->withCount('bank')->get(), 'bank' => $bank],
            $bank ? __('Add questions') : __('New quiz'), [__('Quizzes and question bank'), route($bank ? 'staff.lms.bank' : 'staff.lms.quizzes')]);
    }

    public function show(Quiz $quiz): View
    {
        $results = $this->quizResults($quiz->load('subject.batches', 'batch', 'extensions.student', 'extensions.batch')->loadCount('questions'));
        $done = $results['attempts']->filter(fn ($a) => $a->done_at && $a->out_of);

        return Panel::beside('staff.lms.pane-quiz', $results + ['odd' => Work::odd([$quiz->subject_id]), 'past' => PastAttempt::where('quiz_id', $quiz->id)->oldest('done_at')->get(['student_id', 'score', 'out_of'])->groupBy('student_id'), 'people' => $quiz->students()->with('batch')->whereNotIn('id', $results['attempts']->pluck('student_id'))->orderBy('code')->get(['id', 'name', 'code', 'batch_id']),
            'done' => $done->count(), 'bands' => collect(range(0, 4))->map(fn ($i) => $done->filter(fn ($a) => min(4, intdiv(5 * $a->score, $a->out_of)) === $i)->count())],
            $quiz->t('title'), [__('Quizzes and question bank'), route('staff.lms.quizzes')]);
    }

    /** Lets the trainees see it, or not. */
    public function flip(Request $request, Quiz $quiz): RedirectResponse
    {
        $was = $quiz->is_published;
        $quiz->update(['is_published' => $request->boolean('on')]);
        if ($quiz->is_published && ! $was) {
            $this->tellQuiz($quiz);
        }
        Activity::log('changed', __('LMS quiz: :title', ['title' => $quiz->t('title')]));

        return back()->with('ok', __('Saved.'));
    }

    public function edit(Request $request, ?Quiz $quiz = null): View|RedirectResponse
    {
        $subject = $quiz->subject ?? Subject::find($request->integer('subject'));
        if (! $subject) {
            return redirect()->route('staff.lms.quiz.new');
        }

        return view('staff.lms.quiz', $this->quizForm($quiz ?? $this->newQuiz(), $subject) + ['right' => Work::right([$subject->id]), 'odd' => Work::odd([$subject->id]), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get()]);
    }

    public function save(Request $request, ?Quiz $quiz = null): RedirectResponse
    {
        $new = ! $quiz?->exists;
        $quiz = $this->saveQuiz($request, $quiz ?? new Quiz, $quiz->subject ?? Subject::findOrFail($request->integer('subject')));
        Activity::log($new ? 'added' : 'changed', __('LMS quiz: :title', ['title' => $quiz->t('title')]));

        return redirect()->route('staff.lms.quizzes')->with('ok', __('Saved.'));
    }

    public function delete(Quiz $quiz): RedirectResponse
    {
        if (! $this->dropQuiz($quiz)) {
            return back()->with('notice', __('Someone has taken the quiz, so it cannot be deleted. You can hide it.'));
        }
        Activity::log('deleted', __('LMS quiz: :title', ['title' => $quiz->t('title')]));

        return redirect()->route('staff.lms.quizzes')->with('ok', __('The quiz is deleted.'));
    }

    public function bank(Request $request): View
    {
        $look = in_array($request->query('look'), ['twice', 'odd']) ? $request->query('look') : null;
        $odd = $twice = null;
        $list = $this->bankList($request, Subject::orderBy('position'), function (array $in) use ($look, &$odd, &$twice) {
            [$odd, $twice] = [Work::odd($in), Work::twice($in)];

            return match ($look) {
                'twice' => $twice, 'odd' => $odd->keys()->all(), default => null
            };
        });

        return view('staff.lms.bank', $list + ['look' => $look, 'odd' => $odd, 'twice' => $twice, 'right' => Work::right($list['questions']->pluck('subject_id')->unique()->all()), 'quizzes' => Quiz::count()]);
    }

    public function question(Subject $subject, ?BankQuestion $question = null): View
    {
        abort_if($question && $question->subject_id !== $subject->id, 404);

        return Panel::beside('staff.lms.pane-question', ['subject' => $subject->load('chapters'), 'question' => $question?->loadCount('quizzes') ?? new BankQuestion(['options' => []]), 'right' => $question ? Work::right([$subject->id])->get($question->id) : null, 'odd' => $question ? Work::odd([$subject->id])->get($question->id) : null],
            $question ? __('Change the question') : __('Add questions'), [__('Question bank'), route('staff.lms.bank', ['subject' => $subject->id])]);
    }

    /** What is done with the ticked questions. */
    public function bulk(Request $request): RedirectResponse
    {
        $data = $request->validate(['ids' => 'required|array', 'ids.*' => 'integer', 'do' => ['required', Rule::in(['practice', 'none', 'delete'])]]);
        $all = BankQuestion::findMany($data['ids']);
        $n = fn ($some) => ['n' => Local::digits($some->count())];
        if ($data['do'] === 'delete') {
            $gone = $all->filter(fn ($q) => $this->dropBank($q));
            Activity::log('deleted', __('LMS question bank: :count', ['count' => trans_choice(':n question|:n questions', $gone->count(), $n($gone))]));

            return back()->with($gone->isEmpty() ? 'notice' : 'ok', collect([$gone->isEmpty() ? null : trans_choice(':n question deleted.|:n questions deleted.', $gone->count(), $n($gone)),
                $gone->count() < $all->count() ? __('Those in a quiz that has not ended stay.') : null])->filter()->join(' '));
        }
        BankQuestion::whereKey($all->modelKeys())->update(['in_practice' => $data['do'] === 'practice']);
        Activity::log('changed', __('LMS question bank: :count', ['count' => trans_choice(':n question|:n questions', $all->count(), $n($all))]));

        return back()->with('ok', trans_choice(':n question changed.|:n questions changed.', $all->count(), $n($all)));
    }

    public function saveQuestion(Request $request, Subject $subject, ?BankQuestion $question = null): RedirectResponse
    {
        abort_if($question && $question->subject_id !== $subject->id, 404);
        if (! $question && $request->has('many')) {
            [$n, $twice] = $this->pasteBank($request, $subject);
            Activity::log('added', __('LMS question bank: :name, :n questions', ['name' => $subject->t('name'), 'n' => Local::digits($n)]));

            return redirect()->route('staff.lms.bank', ['subject' => $subject->id])->with('ok', trim(trans_choice(':n question added.|:n questions added.', $n, ['n' => Local::digits($n)]).' '.$this->leftOut($twice)));
        }
        $this->saveBank($request, $question ?? new BankQuestion, $subject);
        Activity::log($question ? 'changed' : 'added', __('LMS question bank: :name, 1 question', ['name' => $subject->t('name')]));

        return ($question ? redirect()->route('staff.lms.bank', ['subject' => $subject->id]) : redirect()->route('staff.lms.bank.question', $subject))->with('ok', $question ? __('Saved.') : __('Added. You can write the next question.'));
    }

    public function deleteQuestion(Subject $subject, BankQuestion $question): RedirectResponse
    {
        abort_if($question->subject_id !== $subject->id, 404);
        if (! $this->dropBank($question)) {
            return back()->with('notice', __('It is in a quiz that has not ended, so it cannot be deleted now.'));
        }
        Activity::log('deleted', __('LMS question bank: :name, 1 question', ['name' => $subject->t('name')]));

        return redirect()->route('staff.lms.bank', ['subject' => $subject->id])->with('ok', __('The question is deleted.'));
    }
}
