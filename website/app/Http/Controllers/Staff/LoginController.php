<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Http\Middleware\EnsureStaff;
use App\Http\Middleware\PageLanguage;
use App\Models\Activity;
use App\Models\Learn\Teacher;
use App\Support\Learn;
use App\Support\Local;
use App\Support\StaffAuth;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

class LoginController extends Controller
{
    private const DOWN = 'The MY ITTC server cannot be reached now. Try again in a little while.';

    public function __construct(private StaffAuth $auth) {}

    public function show(Request $request): View|RedirectResponse
    {
        if ($request->session()->has('staff')) {
            return redirect()->route('staff.dashboard');
        }

        return view('staff.login', ['ready' => StaffAuth::ready()]);
    }

    public function password(Request $request): RedirectResponse
    {
        $data = $request->validate(['email' => 'required|email|max:200', 'password' => 'required|string|max:200']);
        abort_unless(StaffAuth::ready(), 503);
        $keys = ['login:'.sha1(mb_strtolower($data['email'])) => 5, 'login:'.$request->ip() => 20];
        foreach ($keys as $key => $max) {
            $this->limit($key, $max);
        }

        try {
            $answer = $this->auth->password($data['email'], $data['password']);
        } catch (ConnectionException) {
            $this->fail(__(self::DOWN));
        }
        if ($answer->status() === 429 || $answer->serverError()) {
            $this->fail(__(self::DOWN));
        }
        if (! $answer->successful()) {
            foreach ($keys as $key => $max) {
                RateLimiter::hit($key, 900);
            }
            $this->fail(__('Wrong email or password.'));
        }
        RateLimiter::clear(array_key_first($keys));

        $user = $answer->json('user');
        if ($user['app_metadata']['must_change_password'] ?? false) {
            $this->auth->signOut($answer->json('access_token'));
            $this->fail(__('First sign in to the MY ITTC admin panel and set your own password.'));
        }
        $factor = collect($user['factors'] ?? [])->first(fn ($f) => $f['factor_type'] === 'totp' && $f['status'] === 'verified');
        if (! $factor) {
            $this->auth->signOut($answer->json('access_token'));
            $this->fail(__('First sign in to the MY ITTC admin panel and turn on 2FA.'));
        }

        $request->session()->regenerate();
        $request->session()->put('login', [
            'token' => $answer->json('access_token'),
            'factor' => $factor['id'],
            'id' => $user['id'],
            'email' => $user['email'],
            'refresh_token' => $answer->json('refresh_token'),
            'expires_at' => time() + ($answer->json('expires_in') ?? 3600),
            // In the app somebody may go to their other parts first, and give the code when they come here.
            'until' => time() + (Learn::inApp() ? 8 * 3600 : 600),
        ]);

        return redirect()->route('staff.code');
    }

    public function showCode(Request $request): View|RedirectResponse
    {
        return $this->pending($request) ? view('staff.code') : redirect()->route('staff.login');
    }

    public function code(Request $request): RedirectResponse
    {
        $login = $this->pending($request);
        if (! $login) {
            return redirect()->route('staff.login')->with('notice', __('Time is up. Please start again.'));
        }
        $code = strtr((string) $request->input('code'), array_combine(['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'], range(0, 9)));
        $code = preg_replace('/\s/', '', $code);
        if (! preg_match('/^\d{6}$/', $code)) {
            $this->fail(__('Enter the 6-digit code.'), 'code');
        }
        $key = 'code:'.$login['id'];
        $this->limit($key, 5, 'code');
        RateLimiter::hit($key, 900);

        try {
            if (($login['expires_at'] ?? PHP_INT_MAX) <= time() + 60) {
                $fresh = $login['refresh_token'] ? $this->auth->refresh($login['refresh_token']) : null;
                if (! $fresh) {
                    $request->session()->forget('login');

                    return redirect()->route('staff.login')->with('notice', __('Time is up. Please start again.'));
                }
                $login = ['token' => $fresh['access_token'], 'refresh_token' => $fresh['refresh_token'], 'expires_at' => time() + $fresh['expires_in']] + $login;
                // Kept even if the code is wrong: the old refresh token is used up.
                $request->session()->put('login', $login);
            }
            $new = $this->auth->verify($login['token'], $login['factor'], $code);
            if (! $new) {
                $this->fail(__('The code did not match. Enter the one the app shows now.'), 'code');
            }
            $state = $this->auth->check($new['access_token'], $request->ip(), $request->userAgent());
            if ($state !== 'ok') {
                $this->auth->signOut($new['access_token']);
                $request->session()->forget('login');

                return redirect()->route('staff.login')->with('notice', __(match ($state) {
                    'ip_blocked' => EnsureStaff::REASONS[$state],
                    'expired' => 'Time is up. Please start again.',
                    default => 'This account is not an active staff account.',
                }));
            }
            $name = $this->auth->name($new['access_token'], $login['id']);
        } catch (ConnectionException|RequestException) {
            $this->fail(__(self::DOWN), 'code');
        }
        RateLimiter::clear($key);

        $request->session()->forget('login');
        $request->session()->regenerate();
        $request->session()->put('staff', [
            'id' => $login['id'],
            'name' => $name ?: $login['email'],
            'email' => $login['email'],
            'access_token' => $new['access_token'],
            'refresh_token' => $new['refresh_token'],
            'expires_at' => time() + $new['expires_in'],
            'checked_at' => time(),
        ]);
        Activity::log('signed in', 'Staff only');

        return redirect()->intended(route('staff.dashboard'));
    }

    /** To their own part as a teacher, when the office joined the two. */
    public function teacher(Request $request): RedirectResponse
    {
        $teacher = Teacher::ofStaff($request->session()->get('staff.email'));
        abort_unless($teacher, 404);
        $request->session()->put('learn', $teacher->login('staff'));

        return redirect()->route(Learn::state() === 'off' ? 'teachers.index' : 'learn.today');
    }

    public function logout(Request $request): RedirectResponse
    {
        if ($staff = $request->session()->get('staff')) {
            $this->auth->signOut($staff['access_token']);
        }
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('staff.login')->with('notice', __('You are signed out.'));
    }

    private function pending(Request $request): ?array
    {
        $login = $request->session()->get('login');

        return $login && $login['until'] > time() ? $login : null;
    }

    private function limit(string $key, int $max, string $field = 'email'): void
    {
        if (RateLimiter::tooManyAttempts($key, $max)) {
            $this->fail(trans_choice('Too many wrong tries. Try again in :key minute.|Too many wrong tries. Try again in :key minutes.', (int) ceil(RateLimiter::availableIn($key) / 60), ['key' => Local::digits((int) ceil(RateLimiter::availableIn($key) / 60))]), $field);
        }
    }

    /** Staff only in the other language, on this device from now on. */
    public function language(Request $request): RedirectResponse
    {
        return back()->withCookie(cookie()->forever(PageLanguage::STAFF, $request->input('to') === 'bn' ? 'bn' : 'en'));
    }

    private function fail(string $text, string $field = 'email'): never
    {
        throw ValidationException::withMessages([$field => $text]);
    }
}
