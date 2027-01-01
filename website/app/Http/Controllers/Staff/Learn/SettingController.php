<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Contact;
use App\Models\Learn\GoogleAccount;
use App\Models\Learn\Lesson;
use App\Models\Learn\Notice;
use App\Models\Learn\Paper;
use App\Models\Learn\Question;
use App\Models\Learn\Recording;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use App\Support\AtRisk;
use App\Support\Google;
use App\Support\Gradebook;
use App\Support\Learn;
use App\Support\Local;
use App\Support\Overview;
use App\Support\Roster;
use App\Support\Visits;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

/** The LMS's first page for staff, and its settings. */
class SettingController extends Controller
{
    public function home(): View
    {
        $active = Student::where('is_active', true);
        $papers = Paper::where('state', 'sent')->count();
        $open = Question::doesntHave('answers')->count();
        $away = AtRisk::all();
        $again = Contact::last()->filter->isDue()->whereIn('student_id', (clone $active)->pluck('id'))->count();
        $owing = Roster::teachers()->filter(fn ($t) => $t->is_active && ($t->papers || $t->questions))->sortByDesc(fn ($t) => $t->papers + $t->questions)->values();
        $days = Visits::trainees(14)->chunk(7);
        $week = (clone $active)->where('seen_at', '>=', now()->subDays(7))->count();
        $count = (clone $active)->count();
        $today = Overview::today();
        $missed = $today->where('state', 'missed')->count();
        $unseen = Recording::missing(ClassTime::query())->count();
        // Of all papers, also in a subject nobody teaches now.
        $sent = Paper::where('state', 'sent')->min('sent_at');
        $oldest = $sent ? (int) Carbon::parse($sent)->diffInDays(now()) : 0;
        $old = $owing->firstWhere('oldest', $oldest);
        $since = fn (int $n) => trans_choice(':n day|:n days', $n, ['n' => Local::digits($n)]);

        return view('staff.lms.home', [
            'steps' => Learn::state() === 'on' ? null : $this->steps(),
            'days' => $days[1], 'before' => $days[0]->values(), 'count' => $count, 'week' => $week,
            'figures' => [
                [__('Trainees this week'), Local::digits($week), __('of :count', ['count' => Local::digits($count)]), 0, $days[1]->values()->all(), route('staff.lms.students')],
                $this->percent(__('Attendance'), Overview::attendance(), __('No roll call this week'), route('staff.lms.attendance')),
                $this->percent(__('Work handed in'), Overview::handedIn(), __('Nothing was due this week'), route('staff.lms.tasks')),
                [__('Papers to mark'), Local::digits($papers), $oldest ? __('The oldest has waited :days', ['days' => $since($oldest)]) : ($papers ? __('Handed in within a day') : __('Nothing is waiting')), $oldest > 7 ? -1 : 0, [], route('staff.lms.tasks')],
            ],
            'today' => $today,
            'needs' => array_filter([
                [$missed, 'done', 'r', trans_choice('class without a roll call|classes without a roll call', $missed), null, '#today'],
                [$papers, 'pen', $oldest > 7 ? 'r' : 'y', trans_choice('paper waits for marks|papers wait for marks', $papers), $oldest ? ($old ? __('The oldest: :days, :name', ['days' => $since($oldest), 'name' => $old->t('name')]) : __('The oldest has waited :days', ['days' => $since($oldest)])) : null, route('staff.lms.tasks')],
                [$unseen, 'film', 'y', trans_choice('class without its recording|classes without their recording', $unseen), __('Online classes of the last :n days', ['n' => Local::digits(Recording::WAITS)]), route('staff.lms.recordings')],
                [$open, 'chat', 'b', trans_choice('question without an answer|questions without an answer', $open), null, route('staff.lms.questions', ['open' => 1])],
                [$away->count(), 'people', 'y', trans_choice('trainee worth a call|trainees worth a call', $away->count()), __('Away for long, work not handed in, or often absent'), route('staff.lms.students', ['show' => 'call'])],
                [$again, 'phone', 'y', trans_choice('trainee to call again|trainees to call again', $again), __('The day set for the next call has come'), route('staff.lms.students', ['show' => 'again'])],
            ], fn ($row) => $row[0]),
            'owing' => $owing,
            'away' => $away,
        ]);
    }

    /** A figure in per cent, against the week before: [name, figure, note, up or down, line, address]. */
    private function percent(string $name, object $of, string $none, string $url): array
    {
        if ($of->now === null) {
            return [$name, '–', $none, 0, $of->line, $url];
        }
        $more = $of->before === null ? 0 : $of->now - $of->before;
        $note = match (true) {
            $of->before === null => __('This week'),
            $more === 0 => __('The same as last week'),
            $more > 0 => trans_choice(':n point more than last week|:n points more than last week', $more, ['n' => Local::digits($more)]),
            default => trans_choice(':n point less than last week|:n points less than last week', -$more, ['n' => Local::digits(-$more)]),
        };

        return [$name, Local::digits($of->now).'%', $note, $more <=> 0, $of->line, $url];
    }

    /** What is to be ready before the LMS opens, in its order: [name, done, what to do, address, button]. */
    private function steps(): array
    {
        return [
            [__('Trainees'), Student::where('is_active', true)->exists(), __('Bring the trainees from MY ITTC.'), route('staff.lms.students'), __('Bring the trainees')],
            [__('Teachers'), Teacher::where('is_active', true)->exists(), __('Give each teacher a sign-in.'), route('staff.lms.teachers'), __('Add teachers')],
            [__('Subjects'), Subject::whereHas('teachers')->where('is_published', true)->exists(), __('Add the subjects, with who teaches them.'), route('staff.lms.subjects'), __('Add subjects')],
            [__('Lessons'), Lesson::where('is_published', true)->exists(), __('Put the first lessons in the subjects.'), route('staff.lms.subjects'), __('Add lessons')],
            [__('Routine'), ClassTime::exists(), __('Put the classes of the week in the routine.'), route('staff.lms.routine'), __('Set the routine')],
            [__('Open it'), false, Learn::state() === 'test' ? __('It is on trial now. When all is well, open it to everyone.') : __('Try it with a few rolls first, then open it to everyone.'), route('staff.lms.settings'), __('Go to the settings')],
        ];
    }

    public function show(Request $request): View
    {
        $pages = ['enter' => __('Who can enter'), 'fees' => __('When fees are overdue'), 'marks' => __('Parts of the marks'), 'people' => __('Trainees and teachers')] + (Google::ready() ? ['online' => __('Online classes')] : []);
        $page = $request->query('page');
        $page = is_string($page) && isset($pages[$page]) ? $page : 'enter';

        return view('staff.lms.settings', ['pages' => $pages, 'page' => $page] + match ($page) {
            'enter' => $this->enter(),
            'fees' => $this->fees(),
            'online' => self::online(),
            default => [],
        });
    }

    /** Who is on trial, and the rolls nobody has. */
    private function enter(): array
    {
        $rolls = Learn::testers();
        $found = Student::where('is_active', true)->orderBy('code')->get()->filter(fn ($s) => in_array(mb_strtoupper($s->code), $rolls))->values();

        return ['state' => Learn::state(), 'found' => $found, 'unknown' => array_values(array_diff($rolls, $found->map(fn ($s) => mb_strtoupper($s->code))->all()))];
    }

    /** The rule, whom it touches, and for the browser what each one owes: [days late, taka]. */
    private function fees(): array
    {
        $students = Student::where('is_active', true)->get();

        return ['fee' => Learn::fee(), 'count' => $students->count(), 'caught' => $students->filter(fn ($s) => $s->feeAct() !== 'none')->count(),
            'owing' => $students->filter(fn ($s) => ! $s->is_exempt && $s->overdue > 0)->map(fn ($s) => [$s->lateDays(), $s->overdue])->values()];
    }

    /** Who has connected Google and who has not: trainees of the batches with a class, and their teachers. */
    public static function online(): array
    {
        $classes = ClassTime::where(fn ($q) => $q->whereNull('on_day')->orWhere('on_day', '>=', today()->subDays(14)->toDateString()))->with('subject.batches', 'subject.teachers', 'teacher')->get();
        $batches = $classes->flatMap(fn ($c) => $c->batch_id ? [$c->batch_id] : $c->subject->batches->modelKeys())->unique();
        $teachers = $classes->flatMap(fn ($c) => $c->ownTeachers())->unique('id')->where('is_active', true)->sortBy('name')->values();
        $students = Student::studying()->whereIn('batch_id', $batches)->with('batch')->orderBy('code')->get();
        $ok = GoogleAccount::where(fn ($q) => $q->whereNull('teacher_id')->orWhereNotNull('refresh_token'))->get(['teacher_id', 'student_id']);

        return ['teachers' => $teachers, 'students' => $students, 'noTeachers' => $teachers->whereNotIn('id', $ok->pluck('teacher_id')->filter())->values(), 'noStudents' => $students->whereNotIn('id', $ok->pluck('student_id')->filter())->values()];
    }

    /** Asks those who have not connected Google to do it, by a notice of the LMS and the app. Not twice on a day. */
    public function remind(): RedirectResponse
    {
        abort_unless(Google::ready(), 404);
        $all = self::online();
        foreach (['student' => $all['noStudents'], 'teacher' => $all['noTeachers']] as $to => $who) {
            Notice::nudge($to, $who->pluck('id'), 'connect', ['go' => ['online']], 'connect-'.today()->toDateString());
        }
        $n = $all['noStudents']->count() + $all['noTeachers']->count();
        Activity::log('changed', __('Asked to connect Google: :n', ['n' => Local::digits($n)]));

        return back()->with('ok', trans_choice(':n person is told.|:n people are told.', $n, ['n' => Local::digits($n)]));
    }

    /** Each page of the settings sends its own, and only what was sent is saved. */
    public function save(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'state' => ['sometimes', 'required', Rule::in(array_keys(Learn::STATES))],
            'testers' => 'nullable|string|max:2000',
            'act' => ['sometimes', 'required', Rule::in(array_keys(Learn::ACTS))],
            'days' => 'required_with:act|integer|min:0|max:365',
            'min' => 'required_with:act|integer|min:0|max:1000000',
            'open' => 'array',
            'open.*' => ['nullable', Rule::in(array_keys(Learn::PARTS))],
            'late' => ['sometimes', 'required', Rule::in(array_keys(Learn::LATE))],
            'cap' => 'sometimes|required|integer|between:1,'.Learn::MOST,
            'anonymous' => 'boolean',
            'teachers_add' => 'boolean',
            'meet_need' => 'sometimes|required|integer|between:1,100',
            'meet_late' => 'sometimes|required|integer|between:0,120',
        ], ['days.required_with' => __('Write the number of days.'), 'min.required_with' => __('Write the amount.')], ['days' => __('Number of days'), 'min' => __('Amount'), 'testers' => __('Roll'), 'cap' => __('Most MB'), 'meet_need' => __('Per cent of the class'), 'meet_late' => __('Minutes')]);
        if ($request->has('split')) {
            $split = Gradebook::readSplit($request->input('split'));
            if (is_string($split) || Gradebook::tooMuch($split)) {
                throw ValidationException::withMessages(['split' => is_string($split) ? $split : __('A subject already has higher marks than this. Correct those first, or give that subject its own parts.')]);
            }
            Learn::save('split', json_encode($split));
        }
        $was = Learn::state();
        foreach (['state', 'testers', 'late', 'cap', 'meet_need', 'meet_late'] as $key) {
            if (array_key_exists($key, $data)) {
                Learn::save($key, $data[$key]);
            }
        }
        if (isset($data['act'])) {
            Learn::save('fee', json_encode(['act' => $data['act'], 'days' => (int) $data['days'], 'min' => (int) $data['min'], 'open' => array_values(array_filter($data['open'] ?? []))]));
        }
        foreach (['anonymous', 'teachers_add'] as $key) {
            if (isset($data[$key])) {
                Learn::save($key, $data[$key] ? '1' : '0');
            }
        }
        $new = $data['state'] ?? $was;
        $what = __('LMS settings:state', ['state' => $new !== $was ? ': '.__(Learn::STATES[$new]) : '']);
        $new !== $was ? Activity::log('changed', $what) : Activity::often('changed', $what);

        return back()->with('ok', __('Saved.'));
    }
}
