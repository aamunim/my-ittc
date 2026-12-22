<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\School;
use App\Models\Learn\Student;
use App\Models\Learn\Taught;
use App\Models\Learn\Teacher;
use App\Support\Learn;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

/** Practice Teaching: the schools, who observes there and who teaches there. */
class TeachingController extends Controller
{
    public function index(): View
    {
        return view('staff.lms.schools', [
            'schools' => School::with('teacher')->withCount('students')->orderBy('name')->get(),
            'observed' => Taught::whereNotNull('observed_at')->join('learn_students as s', 's.id', '=', 'learn_taught.student_id')->where('s.is_active', true)->whereNotNull('s.school_id')->selectRaw('s.school_id, count(distinct s.id) as n')->groupBy('s.school_id')->pluck('n', 's.school_id'),
            'without' => Student::where('is_active', true)->whereNull('school_id')->count(),
        ]);
    }

    public function goal(Request $request): RedirectResponse
    {
        Learn::save('classes', $request->validate(['classes' => 'required|integer|between:1,200'], [], ['classes' => __('Number of classes')])['classes']);
        Activity::log('changed', __('LMS: number of Practice Teaching classes'));

        return back()->with('ok', __('Saved.'));
    }

    public function edit(?School $school = null): View
    {
        return view('staff.lms.school', [
            'school' => $school ?? new School, 'teachers' => Teacher::where('is_active', true)->orderBy('name')->get(),
            'batches' => Student::where('is_active', true)->with('batch', 'school')->withCount(['taught', 'taught as observed_count' => fn ($q) => $q->whereNotNull('observed_at')])->orderBy('code')->get()->groupBy(fn ($s) => $s->batch?->label() ?? __('Without a batch'))->sortKeysDesc(),
        ]);
    }

    public function save(Request $request, ?School $school = null): RedirectResponse
    {
        $data = $request->validate([
            'name' => 'required|string|max:200', 'name_en' => 'nullable|string|max:200', 'address' => 'nullable|string|max:300', 'teacher_id' => ['nullable', Rule::exists('learn_teachers', 'id')],
            'students' => 'array|max:900', 'students.*' => 'integer',
        ], [], ['name' => __('Name of the school')]);
        $new = ! $school;
        $school ??= new School;
        $school->fill(collect($data)->except('students')->all())->save();
        $ids = array_map(intval(...), $data['students'] ?? []);
        Student::where('school_id', $school->id)->where('is_active', true)->whereKeyNot($ids)->update(['school_id' => null]);
        Student::whereKey($ids)->where('is_active', true)->update(['school_id' => $school->id]);
        Activity::log($new ? 'added' : 'changed', __('LMS school: :name', ['name' => $school->name]));

        return redirect()->route('staff.lms.schools')->with('ok', __('Saved.'));
    }

    public function delete(School $school): RedirectResponse
    {
        $school->delete();
        Activity::log('deleted', __('LMS school: :name', ['name' => $school->name]));

        return redirect()->route('staff.lms.schools')->with('ok', __('The school is deleted. The trainees\' diaries are safe.'));
    }

    public function portfolio(Student $student): View
    {
        return view('learn.portfolio', ['student' => $student->load('school', 'batch'), 'taught' => $student->taught()->with('school', 'teacher')->orderBy('day')->orderBy('id')->get(), 'back' => $student->school_id ? route('staff.lms.school', $student->school_id) : route('staff.lms.schools')]);
    }
}
