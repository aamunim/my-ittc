<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Attempt;
use App\Models\Learn\BankQuestion;
use App\Models\Learn\Batch;
use App\Models\Learn\Quiz;
use App\Models\Learn\Subject;
use App\Support\Learn;
use App\Support\Local;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\View\View;

/** Quizzes: a trainee takes them, a teacher makes them from the question bank. */
class QuizController extends Controller
{
    use SavesQuizzes;

    private const PRACTICE = 10; // questions at a time

    public function index(): View
    {
        $me = Learn::me();
        if ($me->isTeacher()) {
            return view('learn.teacher.quizzes', ['quizzes' => Quiz::of($me)->with('subject', 'batch')->withCount('questions', 'attempts')->latest('opens_at')->latest('id')->paginate(30), 'subjects' => Subject::of($me)->get()]);
        }
        if ($me->shut('quiz')) {
            return $this->closed();
        }
        Attempt::settle(Attempt::where('student_id', $me->id));
        $open = Quiz::waiting($me)->get();

        return view('learn.quizzes', ['open' => $open, 'rest' => Quiz::withMine($me)->whereKeyNot($open->modelKeys())->latest('opens_at')->latest('id')->paginate(20),
            'practice' => Subject::of($me)->whereIn('id', BankQuestion::where('in_practice', true)->select('subject_id'))->withCount(['bank' => fn ($q) => $q->where('in_practice', true)])->get()]);
    }

    /** Before it, during it and after it. */
    public function show(int $id): View|RedirectResponse
    {
        $me = Learn::me();
        if ($me->isTeacher()) {
            return view('learn.teacher.quiz', $this->quizResults(Quiz::of($me)->with('subject.batches', 'batch')->withCount('questions')->findOrFail($id)));
        }
        if ($me->shut('quiz')) {
            return $this->closed();
        }
        $quiz = Quiz::withMine($me)->findOrFail($id);
        $mine = $quiz->mine()?->setRelation('quiz', $quiz);
        if ($mine && ! $mine->done_at && $mine->isOver()) {
            $mine->finish($mine->ends_at);
        }

        return match (true) {
            ! $mine => view('learn.quiz', ['quiz' => $quiz]),
            $mine->mayRepeat() => view('learn.quiz', ['quiz' => $quiz]),
            (bool) $mine->done_at => $this->result($mine, $quiz->t('title')),
            default => $this->paper($mine, $quiz->t('title')),
        };
    }

    public function start(int $id): RedirectResponse
    {
        $me = Learn::me();
        abort_if($me->shut('quiz'), 403);
        $quiz = Quiz::withMine($me)->findOrFail($id);
        $mine = $quiz->mine();
        if (! $mine || $mine->mayRepeat()) {
            if (! $quiz->isOpen()) {
                return back()->with('notice', __('This quiz is not open now.'));
            }
            $questions = $quiz->questions->shuffle()->take($quiz->size());
            // Never past the quiz's own end.
            $ends = $quiz->minutes ? now()->addMinutes($quiz->minutes)->min($quiz->closes_at) : $quiz->closes_at;
            if ($mine) {
                $mine->repeat(Attempt::sheet($questions), $ends);

                return redirect()->route('learn.quiz', $id);
            }
            // Pressed twice: the first one stands.
            $quiz->attempts()->createOrFirst(['student_id' => $me->id], ['subject_id' => $quiz->subject_id, 'sheet' => Attempt::sheet($questions), 'out_of' => $questions->count(), 'ends_at' => $ends]);
        }

        return redirect()->route('learn.quiz', $id);
    }

    /** Some questions of a subject to practise with, as often as one likes. */
    public function practise(int $subject): RedirectResponse
    {
        $me = Learn::me();
        abort_if($me->shut('quiz'), 403);
        $subject = Subject::of($me)->findOrFail($subject);
        $questions = BankQuestion::where('subject_id', $subject->id)->where('in_practice', true)->inRandomOrder()->limit(self::PRACTICE)->get();
        abort_if($questions->isEmpty(), 404);
        // Only the last one is kept.
        Attempt::where('student_id', $me->id)->whereNull('quiz_id')->delete();
        $attempt = Attempt::create(['subject_id' => $subject->id, 'student_id' => $me->id, 'sheet' => Attempt::sheet($questions), 'out_of' => $questions->count()]);

        return redirect()->route('learn.practice', $attempt->id);
    }

    public function practice(int $id): View
    {
        if (Learn::me()->shut('quiz')) {
            return $this->closed();
        }
        $attempt = Attempt::where('student_id', Learn::me()->id)->whereNull('quiz_id')->with('subject')->findOrFail($id);
        $title = __('Practice: :subject', ['subject' => $attempt->subject->t('name')]);

        return $attempt->done_at ? $this->result($attempt, $title) : $this->paper($attempt, $title);
    }

    /** The answers so far, sent while answering ("save"), or all of them. */
    public function answer(Request $request, int $id): RedirectResponse|Response|JsonResponse
    {
        $me = Learn::me();
        $attempt = Attempt::where('student_id', $me->id)->with('quiz')->findOrFail($id);
        if (! $attempt->isOver()) {
            $attempt->answers = $attempt->clean($request->input('a')) + ($attempt->answers ?? []);
            if ($request->boolean('save')) {
                // One that arrives after the last button changes nothing.
                Attempt::whereKey($attempt->id)->whereNull('done_at')->update(['answers' => json_encode((object) $attempt->answers)]);
            } else {
                $attempt->finish();
            }
        } elseif (! $attempt->done_at) {
            $attempt->finish($attempt->ends_at);
        }
        if ($request->boolean('save')) {
            // The teacher may have changed when it closes: the page goes by what is left now.
            return $attempt->done_at || ! $attempt->ends_at ? response()->noContent($attempt->done_at ? 410 : 204) : response()->json(['left' => self::left($attempt)]);
        }

        return redirect()->route($attempt->quiz_id ? 'learn.quiz' : 'learn.practice', $attempt->quiz_id ?? $attempt->id);
    }

    private function paper(Attempt $attempt, string $title): View
    {
        return view('learn.answer', ['attempt' => $attempt, 'title' => $title, 'left' => $attempt->ends_at ? self::left($attempt) : null]);
    }

    private static function left(Attempt $attempt): int
    {
        return max(0, (int) now()->diffInSeconds($attempt->ends_at));
    }

    /** With a lesson to read again for each question that was not right: the first one of its chapter. */
    private function result(Attempt $attempt, string $title): View
    {
        $wrong = collect($attempt->tells() && ! Learn::me()->shut('lesson') ? $attempt->sheet : [])->filter(fn ($q, $i) => ($attempt->answers[$i] ?? null) !== $q['right'])->pluck('id');

        return view('learn.result', ['attempt' => $attempt, 'title' => $title,
            'again' => BankQuestion::with(['chapter.lessons' => fn ($q) => $q->open()])->whereKey($wrong)->whereNotNull('chapter_id')->get()->mapWithKeys(fn ($q) => [$q->id => $q->chapter?->lessons->first()])->filter()]);
    }

    private function closed(): View
    {
        return view('learn.closed', ['title' => __('Quizzes')]);
    }

    // ---- the teacher

    public function edit(Request $request, ?int $id = null): View|RedirectResponse
    {
        $me = Learn::me();
        $quiz = $id ? Quiz::of($me)->findOrFail($id) : $this->newQuiz();
        $subject = Subject::of($me)->findOrFail($quiz->subject_id ?? $request->integer('subject'));
        if ($request->isMethod('GET')) {
            return view('learn.teacher.edit-quiz', $this->quizForm($quiz, $subject) + ['batches' => Batch::orderBy('course')->orderByDesc('name')->get()]);
        }
        $this->saveQuiz($request, $quiz, $subject);

        return redirect()->route('learn.quiz', $quiz->id)->with('ok', $id ? __('Saved.') : __('Given to the class.'));
    }

    public function delete(int $id): RedirectResponse
    {
        return $this->dropQuiz(Quiz::of(Learn::me())->findOrFail($id))
            ? redirect()->route('learn.quizzes')->with('ok', __('The quiz is deleted.'))
            : back()->with('notice', __('Someone has taken it, so it cannot be deleted. You can hide it.'));
    }

    public function bank(Request $request): View
    {
        return view('learn.teacher.bank', $this->bankList($request, Subject::of(Learn::me())));
    }

    /** One question: a new one in a subject, or an old one. Or many at once. */
    public function question(Request $request, int $subject, ?int $id = null): View|RedirectResponse
    {
        $subject = Subject::of(Learn::me())->with('chapters')->findOrFail($subject);
        $question = $id ? BankQuestion::where('subject_id', $subject->id)->findOrFail($id) : new BankQuestion(['options' => []]);
        if ($request->isMethod('GET')) {
            return view('learn.teacher.edit-bank', ['question' => $question, 'subject' => $subject]);
        }
        if (! $id && $request->has('many')) {
            [$n, $twice] = $this->pasteBank($request, $subject);

            return redirect()->route('learn.bank', ['subject' => $subject->id])->with('ok', trim(trans_choice(':n question is added.|:n questions are added.', $n, ['n' => Local::digits($n)]).' '.$this->leftOut($twice)));
        }
        $this->saveBank($request, $question, $subject);

        return ($id ? redirect()->route('learn.bank', ['subject' => $subject->id]) : redirect()->route('learn.bank.edit', $subject->id))->with('ok', $id ? __('Saved.') : __('Added. You can write the next one.'));
    }

    public function dropQuestion(int $subject, int $id): RedirectResponse
    {
        $question = BankQuestion::where('subject_id', Subject::of(Learn::me())->findOrFail($subject)->id)->findOrFail($id);

        return $this->dropBank($question)
            ? redirect()->route('learn.bank', ['subject' => $subject])->with('ok', __('The question is deleted.'))
            : back()->with('notice', __('It is in a quiz that is not over, so it stays for now.'));
    }
}
