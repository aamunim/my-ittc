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

            return back()->with('notice', 'MY ITTC থেকে আনা যায়নি। একটু পরে আবার চেষ্টা করুন।');
        }
        Learn::save('fetched_at', now()->toDateTimeString());

        return back()->with($count ? 'ok' : 'notice', $count ? Local::digits($count).' জন প্রশিক্ষণার্থীর নাম, ব্যাচ আর ফি-র অবস্থা এসেছে।' : 'MY ITTC-তে কোনো চালু প্রশিক্ষণার্থী পাওয়া যায়নি। আপনার অ্যাকাউন্টে ছাত্রদের তালিকা দেখার অনুমতি আছে কি না দেখুন।');
    }

    public function exempt(Request $request, Student $student): RedirectResponse
    {
        $on = $request->boolean('exempt');
        $student->update(['is_exempt' => $on]);
        Activity::log($on ? 'ছাড় দিয়েছেন' : 'ছাড় তুলে নিয়েছেন', "LMS, ফি-র নিয়ম: রোল $student->code");

        return back()->with('ok', "$student->name: ".($on ? 'ফি-র নিয়ম থেকে ছাড় দেওয়া হয়েছে।' : 'ছাড় তুলে নেওয়া হয়েছে।'));
    }

    public function teachers(): View
    {
        return view('staff.lms.teachers', ['teachers' => Teacher::orderByDesc('is_active')->orderBy('name')->get()]);
    }

    public function addTeacher(Request $request): RedirectResponse
    {
        $data = $this->teacher($request);
        $teacher = Teacher::create($data + ['password' => $password = self::password()]);
        Activity::log('যোগ করেছেন', "LMS শিক্ষক: $teacher->name");

        return back()->with('login', [$teacher->name, $teacher->phone, $password]);
    }

    public function saveTeacher(Request $request, Teacher $teacher): RedirectResponse
    {
        $teacher->update($this->teacher($request, $teacher) + ['is_active' => $request->boolean('is_active')]);
        Activity::log('বদলেছেন', "LMS শিক্ষক: $teacher->name");

        return back()->with('ok', "$teacher->name: সেভ হয়েছে।");
    }

    /** A first password again, for one who forgot theirs. Ends their logins. */
    public function newPassword(Teacher $teacher): RedirectResponse
    {
        $teacher->update(['password' => $password = self::password(), 'must_change' => true]);
        Activity::log('নতুন পাসওয়ার্ড দিয়েছেন', "LMS শিক্ষক: $teacher->name");

        return back()->with('login', [$teacher->name, $teacher->phone, $password]);
    }

    private function teacher(Request $request, ?Teacher $teacher = null): array
    {
        $request->merge(['phone' => LoginController::phone((string) $request->input('phone'))]);
        $data = $request->validate([
            'name' => 'required|string|max:200', 'name_en' => 'nullable|string|max:200',
            'phone' => ['required', Rule::unique('learn_teachers')->ignore($teacher?->id)],
        ], ['phone.required' => 'মোবাইল নম্বরটা ঠিক নেই। যেমন 01XXXXXXXXX।', 'phone.unique' => 'এই নম্বরে একজন শিক্ষক আগে থেকেই আছেন।'], ['name' => 'নাম', 'name_en' => 'নাম (ইংরেজি)', 'phone' => 'মোবাইল নম্বর']);

        return $data;
    }

    /** Easy to read out on the phone: no 0, O, 1, l or I. */
    private static function password(): string
    {
        $letters = 'abcdefghjkmnpqrstuvwxyz23456789';

        return implode('', array_map(fn () => $letters[random_int(0, strlen($letters) - 1)], range(1, 9)));
    }
}
