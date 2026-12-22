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
    public function index(Request $request): View
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);

        return view('staff.lms.questions', [
            'questions' => Question::with('subject.teachers', 'lesson', 'student', 'answers.student', 'answers.teacher')->when($request->integer('subject'), fn ($q, $id) => $q->where('subject_id', $id))
                ->when($request->boolean('open'), fn ($q) => $q->doesntHave('answers'))->when($words !== '', fn ($q) => Panel::like($q, ['body'], $words))->latest('id')->paginate(30)->withQueryString(),
            'subjects' => Subject::orderBy('position')->get(), 'words' => $words,
        ]);
    }

    public function delete(Question $question): RedirectResponse
    {
        $question->erase();
        Activity::log('deleted', __('LMS question: :body', ['body' => Str::limit($question->body, 80)]));

        return back()->with('ok', __('The question is deleted.'));
    }

    public function deleteAnswer(Answer $answer): RedirectResponse
    {
        $answer->erase();
        Activity::log('deleted', __('LMS answer: :body', ['body' => Str::limit((string) $answer->body, 80)]));

        return back()->with('ok', __('The answer is deleted.'));
    }
}
