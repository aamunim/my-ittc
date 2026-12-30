<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\School;
use App\Models\Learn\Student;
use App\Models\Learn\Taught;
use App\Models\Learn\Teacher;
use App\Support\Bin;
use App\Support\Learn;
use App\Support\Local;
use App\Support\Panel;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

/** Practice Teaching: the schools, who observes there and who teaches there. */
class TeachingController extends Controller
{
    public function index(Request $request): View
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $goal = Taught::goal();
        $all = Student::where('is_active', true)->with('batch', 'school')->withCount(['taught', 'taught as observed_count' => fn ($q) => $q->whereNotNull('observed_at')])->withAvg('taught as points', 'score')->orderBy('code')->get();
        $schools = School::with('teacher')->orderBy('name')->get();
        $of = $all->groupBy('school_id');
        foreach ($schools as $s) {
            $there = $of[$s->id] ?? collect();
            $s->setAttribute('sum', (object) ['trainees' => $there->count(), 'observed' => $there->where('observed_count', '>', 0)->count(), 'taught' => $there->sum(fn ($t) => min($goal, $t->taught_count)), 'most' => $there->count() * $goal]);
        }
        $at = $schools->find($request->integer('school'));
        $list = $all->whereNotNull('school_id')->when($at, fn ($l) => $l->where('school_id', $at->id))
            ->when($words !== '', fn ($l) => $l->filter(fn ($s) => mb_stripos("$s->name $s->code", Local::latin($words)) !== false || mb_stripos($s->name, $words) !== false))->values();
        $page = max(1, $request->integer('page'));

        return view('staff.lms.schools', [
            'schools' => $schools, 'at' => $at, 'words' => $words, 'goal' => $goal, 'without' => $all->whereNull('school_id')->where('is_finished', false)->count(), 'placed' => $all->whereNotNull('school_id')->count(),
            'students' => new LengthAwarePaginator($list->forPage($page, 30), $list->count(), 30, $page, ['path' => $request->url(), 'query' => $request->except('page')]),
        ]);
    }

    /** Those with no school yet, to be given one. */
    public function without(): View
    {
        return Panel::beside('staff.lms.pane-give', ['schools' => School::withCount('students')->orderBy('name')->get(), 'batches' => self::byBatch(Student::studying()->whereNull('school_id'))], __('Give them schools'), ['Practice Teaching', route('staff.lms.schools')]);
    }

    public function give(Request $request): RedirectResponse
    {
        $data = $request->validate(['school_id' => ['required', Rule::exists('learn_schools', 'id')], 'students' => 'required|array|max:900', 'students.*' => 'integer'],
            ['school_id.required' => __('Please choose the school.'), 'students.required' => __('Tick at least one trainee.')], ['school_id' => __('School')]);
        $school = School::find($data['school_id']);
        // Whoever got one in the meantime keeps it.
        $n = Student::whereKey($data['students'])->where('is_active', true)->whereNull('school_id')->update(['school_id' => $school->id]);
        Activity::log('changed', __('LMS school: :name', ['name' => $school->name]));

        return redirect()->route('staff.lms.schools')->with('ok', trans_choice(':n trainee now has a school.|:n trainees now have a school.', $n, ['n' => Local::digits($n)]));
    }

    private static function byBatch(Builder $students): Collection
    {
        return $students->where('is_active', true)->with('batch', 'school')->withCount(['taught', 'taught as observed_count' => fn ($q) => $q->whereNotNull('observed_at')])->orderBy('code')->get()->groupBy(fn ($s) => $s->batch?->label() ?? __('Without a batch'))->sortKeysDesc();
    }

    public function goal(Request $request): RedirectResponse
    {
        Learn::save('classes', $request->validate(['classes' => 'required|integer|between:1,200'], [], ['classes' => __('Number of classes')])['classes']);
        Activity::log('changed', __('LMS: number of Practice Teaching classes'));

        return back()->with('ok', __('Saved.'));
    }

    public function edit(?School $school = null): View
    {
        return Panel::beside('staff.lms.pane-school', ['school' => $school ?? new School, 'teachers' => Teacher::where('is_active', true)->orderBy('name')->get(), 'batches' => self::byBatch(Student::query())],
            $school?->t('name') ?? __('New school'), ['Practice Teaching', route('staff.lms.schools')]);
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
        Bin::drop($school, 'school', $school->t('name'));
        Activity::log('deleted', __('LMS school: :name', ['name' => $school->name]));

        return redirect()->route('staff.lms.schools')->with('ok', __('The school is deleted. The trainees\' diaries are safe.'));
    }

    /** The batches and schools whose portfolios can be printed at once. */
    public function folios(): View
    {
        $all = Student::where('is_active', true)->has('taught')->with('batch', 'school')->get(['id', 'batch_id', 'school_id']);
        $some = fn (string $key, string $name) => $all->whereNotNull("{$key}_id")->groupBy("{$key}_id")->map(fn ($of, $id) => (object) ['name' => $name === 'label' ? $of[0]->$key->label() : $of[0]->$key->t('name'), 'url' => route('staff.lms.portfolios', [$key => $id]), 'count' => $of->count()])->sortBy('name');

        return Panel::beside('staff.lms.pane-folios', ['groups' => [__('By batch') => $some('batch', 'label'), __('By school') => $some('school', 'name')]], __('Many portfolios at once'), ['Practice Teaching', route('staff.lms.schools')]);
    }

    /** All portfolios of a batch or a school, one after another, to print or keep as one PDF. */
    public function portfolios(Request $request): View|RedirectResponse
    {
        if (! $request->hasAny('batch', 'school')) {
            return to_route('staff.lms.schools');
        }
        $data = $request->validate(['batch' => 'required_without:school|integer', 'school' => 'integer']);
        $key = isset($data['batch']) ? 'batch' : 'school';
        $all = Student::where('is_active', true)->where("{$key}_id", $data[$key])->has('taught')->with(['batch', 'school', 'taught' => fn ($q) => $q->with('school', 'teacher')->orderBy('day')->orderBy('id')])->orderBy('code')->get();
        abort_if($all->isEmpty(), 404);

        return view('learn.portfolio', ['students' => $all, 'title' => $key === 'batch' ? $all[0]->batch->label() : $all[0]->school->t('name'), 'back' => route('staff.lms.schools')]);
    }

    public function portfolio(Student $student): View
    {
        return view('learn.portfolio', ['students' => [$student->load(['school', 'batch', 'taught' => fn ($q) => $q->with('school', 'teacher')->orderBy('day')->orderBy('id')])], 'title' => "$student->name, $student->code", 'back' => $student->school_id ? route('staff.lms.school', $student->school_id) : route('staff.lms.schools')]);
    }
}
