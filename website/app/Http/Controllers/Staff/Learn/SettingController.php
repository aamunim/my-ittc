<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Lesson;
use App\Models\Learn\Paper;
use App\Models\Learn\Question;
use App\Models\Learn\Student;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use App\Support\AtRisk;
use App\Support\Gradebook;
use App\Support\Learn;
use App\Support\Local;
use App\Support\Overview;
use App\Support\Visits;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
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
        $owing = $this->owing();
        $days = Visits::trainees(14)->chunk(7);
        $week = (clone $active)->where('seen_at', '>=', now()->subDays(7))->count();
        $count = (clone $active)->count();
        $today = Overview::today();
        $missed = $today->where('state', 'missed')->count();
        $oldest = $owing->max(3);
        $old = $owing->firstWhere(3, $oldest);
        $since = fn (int $n) => trans_choice(':n day|:n days', $n, ['n' => Local::digits($n)]);

        return view('staff.lms.home', [
            'steps' => Learn::state() === 'on' ? null : $this->steps(),
            'days' => $days[1], 'before' => $days[0]->values(), 'count' => $count, 'week' => $week,
            'figures' => [
                [__('Trainees this week'), Local::digits($week), __('of :count', ['count' => Local::digits($count)]), 0, $days[1]->values()->all(), route('staff.lms.students')],
                $this->percent(__('Attendance'), Overview::attendance(), __('No roll call this week'), route('staff.lms.attendance')),
                $this->percent(__('Work handed in'), Overview::handedIn(), __('Nothing was due this week'), route('staff.lms.tasks')),
                [__('Papers to mark'), Local::digits($papers), $oldest ? __('The oldest has waited :days', ['days' => $since($oldest)]) : __('Nothing is waiting'), $oldest > 7 ? -1 : 0, [], route('staff.lms.tasks')],
            ],
            'today' => $today,
            'needs' => array_filter([
                [$missed, 'done', 'r', trans_choice('class without a roll call|classes without a roll call', $missed), null, '#today'],
                [$papers, 'pen', $oldest > 7 ? 'r' : 'y', trans_choice('paper waits for marks|papers wait for marks', $papers), $oldest ? __('The oldest: :days, :name', ['days' => $since($oldest), 'name' => $old[0]->t('name')]) : null, route('staff.lms.tasks')],
                [$open, 'chat', 'b', trans_choice('question without an answer|questions without an answer', $open), null, route('staff.lms.questions', ['open' => 1])],
                [$away->count(), 'people', 'y', trans_choice('trainee worth a call|trainees worth a call', $away->count()), __('Away for long, work not handed in, or often absent'), route('staff.lms.risk')],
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

    /** The teachers with papers or questions waiting, the most first: [teacher, papers, questions, days the oldest paper waits]. */
    private function owing(): Collection
    {
        $papers = Paper::where('state', 'sent')->join('learn_tasks as t', 't.id', '=', 'task_id')->selectRaw('t.subject_id, count(*) as n, min(sent_at) as oldest')->groupBy('t.subject_id')->toBase()->get()->keyBy('subject_id');
        $questions = Question::doesntHave('answers')->selectRaw('subject_id, count(*) as n')->groupBy('subject_id')->pluck('n', 'subject_id');

        return Teacher::where('is_active', true)->with('subjects:id')->get()->map(function ($t) use ($papers, $questions) {
            $ids = $t->subjects->modelKeys();
            $oldest = $papers->only($ids)->min('oldest');

            return [$t, $papers->only($ids)->sum('n'), $questions->only($ids)->sum(), $oldest ? (int) Carbon::parse($oldest)->diffInDays(now()) : 0];
        })->filter(fn ($row) => $row[1] || $row[2])->sortByDesc(fn ($row) => $row[1] + $row[2])->values();
    }

    public function show(): View
    {
        $students = Student::where('is_active', true)->get();

        return view('staff.lms.settings', ['fee' => Learn::fee(), 'caught' => $students->filter(fn ($s) => $s->feeAct() !== 'none')->count(), 'count' => $students->count()]);
    }

    public function save(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'state' => ['required', Rule::in(array_keys(Learn::STATES))],
            'testers' => 'nullable|string|max:2000',
            'act' => ['required', Rule::in(array_keys(Learn::ACTS))],
            'days' => 'required|integer|min:0|max:365',
            'min' => 'required|integer|min:0|max:1000000',
            'late' => ['required', Rule::in(array_keys(Learn::LATE))],
            'cap' => 'required|integer|between:1,'.Learn::MOST,
            'open' => 'array',
            'open.*' => Rule::in(array_keys(Learn::PARTS)),
        ], [], ['days' => __('Number of days'), 'min' => __('Amount'), 'testers' => __('Roll'), 'cap' => __('Most MB')]);
        $split = $request->has('split') ? Gradebook::readSplit($request->input('split')) : Gradebook::split() + array_fill_keys(array_keys(Gradebook::SPLIT), 0);
        if (is_string($split) || Gradebook::tooMuch($split)) {
            throw ValidationException::withMessages(['split' => is_string($split) ? $split : __('A subject already has higher marks than this. Correct those first, or give that subject its own parts.')]);
        }
        $was = Learn::state();
        Learn::save('state', $data['state']);
        Learn::save('testers', $data['testers'] ?? null);
        Learn::save('fee', json_encode(['act' => $data['act'], 'days' => (int) $data['days'], 'min' => (int) $data['min'], 'open' => array_values($data['open'] ?? [])]));
        Learn::save('split', json_encode($split));
        Learn::save('late', $data['late']);
        Learn::save('cap', $data['cap']);
        Learn::save('anonymous', $request->boolean('anonymous') ? '1' : '0');
        Learn::save('teachers_add', $request->boolean('teachers_add') ? '1' : null);
        Activity::log('changed', __('LMS settings:state', ['state' => $was !== $data['state'] ? ': '.__(Learn::STATES[$data['state']]) : '']));

        return back()->with('ok', __('Saved.'));
    }
}
