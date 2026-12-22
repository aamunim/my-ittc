<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\Paper;
use App\Models\Learn\Question;
use App\Models\Learn\Student;
use App\Models\Learn\Teacher;
use App\Support\Gradebook;
use App\Support\Learn;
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
    // After so many days without a visit someone is worth a call.
    private const AWAY = 14;

    public function home(): View
    {
        $active = Student::where('is_active', true);

        return view('staff.lms.home', [
            'figures' => [
                ['প্রশিক্ষণার্থী', (clone $active)->count(), route('staff.lms.students')],
                ['শিক্ষক', Teacher::where('is_active', true)->count(), route('staff.lms.teachers')],
                ['খাতা দেখা বাকি', Paper::where('state', 'sent')->count(), route('staff.lms.tasks')],
                ['উত্তর বাকি প্রশ্ন', Question::doesntHave('answers')->count(), route('staff.lms.questions', ['open' => 1])],
                ['এই সপ্তাহে ঢুকেছেন', (clone $active)->where('seen_at', '>=', now()->subDays(7))->count(), route('staff.lms.students')],
            ],
            'owing' => $this->owing(),
            'away' => (clone $active)->whereNotNull('seen_at')->where('seen_at', '<', now()->subDays(self::AWAY))->orderBy('seen_at')->limit(8)->get(),
            'days' => self::AWAY,
        ]);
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
        ], [], ['days' => 'কত দিন', 'min' => 'কত টাকা', 'testers' => 'রোল', 'cap' => 'সর্বোচ্চ MB']);
        $split = $request->has('split') ? Gradebook::readSplit($request->input('split')) : Gradebook::split() + array_fill_keys(array_keys(Gradebook::SPLIT), 0);
        if (is_string($split) || Gradebook::tooMuch($split)) {
            throw ValidationException::withMessages(['split' => is_string($split) ? $split : 'কোনো বিষয়ে এর চেয়ে বেশি নম্বর আগেই লেখা আছে। আগে সেগুলো ঠিক করুন, বা সেই বিষয়ের আলাদা ভাগ দিন।']);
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
        Activity::log('বদলেছেন', 'LMS সেটিং'.($was !== $data['state'] ? ': '.Learn::STATES[$data['state']] : ''));

        return back()->with('ok', 'সেভ হয়েছে।');
    }
}
