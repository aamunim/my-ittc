<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\LoginController;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassCover;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Quiz;
use App\Models\Learn\RollCall;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Models\Learn\Teacher;
use App\Support\Gradebook;
use App\Support\Learn;
use App\Support\LearnGone;
use App\Support\LearnSync;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Roster;
use App\Support\Sheet;
use App\Support\StaffAuth;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Validation\Rule;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Who may use the LMS: trainees, who come from MY ITTC, and teachers, whom staff add here. */
class PeopleController extends Controller
{
    public function students(Request $request): View|BinaryFileResponse
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $batch = $request->integer('batch') ?: null;
        $show = $request->query('show');
        $sort = in_array($request->query('sort'), Roster::ORDERS, true) ? $request->query('sort') : 'code';
        $everyone = Roster::trainees();
        $here = $batch ? $everyone->where('batch_id', $batch) : $everyone;
        $groups = ['all' => $here, 'call' => $here->filter(fn ($s) => $s->why), 'again' => $here->filter(fn ($s) => $s->call?->isDue()), 'fee' => $here->filter(fn ($s) => $s->overdue), 'today' => $here->filter(fn ($s) => $s->seen_at?->isToday())];
        $show = is_string($show) && isset($groups[$show]) ? $show : 'all';
        $found = $groups[$show];
        if ($words !== '') {
            $found = $found->whereIn('id', Panel::like(Student::where('is_active', true), ['name', 'code'], Local::latin($words))->pluck('id'));
        }
        $found = Roster::sort($found, $sort, $request->boolean('down'));
        if ($request->has('excel')) {
            return $this->sheet($found);
        }
        $page = LengthAwarePaginator::resolveCurrentPage();

        return view('staff.lms.students', [
            'students' => (new LengthAwarePaginator($found->forPage($page, 50)->values(), $found->count(), 50, $page, ['path' => $request->url()]))->withQueryString(), 'counts' => array_map(count(...), $groups),
            'words' => $words, 'batch' => $batch, 'show' => $show, 'sort' => $sort, 'down' => $request->boolean('down'), 'batches' => Batch::whereHas('students', fn ($q) => $q->where('is_active', true))->orderBy('course')->orderByDesc('name')->get(),
            'fetched' => Learn::raw('fetched_at'), 'count' => $everyone->count(),
        ]);
    }

    /** The ticked ones: exempted from the fee rule or no longer, or their list as an Excel file. */
    public function bulk(Request $request): RedirectResponse|BinaryFileResponse
    {
        $data = $request->validate(['ids' => 'required|array', 'ids.*' => 'integer', 'do' => ['required', Rule::in(['exempt', 'end', 'excel'])]]);
        if ($data['do'] === 'excel') {
            return $this->sheet(Roster::trainees()->whereIn('id', $data['ids']));
        }
        $on = $data['do'] === 'exempt';
        $changed = Student::whereKey($data['ids'])->where('is_exempt', ! $on)->get();
        foreach ($changed as $student) {
            $student->update(['is_exempt' => $on]);
            Activity::log($on ? 'gave an exemption' : 'ended an exemption', __('LMS, fee rule: roll :code', ['code' => $student->code]));
        }

        return back()->with('ok', trans_choice(':n trainee changed.|:n trainees changed.', $changed->count(), ['n' => Local::digits($changed->count())]));
    }

    private function sheet(Collection $students): BinaryFileResponse
    {
        $rows = [[__('Roll'), __('Name'), __('Batch'), __('Last here'), __('Lessons finished (%)'), __('Attendance (%)'), __('Overdue'), __('Days late'), 'LMS', __('Worth a call'), __('Last call'), __('What was said'), __('Call again on')]];
        foreach ($students as $s) {
            $rows[] = [$s->code, $s->name, $s->batch?->label() ?? '', $s->seen_at?->format('Y-m-d') ?? '', $s->share ?? '', $s->attends ?? '', $s->overdue, $s->lateDays(), $s->feeTag()[0], implode('; ', $s->why), $s->call?->said() ?? '', $s->call?->body ?? '', $s->call?->again_on?->format('Y-m-d') ?? ''];
        }
        [$path, $type] = Sheet::make($rows);

        return response()->download($path, 'trainees-'.now()->format('Y-m-d').".$type")->deleteFileAfterSend();
    }

    /** One trainee beside the list: how they are doing, their work, marks and Practice Teaching. */
    public function student(Student $student): View
    {
        $student = Roster::trainees()->firstWhere('id', $student->id) ?? $student;
        $subjects = Subject::of($student)->get();
        $tasks = Task::withMine($student)->orderByDesc('due_on')->orderByDesc('id')->get();
        $due = $tasks->filter(fn ($t) => $t->lateBy());
        $quizzes = Quiz::withMine($student)->where('opens_at', '<=', now())->orderByDesc('closes_at')->get();

        return Panel::beside('staff.lms.pane-student', [
            's' => $student->load('school', 'leaves', 'contacts'), 'subjects' => $subjects, 'progress' => Subject::progress($student, $subjects), 'tasks' => $tasks, 'quizzes' => $quizzes,
            'handed' => $due->isEmpty() ? null : (int) round(100 * $due->filter(fn ($t) => $t->mine())->count() / $due->count()),
            'marks' => $subjects->mapWithKeys(fn ($s) => [$s->id => Gradebook::rows($s, $student->newCollection([$student]))->first()]),
            'taught' => $student->taught()->with('school')->orderByDesc('day')->orderByDesc('id')->get(),
        ], $student->name, [__('Trainees'), route('staff.lms.students')]);
    }

    /** Reads everyone from MY ITTC, as the staff member who asks. */
    public function fetch(Request $request, StaffAuth $auth): RedirectResponse
    {
        set_time_limit(120);
        try {
            $count = LearnSync::all($auth, $request->session()->get('staff')['access_token']);
        } catch (ConnectionException|RequestException $e) {
            report($e);

            return back()->with('notice', __('MY ITTC could not be reached. Try again in a little while.'));
        }
        $count && Learn::save('fetched_at', now()->toDateTimeString());

        return back()->with($count ? 'ok' : 'notice', $count ? trans_choice(':count trainee came with the name, batch and fees.|:count trainees came with their names, batches and fees.', $count, ['count' => Local::digits($count)]) : __('No active trainees were found in MY ITTC. See whether your account may see the list of students.'));
    }

    /** Trainees and batches MY ITTC no longer has, to look at before deleting them. */
    public function gone(Request $request, StaffAuth $auth): View|RedirectResponse
    {
        $gone = $this->findGone($request, $auth);

        return is_string($gone) ? redirect()->route('staff.lms.students')->with('notice', $gone) : view('staff.lms.gone', $gone);
    }

    /** Deletes them, some at a time. Asked of MY ITTC again, and only if it is the same as what was shown. */
    public function dropGone(Request $request, StaffAuth $auth): RedirectResponse
    {
        $data = $request->validate(['students' => 'required|integer', 'batches' => 'required|integer']);
        set_time_limit(300);
        $gone = $this->findGone($request, $auth);
        if (is_string($gone)) {
            return redirect()->route('staff.lms.students')->with('notice', $gone);
        }
        [$students, $batches] = [$gone['students'], $gone['batches']];
        if ([$students->count(), $batches->count()] !== [(int) $data['students'], (int) $data['batches']]) {
            return back()->with('notice', __('The list has changed meanwhile. Look at it again.'));
        }
        $now = $students->take(LearnGone::MOST);
        $more = $students->count() - $now->count();
        // The batches go with the last trainees.
        $batches = $more ? $batches->take(0) : $batches;
        LearnGone::drop($now, $batches);
        Activity::log('deleted', __('LMS: :n trainees and :b batches that MY ITTC does not have', ['n' => $now->count(), 'b' => $batches->count()]));
        $said = __('Deleted: :n trainees and :b batches. They are in the trash for 30 days.', ['n' => Local::digits($now->count()), 'b' => Local::digits($batches->count())]);

        return $more ? back()->with('ok', $said.' '.__(':n are left: press the button again.', ['n' => Local::digits($more)])) : redirect()->route('staff.lms.students')->with('ok', $said);
    }

    /** What is gone, or why that cannot be said. */
    private function findGone(Request $request, StaffAuth $auth): array|string
    {
        try {
            return LearnGone::find($auth, $request->session()->get('staff')['access_token']) ?? __('MY ITTC does not show you its trainees. Sign in again and try once more.');
        } catch (ConnectionException|RequestException $e) {
            report($e);

            return __('MY ITTC could not be reached. Try again in a little while.');
        }
    }

    public function exempt(Request $request, Student $student): RedirectResponse
    {
        $on = $request->boolean('exempt');
        $student->update(['is_exempt' => $on]);
        Activity::log($on ? 'gave an exemption' : 'ended an exemption', __('LMS, fee rule: roll :code', ['code' => $student->code]));

        return back()->with('ok', "$student->name: ".($on ? __('exempted from the fee rule.') : __('exemption ended.')));
    }

    public function teachers(): View
    {
        return view('staff.lms.teachers', ['teachers' => Roster::teachers()]);
    }

    public function newTeacher(): View
    {
        return Panel::beside('staff.lms.pane-teacher-new', ['subjects' => Subject::orderBy('position')->get()], __('New teacher'), [__('Teachers'), route('staff.lms.teachers')]);
    }

    /** One teacher beside the list: the classes of the last seven days, what waits, and their sign-in. */
    public function showTeacher(Teacher $teacher): View
    {
        $teacher = Roster::teachers()->firstWhere('id', $teacher->id);
        $from = today()->subDays(6);
        $held = ClassTime::days($teacher, $from, 7)->flatMap(fn ($classes, $day) => $classes->filter(fn ($c) => ! $c->off && $c->stands($day)->past)->map(fn ($c) => "$c->id $day"));
        $called = RollCall::where('day', '>=', $from->toDateString())->whereNotNull('class_id')->get(['class_id', 'day'])->map(fn ($r) => "$r->class_id ".$r->day->toDateString());

        return Panel::beside('staff.lms.pane-teacher', ['t' => $teacher, 'held' => $held->count(), 'called' => $held->intersect($called)->count(), 'subjects' => Subject::orderBy('position')->get(), 'covers' => ClassTime::days(ClassTime::whereHas('covers', fn ($q) => $q->where('day', '>=', today()->toDateString())), today(), 30)->map(fn ($classes) => $classes->filter(fn ($c) => $c->cover && ($c->isBy($teacher) || $c->ownTeachers()->contains($teacher))))->filter->isNotEmpty()], $teacher->t('name'), [__('Teachers'), route('staff.lms.teachers')]);
    }

    public function addTeacher(Request $request): RedirectResponse
    {
        $data = $this->teacher($request);
        $teacher = Teacher::create($data + ['password' => $password = self::password()]);
        $teacher->subjects()->sync($this->subjects($request));
        Activity::log('added', __('LMS teacher: :name', ['name' => $teacher->name]));

        return redirect()->route('staff.lms.teachers')->with('login', [$teacher->name, $teacher->phone, $password]);
    }

    public function saveTeacher(Request $request, Teacher $teacher): RedirectResponse
    {
        $teacher->update($this->teacher($request, $teacher) + ['is_active' => $request->boolean('is_active')]);
        // Who opens whose part is told on its own.
        if ($teacher->wasChanged(['staff_email', 'with_attendance'])) {
            Activity::log($teacher->staff_email || $teacher->with_attendance ? 'joined a staff sign-in to' : 'parted the staff sign-in from', __('LMS teacher: :name', ['name' => $teacher->name]));
        }
        $request->has('teaches') && $teacher->subjects()->sync($this->subjects($request));
        ClassCover::tidy();
        Activity::often('changed', __('LMS teacher: :name', ['name' => $teacher->name]));

        return back()->with('ok', __(':name: saved.', ['name' => $teacher->name]));
    }

    /** A first password again, for one who forgot theirs. Ends their logins. */
    public function newPassword(Teacher $teacher): RedirectResponse
    {
        $teacher->update(['password' => $password = self::password(), 'must_change' => true]);
        Activity::log('gave a new password', __('LMS teacher: :name', ['name' => $teacher->name]));

        return redirect()->route('staff.lms.teachers')->with('login', [$teacher->name, $teacher->phone, $password]);
    }

    /** The ids of the subjects ticked in a teacher's form. */
    private function subjects(Request $request): array
    {
        return $request->validate(['subjects' => 'nullable|array', 'subjects.*' => [Rule::exists('learn_subjects', 'id')]])['subjects'] ?? [];
    }

    private function teacher(Request $request, ?Teacher $teacher = null): array
    {
        $request->merge(['phone' => LoginController::phone((string) $request->input('phone'))]);
        // A form from before these fields leaves them as they are.
        $joined = $request->has('joins') ? ['staff_email' => mb_strtolower(trim((string) $request->input('staff_email'))) ?: null, 'with_attendance' => $request->boolean('with_attendance')] : [];
        $request->merge($joined);
        $data = $request->validate([
            'name' => 'required|string|max:200', 'name_en' => 'nullable|string|max:200',
            'phone' => ['required', Rule::unique('learn_teachers')->ignore($teacher?->id)],
            'staff_email' => ['nullable', 'email', 'max:200', Rule::unique('learn_teachers')->ignore($teacher?->id)],
        ], ['staff_email.unique' => __('This email is joined to another teacher already.'), 'phone.required' => __('The mobile number is not right. For example 01XXXXXXXXX.'), 'phone.unique' => __('There is already a teacher with this number.')], ['name' => __('Name'), 'name_en' => __('Name (English)'), 'phone' => __('Mobile number'), 'staff_email' => __('Email of their staff sign-in')]);

        return $joined + $data;
    }

    /** Easy to read out on the phone: no 0, O, 1, l or I. */
    public static function password(): string
    {
        $letters = 'abcdefghjkmnpqrstuvwxyz23456789';

        return implode('', array_map(fn () => $letters[random_int(0, strlen($letters) - 1)], range(1, 9)));
    }
}
