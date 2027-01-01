<?php

namespace App\Http\Controllers\Learn;

use App\Http\Controllers\Controller;
use App\Models\Learn\Login;
use App\Models\Learn\Teacher;
use App\Support\AppApi;
use App\Support\Learn;
use App\Support\LearnSync;
use App\Support\Local;
use App\Support\StaffAuth;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

/**
 * One page for both: a trainee's roll number and password (or a code by SMS), as in the app, or a
 * teacher's mobile number and password, which are kept here.
 */
class LoginController extends Controller
{
    // The part of the site it signs in to: its routes' names begin with this.
    protected const AREA = 'learn';

    protected const HOME = 'learn.today';

    public function __construct(private AppApi $api) {}

    public function show(Request $request): View|RedirectResponse
    {
        if ($request->session()->has('learn')) {
            return redirect()->route('learn.today');
        }

        return view('learn.login', ['open' => Learn::state() !== 'off' && StaffAuth::ready(), 'codes' => Learn::state() !== 'off' && StaffAuth::ready() && $this->api->sendsCodes()]);
    }

    public function password(Request $request): RedirectResponse
    {
        $this->open();
        $data = $request->validate(['who' => 'required|string|max:200', 'password' => 'required|string|max:200'], [], ['who' => __('Roll or mobile number'), 'password' => __('Password')]);
        if (str_contains($data['who'], '@')) {
            return $this->staff($request, mb_strtolower(trim($data['who'])), $data['password']);
        }
        $who = mb_strtoupper(preg_replace('/\s/u', '', Local::latin($data['who'])));
        // Wrong tries of one name, and of one address: a classroom behind one address may sign in together.
        $keys = ['learn:'.sha1($who) => 5, 'learn-ip:'.$request->ip() => 25];
        $this->limit($keys);
        $phone = self::phone($who);
        $done = $phone ? $this->teacher($request, $phone, $data['password']) : null;
        // In the app only teachers sign in here: trainees do it on the app's first page.
        if (! $done && static::AREA === 'learn' && ! $request->expectsJson() && ! ($phone && Teacher::where('phone', $phone)->exists())) {
            $done = $this->student($request, $who, $data['password']);
        }
        if (! $done) {
            foreach ($keys as $key => $_) {
                RateLimiter::hit($key, 900);
            }
            $this->fail(__('The number or the password is wrong.'));
        }
        RateLimiter::clear(array_key_first($keys));

        return $done;
    }

    private function teacher(Request $request, string $phone, string $password): ?RedirectResponse
    {
        $teacher = Teacher::where('phone', $phone)->first();
        if (! $teacher?->is_active || ! Hash::check($password, $teacher->password)) {
            return null;
        }
        if ($teacher->must_change) {
            return $this->choose($request, ['role' => 'teacher', 'id' => $teacher->id]);
        }

        return $this->enter($request, $teacher->login());
    }

    /**
     * A teacher who is staff too, with the email and password of their staff sign-in. It opens the teacher's part
     * only, so the code of the 2FA app is not asked for: Staff only asks for it.
     */
    private function staff(Request $request, string $email, string $password): RedirectResponse
    {
        // Counted together with the tries at Staff only.
        $keys = ['login:'.sha1($email) => 5, 'login:'.$request->ip() => 20];
        $this->limit($keys);
        try {
            $answer = app(StaffAuth::class)->password($email, $password);
        } catch (ConnectionException $e) {
            report($e);
            $this->fail(__('MY ITTC cannot be reached now. Please try again in a while.'));
        }
        if ($answer->status() === 429 || $answer->serverError()) {
            $this->fail(__('MY ITTC cannot be reached now. Please try again in a while.'));
        }
        if (! $answer->successful()) {
            foreach ($keys as $key => $_) {
                RateLimiter::hit($key, 900);
            }
            $this->fail(__('Wrong email or password.'));
        }
        RateLimiter::clear(array_key_first($keys));
        // It was only to see whether the password is right.
        app(StaffAuth::class)->signOut($answer->json('access_token'));
        $teacher = ($answer->json('user.app_metadata.must_change_password') ?? false) ? null : Teacher::ofStaff($answer->json('user.email'));
        if (! $teacher) {
            $this->fail(__('No teacher is joined to this email. Sign in with your mobile number, or ask the office to join them.'));
        }

        return $this->enter($request, $teacher->login('staff'));
    }

    private function student(Request $request, string $roll, string $password): ?RedirectResponse
    {
        $answer = $this->ask('/auth/password/login', ['roll' => $roll, 'password' => $password]);
        if ($answer->json('error.code') === 'invalid_login') {
            return null;
        }
        $this->accept($answer);
        if ($answer->json('must_change_password')) {
            return $this->choose($request, ['role' => 'student', 'token' => $answer->json('session.access_token')]);
        }

        return $this->admit($request, $answer, $roll);
    }

    /** Signed in with MY ITTC: reads the trainee and their fees, and lets them in. */
    private function admit(Request $request, Response $answer, ?string $roll = null): RedirectResponse
    {
        $students = collect($answer->json('students'));
        $one = $students->first(fn ($s) => mb_strtoupper($s['student_code']) === $roll) ?? $students->first();
        $token = $answer->json('session.access_token');
        $home = $this->ask("/home?student={$one['id']}", method: 'GET', token: $token);
        $this->accept($home);
        $student = LearnSync::fromApp($home->json());
        if (! $student?->is_active || ! Learn::lets($student)) {
            rescue(fn () => $this->api->call('POST', '/auth/logout', token: $token), report: false);
            $this->fail($student?->is_active ? __('The LMS is not open to you now.') : ($student ? __('You are no longer a trainee here, so the LMS is closed to you.') : __('No trainee was found with this number.')));
        }
        // Old sign-ins that nobody uses any more.
        Login::where('checked_at', '<', now()->subDays(60))->delete();
        $login = Login::create(['student_id' => $student->id, 'checked_at' => now()] + Login::tokens($answer->json('session')));

        return $this->enter($request, ['role' => 'student', 'id' => $student->id, 'login' => $login->id]);
    }

    private function enter(Request $request, array $login): RedirectResponse
    {
        $request->session()->regenerate();
        $request->session()->put('learn', $login);

        return redirect()->to($request->session()->pull(static::AREA.'_next', route(static::HOME)));
    }

    // ---- a code by SMS

    public function sendCode(Request $request): RedirectResponse
    {
        $this->open();
        $data = $request->validate(['phone' => 'required|string|max:20'], [], ['phone' => __('Mobile number')]);
        $phone = self::phone($data['phone']) ?? $this->fail(__('Please write a Bangladeshi mobile number, such as 01XXXXXXXXX.'), 'phone');
        $this->limit(['learn-code-ip:'.$request->ip() => 20], 'phone');
        RateLimiter::hit('learn-code-ip:'.$request->ip(), 3600);
        $this->accept($this->ask('/auth/otp/request', ['phone' => $phone], 'phone'), 'phone');
        $request->session()->put('learn_code', ['phone' => $phone, 'until' => time() + 600]);

        return redirect()->route('learn.code');
    }

    public function showCode(Request $request): View|RedirectResponse
    {
        $sent = $request->session()->get('learn_code');

        return $sent && $sent['until'] > time() ? view('learn.code', ['phone' => $sent['phone']]) : redirect()->route(static::AREA.'.login');
    }

    public function code(Request $request): RedirectResponse
    {
        $this->open();
        $sent = $request->session()->get('learn_code');
        if (! $sent || $sent['until'] <= time()) {
            return redirect()->route(static::AREA.'.login')->with('notice', __('Time is up. Please ask for a new code.'));
        }
        $code = preg_replace('/\s/u', '', Local::latin($request->input('code')));
        if (! preg_match('/^\d{4,10}$/', $code)) {
            $this->fail(__('Please write the code from the SMS.'), 'code');
        }
        $answer = $this->ask('/auth/otp/verify', ['phone' => $sent['phone'], 'code' => $code], 'code');
        $this->accept($answer, 'code');
        $done = $this->admit($request, $answer);
        $request->session()->forget('learn_code');

        return $done;
    }

    // ---- one's own password in place of the office's

    private function choose(Request $request, array $of): RedirectResponse
    {
        $request->session()->regenerate();
        $request->session()->put('learn_new', $of + ['until' => time() + 900]);

        return redirect()->route(static::AREA.'.password');
    }

    public function showPassword(Request $request): View|RedirectResponse
    {
        return $this->choosing($request) ? view('learn.password', ['area' => static::AREA]) : redirect()->route(static::AREA.'.login');
    }

    public function savePassword(Request $request): RedirectResponse
    {
        $this->open();
        $of = $this->choosing($request);
        if (! $of) {
            return redirect()->route(static::AREA.'.login')->with('notice', __('Time is up. Please sign in again.'));
        }
        $data = $request->validate(['current' => 'required|string|max:200', 'new' => 'required|string|min:8|max:72|confirmed|different:current'],
            ['new.different' => __('The new password must be different from the old one.'), 'new.confirmed' => __('The two new passwords are not the same.')],
            ['current' => __('The password from the office'), 'new' => __('New password')]);

        if ($of['role'] === 'teacher') {
            $teacher = Teacher::findOrFail($of['id']);
            $this->limit(["learn-new:$teacher->id" => 5], 'current');
            if (! $teacher->is_active || ! Hash::check($data['current'], $teacher->password)) {
                RateLimiter::hit("learn-new:$teacher->id", 900);
                $this->fail(__('The password from the office is wrong.'), 'current');
            }
            if (Local::latin($data['new']) === $teacher->phone) {
                $this->fail(__('Your mobile number cannot be the password.'), 'new');
            }
            $teacher->update(['password' => $data['new'], 'must_change' => false]);
            $request->session()->forget('learn_new');

            return $this->enter($request, $teacher->login());
        }

        $answer = $this->ask('/auth/password/change', ['current_password' => $data['current'], 'new_password' => $data['new']], 'new', token: $of['token']);
        $this->accept($answer, $answer->json('error.code') === 'wrong_password' ? 'current' : 'new');
        $done = $this->admit($request, $answer);
        $request->session()->forget('learn_new');

        return $done;
    }

    private function choosing(Request $request): ?array
    {
        $of = $request->session()->get('learn_new');

        return $of && $of['until'] > time() && (static::AREA === 'learn' || $of['role'] === 'teacher') ? $of : null;
    }

    public function logout(Request $request): RedirectResponse
    {
        $of = $request->session()->pull('learn');
        $login = Login::find($of['login'] ?? null);
        if ($login) {
            rescue(fn () => $this->api->call('POST', '/auth/logout', token: $login->access_token), report: false);
            $login->delete();
        }
        // Who is in Staff only too signs out of both. Somebody else's sign-in there, in the same browser, goes on.
        $staff = $request->session()->get('staff');
        if ($staff && ($of['role'] ?? null) === 'teacher' && Teacher::ofStaff($staff['email'] ?? null)?->id === $of['id']) {
            $request->session()->forget('staff');
            app(StaffAuth::class)->signOut($staff['access_token']);
        }
        $request->session()->regenerate();

        return redirect()->route(static::AREA.'.login')->with('notice', __('You have signed out.'));
    }

    // ---- helpers

    /** 01XXXXXXXXX, when it is a Bangladeshi mobile number. */
    public static function phone(string $text): ?string
    {
        return preg_match('/^(?:\+?88)?(01[3-9]\d{8})$/', preg_replace('/[\s()-]/u', '', Local::latin($text)), $m) ? $m[1] : null;
    }

    protected function open(): void
    {
        abort_unless(Learn::state() !== 'off' && StaffAuth::ready(), 404);
    }

    private function ask(string $path, array $body = [], string $field = 'who', string $method = 'POST', ?string $token = null): Response
    {
        try {
            return $this->api->call($method, $path, $body, $token);
        } catch (ConnectionException $e) {
            report($e);
            $this->fail(__('MY ITTC cannot be reached now. Please try again in a while.'), $field);
        }
    }

    /** Goes back to the form with the reason, unless the answer is a good one. */
    private function accept(Response $answer, string $field = 'who'): void
    {
        if ($answer->successful()) {
            return;
        }
        $minutes = Local::digits((int) ceil(max(60, (int) $answer->json('error.retry_after', 60)) / 60));
        $this->fail(match ($answer->json('error.code')) {
            'too_many_requests' => __('Too many tries. Please wait :n min and try again.', ['n' => $minutes]),
            'account_locked' => __('Too many wrong passwords. Please try again in :n min.', ['n' => $minutes]),
            'password_login_off' => __('Signing in with a password is off now. Use the code by SMS.'),
            'otp_login_off' => __('Signing in by SMS is off now. Use your roll number and password.'),
            'not_registered' => __('No trainee was found with this number.'),
            'invalid_code' => __('The code is wrong or too old. Please ask for a new one.'),
            'invalid_phone' => __('Please write a Bangladeshi mobile number, such as 01XXXXXXXXX.'),
            'wrong_password' => __('The password from the office is wrong.'),
            'weak_password' => __('The password needs at least 8 characters, and cannot be the roll number.'),
            'same_password' => __('The new password must be different from the old one.'),
            'unauthorized' => __('Your sign-in has ended. Please sign in again.'),
            default => __('MY ITTC cannot be reached now. Please try again in a while.'),
        }, $field);
    }

    /** @param array<string, int> $keys */
    private function limit(array $keys, string $field = 'who'): void
    {
        foreach ($keys as $key => $max) {
            if (RateLimiter::tooManyAttempts($key, $max)) {
                $this->fail(__('Too many tries. Please wait :n min and try again.', ['n' => Local::digits((int) ceil(RateLimiter::availableIn($key) / 60))]), $field);
            }
        }
    }

    private function fail(string $text, string $field = 'who'): never
    {
        throw ValidationException::withMessages([$field => $text]);
    }
}
