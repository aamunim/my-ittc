<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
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
    private const DOWN = 'এখন MY ITTC সার্ভারে পৌঁছানো যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।';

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
            $this->fail(self::DOWN);
        }
        if ($answer->status() === 429 || $answer->serverError()) {
            $this->fail(self::DOWN);
        }
        if (! $answer->successful()) {
            foreach ($keys as $key => $max) {
                RateLimiter::hit($key, 900);
            }
            $this->fail('ইমেইল বা পাসওয়ার্ড ভুল।');
        }
        RateLimiter::clear(array_key_first($keys));

        $user = $answer->json('user');
        if ($user['app_metadata']['must_change_password'] ?? false) {
            $this->auth->signOut($answer->json('access_token'));
            $this->fail('আগে MY ITTC অ্যাডমিন প্যানেলে ঢুকে নিজের পাসওয়ার্ড বসান।');
        }
        $factor = collect($user['factors'] ?? [])->first(fn ($f) => $f['factor_type'] === 'totp' && $f['status'] === 'verified');
        if (! $factor) {
            $this->auth->signOut($answer->json('access_token'));
            $this->fail('আগে MY ITTC অ্যাডমিন প্যানেলে ঢুকে 2FA চালু করুন।');
        }

        $request->session()->regenerate();
        $request->session()->put('login', [
            'token' => $answer->json('access_token'),
            'factor' => $factor['id'],
            'id' => $user['id'],
            'email' => $user['email'],
            'until' => time() + 600,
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
            return redirect()->route('staff.login')->with('notice', 'সময় শেষ। আবার শুরু করুন।');
        }
        $code = strtr((string) $request->input('code'), array_combine(['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'], range(0, 9)));
        $code = preg_replace('/\s/', '', $code);
        if (! preg_match('/^\d{6}$/', $code)) {
            $this->fail('৬ সংখ্যার কোড দিন।', 'code');
        }
        $key = 'code:'.$login['id'];
        $this->limit($key, 5, 'code');
        RateLimiter::hit($key, 900);

        try {
            $new = $this->auth->verify($login['token'], $login['factor'], $code);
            if (! $new) {
                $this->fail('কোড মেলেনি। অ্যাপে এখন যে কোড দেখাচ্ছে সেটা দিন।', 'code');
            }
            $state = $this->auth->check($new['access_token'], $request->ip(), $request->userAgent());
            if ($state !== 'ok') {
                $this->auth->signOut($new['access_token']);
                $request->session()->forget('login');

                return redirect()->route('staff.login')->with('notice', 'এই অ্যাকাউন্টটা চালু স্টাফ অ্যাকাউন্ট নয়।');
            }
            $name = $this->auth->name($new['access_token'], $login['id']);
        } catch (ConnectionException|RequestException) {
            $this->fail(self::DOWN, 'code');
        }
        RateLimiter::clear($key);

        $request->session()->forget('login');
        $request->session()->regenerate();
        $request->session()->put('staff', [
            'id' => $login['id'],
            'name' => $name ?: $login['email'],
            'access_token' => $new['access_token'],
            'refresh_token' => $new['refresh_token'],
            'expires_at' => time() + $new['expires_in'],
            'checked_at' => time(),
        ]);
        Activity::log('ঢুকেছেন', 'Staff only');

        return redirect()->intended(route('staff.dashboard'));
    }

    public function logout(Request $request): RedirectResponse
    {
        if ($staff = $request->session()->get('staff')) {
            $this->auth->signOut($staff['access_token']);
        }
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('staff.login')->with('notice', 'বের হয়েছেন।');
    }

    private function pending(Request $request): ?array
    {
        $login = $request->session()->get('login');

        return $login && $login['until'] > time() ? $login : null;
    }

    private function limit(string $key, int $max, string $field = 'email'): void
    {
        if (RateLimiter::tooManyAttempts($key, $max)) {
            $this->fail('অনেকবার ভুল হয়েছে। '.Local::digits((int) ceil(RateLimiter::availableIn($key) / 60)).' মিনিট পরে আবার চেষ্টা করুন।', $field);
        }
    }

    private function fail(string $text, string $field = 'email'): never
    {
        throw ValidationException::withMessages([$field => $text]);
    }
}
