<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\ClassCover;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Notice;
use App\Models\Learn\School;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use App\Support\Calendar;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Register;
use App\Support\Results;
use App\Support\Sheet;
use App\Support\TeacherSheet;
use App\Support\TeacherWork;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use RuntimeException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** The teachers' duties: who stands in for whom, who takes over from whom, what each did, and many teachers at once. */
class DutyController extends Controller
{
    /** The classes of a teacher on a day they cannot come, each with who can take it. */
    public function away(Request $request, Teacher $teacher): View
    {
        // The days ahead on which there is a class of this teacher.
        $days = ClassTime::days(ClassTime::query(), today(), 21)->filter(fn ($classes) => $classes->contains(fn ($c) => self::has($c, $teacher)))->keys();
        $day = Calendar::day($request->query('day')) ?? CarbonImmutable::parse($days->first(fn ($d) => $d > today()->toDateString()) ?? today());
        $busy = Calendar::busy($day);
        $classes = $this->ofDay($teacher, $day)->each(fn ($c) => $c->setAttribute('busy', RoutineController::busy($c, $busy)));

        return Panel::beside('staff.lms.pane-away', ['t' => $teacher, 'day' => $day, 'days' => $days, 'classes' => $classes, 'others' => Teacher::where('is_active', true)->whereKeyNot($teacher->id)->with('subjects:id')->orderBy('name')->get()],
            __(':name is away', ['name' => $teacher->t('name')]), [$teacher->t('name'), route('staff.lms.teacher', $teacher)]);
    }

    /** By the routine theirs, or theirs for that day; not those called off. */
    private function ofDay(Teacher $teacher, CarbonImmutable $day): Collection
    {
        return ClassTime::days(ClassTime::query(), $day, 1)->first()->filter(fn ($c) => self::has($c, $teacher))->values();
    }

    private static function has(ClassTime $class, Teacher $teacher): bool
    {
        return ! $class->off && ($class->isBy($teacher) || $class->ownTeachers()->contains($teacher));
    }

    public function saveAway(Request $request, Teacher $teacher): RedirectResponse
    {
        $data = $request->validate(['day' => 'required|date_format:Y-m-d', 'do' => 'required|array', 'do.*' => 'nullable|string|max:20', 'why' => 'nullable|string|max:200'], ['do.required' => __('There is no class of this teacher on that day.')]);
        $day = CarbonImmutable::parse($data['day']);
        $people = Teacher::where('is_active', true)->get()->keyBy('id');
        [$given, $off] = [0, 0];
        foreach ($this->ofDay($teacher, $day) as $c) {
            $do = $data['do'][$c->id] ?? null;
            if ($do === 'off') {
                RoutineController::cancel($c, $day, $data['why'] ?? null);
                $off++;
            } elseif ($do === 'own') {
                ClassCover::put($c, $day, null);
            } elseif ($do !== null && $people->has((int) $do)) {
                $given += (int) ClassCover::put($c, $day, $people[(int) $do]);
            }
        }
        if ($given || $off) {
            Activity::log('changed', __('LMS: classes of :name on :day', ['name' => $teacher->name, 'day' => Local::date($day)]));
        }

        return redirect()->route('staff.lms.routine', ['from' => $data['day']])->with('ok', __(':given given to others, :off cancelled.', ['given' => Local::digits($given), 'off' => Local::digits($off)]));
    }

    /** What a teacher has, to be given to another for good. */
    public function handOver(Teacher $teacher): View
    {
        return Panel::beside('staff.lms.pane-hand-over', ['t' => $teacher, 'subjects' => $this->duties($teacher), 'schools' => School::where('teacher_id', $teacher->id)->withCount('students')->orderBy('name')->get(), 'others' => Teacher::where('is_active', true)->whereKeyNot($teacher->id)->orderBy('name')->get()],
            __('Hand over'), [$teacher->t('name'), route('staff.lms.teacher', $teacher)]);
    }

    /** Subjects they teach, or have a class of, with the number of classes named for them in "mine". */
    private function duties(Teacher $teacher): Collection
    {
        $classes = ClassTime::where('teacher_id', $teacher->id)->where(fn ($q) => $q->whereNull('on_day')->orWhereDate('on_day', '>=', today()))->selectRaw('subject_id, count(*) as n')->groupBy('subject_id')->pluck('n', 'subject_id');

        return Subject::whereIn('id', $teacher->subjects()->pluck('learn_subjects.id')->merge($classes->keys()))->orderBy('position')->orderBy('id')->get()->each(fn ($s) => $s->setAttribute('mine', (int) ($classes[$s->id] ?? 0)));
    }

    public function saveHandOver(Request $request, Teacher $teacher): RedirectResponse
    {
        $data = $request->validate(['to' => ['required', Rule::exists('learn_teachers', 'id')->where('is_active', true), Rule::notIn([$teacher->id])], 'subjects' => 'nullable|array', 'subjects.*' => 'integer', 'schools' => 'nullable|array', 'schools.*' => 'integer'],
            ['to.required' => __('Choose who takes over.')], ['to' => __('Who takes over')]);
        $to = Teacher::findOrFail($data['to']);
        $subjects = $this->duties($teacher)->whereIn('id', $data['subjects'] ?? []);
        $schools = School::where('teacher_id', $teacher->id)->whereKey($data['schools'] ?? [])->get();
        $stop = $request->boolean('stop');
        if ($subjects->isEmpty() && $schools->isEmpty() && ! $stop) {
            throw ValidationException::withMessages(['subjects' => __('Tick at least one thing.')]);
        }
        DB::transaction(function () use ($teacher, $to, $subjects, $schools, $stop, $request) {
            foreach ($subjects as $s) {
                // One who only had a class of the subject gives only that.
                $s->teachers()->whereKey($teacher->id)->exists() && $s->teachers()->syncWithoutDetaching([$to->id]);
                $request->boolean('both') || $s->teachers()->detach($teacher->id);
                // What was held stays with the one who held it.
                ClassTime::where('teacher_id', $teacher->id)->where('subject_id', $s->id)->where(fn ($q) => $q->whereNull('on_day')->orWhereDate('on_day', '>=', today()))->update(['teacher_id' => $to->id]);
                Notice::tell('teacher', [$to->id], 'given', ['name' => $s->names(), 'go' => ['subject', $s->id]]);
            }
            foreach ($schools as $school) {
                $school->update(['teacher_id' => $to->id]);
                Notice::tell('teacher', [$to->id], 'observe', ['name' => [$school->name, $school->name_en], 'go' => ['teaching']]);
            }
            if ($stop) {
                // The days on which they stood in for someone go along.
                foreach (ClassCover::where('teacher_id', $teacher->id)->whereDate('day', '>=', today())->get() as $cover) {
                    ClassCover::put($cover->lesson, $cover->day, $to);
                }
                $teacher->update(['is_active' => false]);
            }
            ClassCover::tidy();
        });
        Activity::log('changed', __('LMS: duties of :name to :to', ['name' => $teacher->name, 'to' => $to->name]));

        return redirect()->route('staff.lms.teachers')->with('ok', __(':to has taken over.', ['to' => $to->t('name')]));
    }

    /** What each teacher did in a month, on paper. */
    public function report(Request $request): View
    {
        $month = $this->month($request);
        $lang = $request->query('lang') === 'bn' ? 'bn' : 'en';
        $rows = TeacherWork::of($month);

        return view('staff.lms.teachers-report', ['month' => $month, 'lang' => $lang, 'months' => Register::months()->reject(fn ($m) => $m->isFuture()),
            'paper' => $rows->isEmpty() ? null : Results::in($lang, fn () => view('staff.lms.paper-teachers', ['rows' => $rows, 'month' => $month, 'columns' => TeacherWork::columns(), 'options' => ['signs' => ['', 'Principal', '']]])->render())]);
    }

    public function excel(Request $request): BinaryFileResponse
    {
        $month = $this->month($request);
        $columns = TeacherWork::columns();
        $rows = TeacherWork::of($month)->map(fn ($t) => [$t->t('name'), ...array_map(fn ($key) => $t->$key ?? '', array_keys($columns))]);
        [$path, $type] = Sheet::make([[__('Teacher'), ...array_values($columns)], ...$rows]);

        return response()->download($path, 'teachers-'.$month->format('Y-m').".$type")->deleteFileAfterSend();
    }

    private function month(Request $request): CarbonImmutable
    {
        $asked = $request->query('month');

        return CarbonImmutable::parse(is_string($asked) && preg_match('/^20\d\d-(0[1-9]|1[0-2])$/', $asked) ? "$asked-01" : today())->startOfMonth();
    }

    public function import(): View
    {
        return Panel::beside('staff.lms.pane-teachers-in', [], __('Teachers from Excel'), [__('Teachers'), route('staff.lms.teachers')]);
    }

    public function pattern(): BinaryFileResponse
    {
        [$path, $type] = Sheet::make([[__('Name'), __('Name (English)'), __('Mobile number'), __('Subjects')], ['নমুনা শিক্ষক', 'Sample Teacher', '01XXXXXXXXX', Subject::orderBy('position')->limit(2)->get()->map->t('name')->join(', ')]]);

        return response()->download($path, "teachers-empty.$type")->deleteFileAfterSend();
    }

    /** What the file has, before it is saved. */
    public function read(Request $request): View
    {
        $data = $request->validate(['file' => 'nullable|file|max:10240', 'text' => 'nullable|string|max:100000|required_without:file'], ['text.required_without' => __('Give a file, or copy from Excel and paste.')], ['file' => __('File'), 'text' => __('Text')]);
        try {
            $read = TeacherSheet::read($request->hasFile('file') ? Sheet::file($request->file('file')->getRealPath(), true) : Sheet::text($data['text'], true));
        } catch (RuntimeException $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }

        return view('staff.lms.teachers-in', ['read' => $read]);
    }

    /** Adds those that were shown, each with a first password. */
    public function keep(Request $request): RedirectResponse
    {
        $all = json_decode((string) $request->input('teachers'), true);
        $good = collect(is_array($all) ? $all : [])->filter(fn ($t) => is_array($t) && is_string($t['name'] ?? null) && trim($t['name']) !== '' && mb_strlen($t['name']) <= 200 && mb_strlen((string) ($t['name_en'] ?? '')) <= 200 && preg_match('/^01[3-9]\d{8}$/', (string) ($t['phone'] ?? '')))->unique('phone')->take(TeacherSheet::MOST);
        $here = Teacher::whereIn('phone', $good->pluck('phone'))->pluck('phone')->flip();
        $logins = [];
        DB::transaction(function () use ($good, $here, &$logins) {
            foreach ($good->reject(fn ($t) => isset($here[$t['phone']])) as $one) {
                $teacher = Teacher::create(['name' => trim($one['name']), 'name_en' => $one['name_en'] ?? null, 'phone' => $one['phone'], 'password' => $password = PeopleController::password()]);
                $teacher->subjects()->sync(Subject::whereKey(array_filter((array) ($one['subjects'] ?? []), is_int(...)))->pluck('id'));
                $logins[] = [$teacher->name, $teacher->phone, $password];
            }
        });
        if ($logins) {
            Activity::log('added', trans_choice('LMS: :n teacher|LMS: :n teachers', count($logins), ['n' => Local::digits(count($logins))]));
        }

        return redirect()->route('staff.lms.teachers')->with($logins ? 'logins' : 'notice', $logins ?: __('The file has nothing new.'));
    }
}
