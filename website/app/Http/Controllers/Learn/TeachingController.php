<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\MarkChange;
use App\Models\Learn\Notice;
use App\Models\Learn\Taught;
use App\Support\Learn;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\View\View;

/** Practice Teaching: the trainee's diary, and the observer's points. */
class TeachingController extends Controller
{
    public function index(): View
    {
        $me = Learn::me();
        if ($me->isTeacher()) {
            return view('learn.teacher.teaching', [
                'trainees' => Taught::trainees($me)->with('school')->withCount(['taught', 'taught as observed_count' => fn ($q) => $q->whereNotNull('observed_at')])->orderBy('school_id')->orderBy('code')->get(),
                'waiting' => $this->seen()->whereNull('observed_at')->with('student')->orderByDesc('day')->orderByDesc('id')->limit(30)->get(),
            ]);
        }

        return view('learn.teaching', ['taught' => $this->seen()->orderByDesc('day')->orderByDesc('id')->paginate(30)]);
    }

    public function show(int $id): View
    {
        return view('learn.taught', ['one' => $this->seen()->with('student', 'school', 'teacher')->findOrFail($id)]);
    }

    /** All of a trainee's classes on one page, to print or keep as a PDF. */
    public function portfolio(?int $student = null): View
    {
        $me = Learn::me();
        $student = $me->isTeacher() ? Taught::trainees($me)->findOrFail($student) : $me;

        return view('learn.portfolio', ['students' => [$student->load(['school', 'batch', 'taught' => fn ($q) => $q->with('school', 'teacher')->orderBy('day')->orderBy('id')])], 'title' => "$student->name, $student->code", 'back' => route('learn.teaching')]);
    }

    // ---- the trainee

    public function edit(Request $request, ?int $id = null): View|RedirectResponse
    {
        $me = Learn::me();
        $one = $id ? $this->seen()->findOrFail($id) : new Taught(['day' => today()]);
        if ($request->isMethod('GET')) {
            return view('learn.edit-taught', ['one' => $one, 'classes' => $me->taught()->select('class')->distinct()->limit(20)->pluck('class')]);
        }
        $rules = array_fill_keys(array_keys(Taught::plan()), 'nullable|string|max:5000');
        // After the observation the day, the class and the topic stay as they were seen.
        $data = $request->validate($rules + ($one->observed_at ? [] : ['day' => 'required|date_format:Y-m-d|before_or_equal:'.today()->addMonth()->toDateString(), 'topic' => 'required|string|max:200', 'class' => 'required|string|max:100']),
            ['topic.required' => __('Please write the topic.'), 'class.required' => __('Please write the class.'), 'day.*' => __('Please look at the day.')]);
        $one->fill($data);
        if (! $id) {
            $one->fill(['student_id' => $me->id, 'school_id' => $me->school_id]);
        }
        $one->save();

        return redirect()->route('learn.taught', $one->id)->with('ok', $id ? __('Saved.') : __('Added to the diary.'));
    }

    public function delete(int $id): RedirectResponse
    {
        // One that was observed stays.
        $gone = $this->seen()->whereNull('observed_at')->whereKey($id)->delete();

        return $gone ? redirect()->route('learn.teaching')->with('ok', __('The class is deleted.')) : back()->with('notice', __('It was observed, so it stays.'));
    }

    // ---- the observer

    /** The points of a class: one from the diary, or one the trainee has not written yet. */
    public function observe(Request $request, int $student, ?int $id = null): View|RedirectResponse|Response
    {
        $me = Learn::me();
        $student = Taught::trainees($me)->findOrFail($student);
        $one = $id ? $student->taught()->findOrFail($id) : new Taught(['day' => today()]);
        if ($request->isMethod('GET')) {
            return view('learn.teacher.observe', ['one' => $one, 'student' => $student]);
        }
        $n = count(Taught::lines());
        $data = $request->validate(['points' => "required|array|size:$n", 'points.*' => 'required|integer|between:0,'.Taught::MOST, 'comment' => 'nullable|string|max:3000']
            + ($id ? [] : ['day' => 'required|date_format:Y-m-d|before_or_equal:today', 'topic' => 'required|string|max:200', 'class' => 'required|string|max:100']),
            ['points.*' => __('Please give points for every line.'), 'topic.required' => __('Please write the topic.'), 'class.required' => __('Please write the class.')]);
        if (! $id) {
            // Sent again by a phone that did not hear the answer: the same class.
            $one = $student->taught()->where('teacher_id', $me->id)->whereDate('day', $data['day'])->where('topic', $data['topic'])->where('class', $data['class'])->first()
                ?? new Taught(['student_id' => $student->id, 'school_id' => $student->school_id, 'day' => $data['day'], 'topic' => $data['topic'], 'class' => $data['class']]);
        }
        $was = $one->score;
        $points = array_map(intval(...), array_values($data['points']));
        $one->fill(['points' => $points, 'score' => array_sum($points), 'comment' => $data['comment'] ?? null, 'teacher_id' => $me->id, 'observed_at' => $one->observed_at ?? now()])->save();
        if ($was !== null && $was !== $one->score) {
            MarkChange::create(['student_id' => $student->id, 'what' => mb_substr('Practice Teaching: '.$one->topic, 0, 250), 'was' => $was, 'now' => $one->score, 'who' => $me->called()]);
        } elseif ($was === null) {
            Notice::tell('student', [$student->id], 'observed', ['name' => $one->names(), 'go' => ['taught', $one->id]]);
        }
        if ($request->expectsJson()) {
            return response()->noContent();
        }

        return redirect()->route('learn.teaching')->with('ok', __('Given to the trainee.'));
    }

    /** The trainee's own classes, or those of a teacher's schools. */
    private function seen()
    {
        $me = Learn::me();

        return $me->isTeacher() ? Taught::whereIn('student_id', Taught::trainees($me)->select('id')) : Taught::where('student_id', $me->id);
    }
}
