<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Answer;
use App\Models\Learn\File;
use App\Models\Learn\Lesson;
use App\Models\Learn\Notice;
use App\Models\Learn\Question;
use App\Models\Learn\Subject;
use App\Support\Learn;
use App\Support\Panel;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Questions and answers, and what is new. */
class QuestionController extends Controller
{
    public function index(Request $request): View
    {
        $me = Learn::me();
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $questions = Question::of($me)->when($request->integer('subject'), fn ($q, $id) => $q->where('subject_id', $id))->when($words !== '', fn ($q) => Panel::like($q, ['body'], $words))
            ->withCount('answers')->when($me->isTeacher(), fn ($q) => $q->orderByRaw('case when answers_count = 0 then 0 else 1 end'))
            ->orderByDesc('is_pinned')->latest('id')->paginate(20)->withQueryString();

        return view('learn.questions', ['questions' => $questions, 'subjects' => Subject::of($me)->get(), 'words' => $words]);
    }

    public function show(int $id): View
    {
        return view('learn.question', ['question' => Question::of(Learn::me())->findOrFail($id)]);
    }

    public function ask(Request $request): View|RedirectResponse
    {
        $me = Learn::me();
        $subjects = Subject::of($me)->get();
        if ($request->isMethod('GET')) {
            $lesson = Lesson::open()->with('chapter')->whereHas('chapter', fn ($q) => $q->whereIn('subject_id', $subjects->modelKeys()))->find($request->integer('lesson'));

            return view('learn.ask', ['subjects' => $subjects, 'lesson' => $lesson, 'subject' => $lesson?->chapter->subject_id ?? $request->integer('subject')]);
        }
        $data = $request->validate(['subject_id' => ['required', Rule::in($subjects->modelKeys())], 'lesson_id' => 'nullable|integer', 'body' => 'required|string|max:2000'], ['subject_id.*' => __('Please choose the subject.'), 'body.required' => __('Please write your question.')]);
        $lesson = Lesson::open()->whereHas('chapter', fn ($q) => $q->where('subject_id', $data['subject_id']))->find($data['lesson_id'] ?? 0);
        $question = Question::create(['lesson_id' => $lesson?->id, 'student_id' => $me->id, 'is_anonymous' => Learn::anonymous() && $request->boolean('is_anonymous')] + $data);
        $subject = $subjects->find($data['subject_id']);
        Notice::tell('teacher', $subject->teachers()->pluck('learn_teachers.id'), 'question', ['name' => $subject->names(), 'go' => ['question', $question->id]]);

        return redirect()->route('learn.question', $question->id)->with('ok', __('Your question is sent.'));
    }

    public function answer(Request $request, int $id): RedirectResponse
    {
        $me = Learn::me();
        $question = Question::of($me)->findOrFail($id);
        $voice = $me->isTeacher() && $request->hasFile('voice');
        $data = $request->validate(['body' => [$voice ? 'nullable' : 'required', 'string', 'max:5000'], 'voice' => 'nullable|file'], ['body.required' => __('Please write the answer.')]);
        $question->answers()->create([
            'body' => $data['body'] ?? null, 'voice_id' => $voice ? File::keep($request->file('voice'), File::SOUNDS, 'voice', 10)->id : null,
            $me->isTeacher() ? 'teacher_id' : 'student_id' => $me->id,
        ]);
        if ($me->isTeacher() || $me->id !== $question->student_id) {
            // The one who asked, and those who said that they ask the same.
            $words = Str::limit(preg_replace('/\s+/u', ' ', $question->body), 60);
            Notice::tell('student', $question->others()->pluck('learn_students.id')->push($question->student_id)->reject(fn ($s) => ! $me->isTeacher() && $s === $me->id), 'answer', ['name' => [$words], 'go' => ['question', $id]]);
        }

        return redirect()->route('learn.question', $id)->with('ok', __('Your answer is sent.'));
    }

    /** "I have this too", or not after all. */
    public function same(int $id): RedirectResponse
    {
        $question = Question::of(Learn::me())->findOrFail($id);
        if ($question->student_id !== Learn::me()->id) {
            $question->others()->toggle([Learn::me()->id]);
        }

        return back();
    }

    /** A trainee takes back their own words. A question that has answers stays. */
    public function withdraw(int $id): RedirectResponse
    {
        $question = Question::of(Learn::me())->where('student_id', Learn::me()->id)->findOrFail($id);
        if ($question->answers->isNotEmpty()) {
            return back()->with('notice', __('It has answers, so it stays for the others.'));
        }
        $question->erase();

        return redirect()->route('learn.questions')->with('ok', __('The question is deleted.'));
    }

    // ---- the teacher

    public function pin(int $id): RedirectResponse
    {
        $question = Question::of(Learn::me())->findOrFail($id);
        $question->update(['is_pinned' => ! $question->is_pinned]);

        return back();
    }

    public function best(int $id, int $answer): RedirectResponse
    {
        $question = Question::of(Learn::me())->findOrFail($id);
        $best = $question->answers()->findOrFail($answer);
        $on = ! $best->is_best;
        $question->answers()->reorder()->update(['is_best' => false]);
        $best->update(['is_best' => $on]);

        return back();
    }

    /** A teacher removes what does not belong there: a question, or one answer. */
    public function remove(int $id, ?int $answer = null): RedirectResponse
    {
        $question = Question::of(Learn::me())->findOrFail($id);
        if ($answer) {
            $question->answers()->findOrFail($answer)->erase();

            return back()->with('ok', __('The answer is deleted.'));
        }
        $question->erase();

        return redirect()->route('learn.questions')->with('ok', __('The question is deleted.'));
    }

    // ----

    public function voice(int $id): BinaryFileResponse
    {
        return (Answer::whereHas('question', fn ($q) => $q->whereIn('subject_id', Subject::reaching(Learn::me())->select('id')))->findOrFail($id)->voice ?? abort(404))->send();
    }

    /** What is new. Seeing the list makes it read. */
    public function notices(): View
    {
        $me = Learn::me();
        if (! $me->isTeacher()) {
            Notice::remind($me);
        }
        $notices = Notice::of($me)->latest('id')->paginate(30);
        Notice::of($me)->whereNull('read_at')->update(['read_at' => now()]);
        view()->share('unread', 0);

        return view('learn.notices', ['notices' => $notices]);
    }
}
