<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\LoginController;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\Student;
use App\Models\Learn\Teacher;
use App\Support\Learn;
use App\Support\LearnSync;
use App\Support\Local;
use App\Support\Panel;
use App\Support\StaffAuth;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

/** Who may use the LMS: trainees, who come from MY ITTC, and teachers, whom staff add here. */
class PeopleController extends Controller
{
    public function students(Request $request): View
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $batch = $request->integer('batch') ?: null;
        $students = Student::with('batch')->where('is_active', true)
            ->when($batch, fn ($q) => $q->where('batch_id', $batch))
            ->when($words !== '', fn ($q) => Panel::like($q, ['name', 'code'], Local::latin($words)))
            ->orderBy('code')->paginate(50)->withQueryString();

        return view('staff.lms.students', [
            'students' => $students, 'words' => $words, 'batch' => $batch, 'batches' => Batch::whereHas('students', fn ($q) => $q->where('is_active', true))->orderBy('course')->orderByDesc('name')->get(),
            'fetched' => Learn::raw('fetched_at'), 'count' => Student::where('is_active', true)->count(),
        ]);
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
        Learn::save('fetched_at', now()->toDateTimeString());

        return back()->with($count ? 'ok' : 'notice', $count ? trans_choice(':count trainee came with the name, batch and fees.|:count trainees came with their names, batches and fees.', $count, ['count' => Local::digits($count)]) : __('No active trainees were found in MY ITTC. See whether your account may see the list of students.'));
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
        return view('staff.lms.teachers', ['teachers' => Teacher::orderByDesc('is_active')->orderBy('name')->get()]);
    }

    public function addTeacher(Request $request): RedirectResponse
    {
        $data = $this->teacher($request);
        $teacher = Teacher::create($data + ['password' => $password = self::password()]);
        Activity::log('added', __('LMS teacher: :name', ['name' => $teacher->name]));

        return back()->with('login', [$teacher->name, $teacher->phone, $password]);
    }

    public function saveTeacher(Request $request, Teacher $teacher): RedirectResponse
    {
        $teacher->update($this->teacher($request, $teacher) + ['is_active' => $request->boolean('is_active')]);
        Activity::log('changed', __('LMS teacher: :name', ['name' => $teacher->name]));

        return back()->with('ok', __(':name: saved.', ['name' => $teacher->name]));
    }

    /** A first password again, for one who forgot theirs. Ends their logins. */
    public function newPassword(Teacher $teacher): RedirectResponse
    {
        $teacher->update(['password' => $password = self::password(), 'must_change' => true]);
        Activity::log('gave a new password', __('LMS teacher: :name', ['name' => $teacher->name]));

        return back()->with('login', [$teacher->name, $teacher->phone, $password]);
    }

    private function teacher(Request $request, ?Teacher $teacher = null): array
    {
        $request->merge(['phone' => LoginController::phone((string) $request->input('phone'))]);
        $data = $request->validate([
            'name' => 'required|string|max:200', 'name_en' => 'nullable|string|max:200',
            'phone' => ['required', Rule::unique('learn_teachers')->ignore($teacher?->id)],
        ], ['phone.required' => __('The mobile number is not right. For example 01XXXXXXXXX.'), 'phone.unique' => __('There is already a teacher with this number.')], ['name' => __('Name'), 'name_en' => __('Name (English)'), 'phone' => __('Mobile number')]);

        return $data;
    }

    /** Easy to read out on the phone: no 0, O, 1, l or I. */
    private static function password(): string
    {
        $letters = 'abcdefghjkmnpqrstuvwxyz23456789';

        return implode('', array_map(fn () => $letters[random_int(0, strlen($letters) - 1)], range(1, 9)));
    }
}
