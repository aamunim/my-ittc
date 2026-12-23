<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\Answer;
use App\Models\Learn\Question;
use App\Models\Learn\Subject;
use App\Support\Panel;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\View\View;

/** All questions and answers, for the office to look over. */
class QuestionController extends Controller
{
    // What a conversation shows.
    private const WITH = ['subject.teachers', 'lesson', 'student', 'answers.student', 'answers.teacher', 'answers.voice'];

    public function index(Request $request): View
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $of = $request->integer('subject') ?: null;
        $all = fn () => Question::when($of, fn ($q) => $q->where('subject_id', $of))->when($words !== '', fn ($q) => Panel::like($q, ['body'], $words));
        $groups = ['wait' => $all()->doesntHave('answers'), 'done' => $all()->has('answers'), 'all' => $all()];
        $counts = array_map(fn ($q) => (clone $q)->count(), $groups);
        $show = $request->query('show', $request->boolean('open') ? 'wait' : '');
        if (! is_string($show) || ! isset($groups[$show])) {
            $show = $counts['wait'] ? 'wait' : 'all';
        }
        // Those that wait: the oldest first.
        $questions = $groups[$show]->with('subject', 'student')->withCount('answers')->orderBy('id', $show === 'wait' ? 'asc' : 'desc')->paginate(30)->withQueryString();
        $question = $questions->find($request->integer('id')) ?? $questions->first();

        return view('staff.lms.questions', ['questions' => $questions, 'question' => $question?->load(self::WITH)->loadCount('others'), 'subjects' => Subject::orderBy('position')->get(), 'words' => $words, 'of' => $of, 'show' => $show, 'counts' => $counts]);
    }

    public function show(Question $question): View
    {
        return Panel::beside('staff.lms.talk', ['question' => $question->load(self::WITH)->loadCount('others')], __('Question'), [__('Questions and answers'), route('staff.lms.questions')]);
    }

    public function delete(Question $question): RedirectResponse
    {
        $question->erase();
        Activity::log('deleted', __('LMS question: :body', ['body' => Str::limit($question->body, 80)]));

        // From its own page there is nothing to go back to.
        $back = url()->previous() === route('staff.lms.question', $question) ? to_route('staff.lms.questions') : back();

        return $back->with('ok', __('The question is deleted.'));
    }

    public function deleteAnswer(Answer $answer): RedirectResponse
    {
        $answer->erase();
        Activity::log('deleted', __('LMS answer: :body', ['body' => Str::limit((string) $answer->body, 80)]));

        return back()->with('ok', __('The answer is deleted.'));
    }
}
