<?php

namespace App\Http\Middleware;

use App\Models\Learn\Holiday;
use App\Models\Learn\Login;
use App\Models\Learn\Notice;
use App\Models\Learn\Post;
use App\Models\Learn\Student;
use App\Models\Learn\Teacher;
use App\Support\AppApi;
use App\Support\Learn;
use App\Support\LearnSync;
use App\Support\Usage;
use App\Support\Visits;
use Closure;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\View;
use Symfony\Component\HttpFoundation\Response;

/** Signed in to the LMS, still allowed, and with fees that are not old news. "learn:teacher" lets only teachers in. */
class EnsureLearner
{
    public function __construct(private AppApi $api) {}

    public function handle(Request $request, Closure $next, ?string $role = null): Response
    {
        $login = $request->session()->get('learn');
        if (! $login) {
            return $this->out($request);
        }
        $me = $login['role'] === 'teacher' ? self::teacher($login) : $this->student($login);
        if (! $me) {
            return $this->out($request, __('Your sign-in has ended. Please sign in again.'));
        }
        if (! Learn::lets($me)) {
            // The repository is open to teachers when the LMS is not.
            if ($me->isTeacher() && ! $request->expectsJson()) {
                return redirect()->route('teachers.index')->with('notice', __('The LMS is not open to you now.'));
            }

            return $this->out($request, __('The LMS is not open to you now.'));
        }
        if ($role) {
            abort_unless($me->isTeacher() === ($role === 'teacher'), 404);
        }
        if (! $me->seen_at || $me->seen_at->lt(now()->subMinutes(5))) {
            // Two pages at once: only one of them is the first of the day.
            $first = $me->newQuery()->whereKey($me->id)->where(fn ($q) => $q->whereNull('seen_at')->orWhere('seen_at', '<', today()))->update(['seen_at' => now()]);
            if (! $first) {
                $me->newQuery()->whereKey($me->id)->update(['seen_at' => now()]);
            } elseif (! $me->isTeacher()) {
                rescue(fn () => Visits::trainee());
            }
        }
        $request->attributes->set('learner', $me);
        Post::sendDue();
        Holiday::tellDue();
        View::share(['me' => $me, 'unread' => Notice::of($me)->whereNull('read_at')->count()]);

        // Closed altogether until the fee is paid: the first page says so and lets them pay.
        if (! $me->isTeacher() && $me->feeAct() === 'lock' && ! $request->routeIs('*learn.today', '*learn.pay')) {
            abort_unless($request->isMethod('GET') && ! $request->routeIs('*learn.news'), 403);

            return response()->view('learn.closed', ['title' => __('Closed until the fee is paid')]);
        }

        $answer = $next($request);
        if (Learn::inApp()) {
            // The app counts its own use, and tells with this whose it is.
            $answer->headers->set('X-Usage', Usage::pass($me));
        }

        return $answer;
    }

    /** The teacher of a sign-in, while they may come in and what they signed in with is the same. */
    public static function teacher(array $login): ?Teacher
    {
        $me = Teacher::find($login['id']);

        return $me?->is_active && hash_equals((string) $me->stamp($login['by'] ?? 'password'), (string) $login['stamp']) && $login['stamp'] ? $me : null;
    }

    private function student(array $login): ?Student
    {
        $login = Login::find($login['login']);
        $me = $login?->student;
        if (! $me) {
            return null;
        }
        // Someone waiting for a payment to open the LMS is asked about every minute.
        $every = in_array($me->feeAct(), ['limit', 'lock']) ? 1 : 10;
        if ($login->checked_at->gt(now()->subMinutes($every))) {
            return $me->is_active ? $me : null;
        }
        $lock = Cache::lock("learn-login-$login->id", 60);
        if (! $lock->get()) {
            return $me->is_active ? $me : null;
        }
        try {
            $allowed = $this->ask($login->refresh(), $me);
        } catch (ConnectionException $e) {
            report($e);
            $allowed = null;
        } finally {
            $lock->release();
        }
        if ($allowed === false) {
            $login->delete();

            return null;
        }
        // MY ITTC could not say: learning goes on with what was last known, for a day.
        abort_if($allowed === null && $login->checked_at->lt(now()->subDay()), 503);
        $me->refresh();

        return $me->is_active ? $me : null;
    }

    /** Asks MY ITTC about the trainee and their fees: may they stay? Null when it cannot say. */
    private function ask(Login $login, Student $me): ?bool
    {
        if ($login->is_app && $login->expires_at->lt(now()->addMinutes(2))) {
            // Only the app can renew it, and does so when it is opened. A form being filled in is not lost.
            return $login->checked_at->lt(now()->subHours(12)) ? false : null;
        }
        if ($login->expires_at->lt(now()->addMinutes(2))) {
            $answer = $this->api->call('POST', '/auth/refresh', ['refresh_token' => $login->refresh_token]);
            if (! $answer->successful()) {
                return $answer->status() === 401 ? false : null;
            }
            // Kept even if the check below fails: the old refresh token is used up.
            $login->update(Login::tokens($answer->json('session')));
        }
        $answer = $this->api->call('GET', "/home?student=$me->ittc_id", token: $login->access_token);
        if (! $answer->successful()) {
            return in_array($answer->status(), [401, 403]) ? false : null;
        }
        // Another trainee in the answer: this account no longer has this one.
        if ($answer->json('student_id') !== $me->ittc_id) {
            return false;
        }
        LearnSync::fromApp($answer->json());
        $login->update(['checked_at' => now()]);

        return true;
    }

    private function out(Request $request, ?string $why = null): Response
    {
        $request->session()->forget('learn');
        if ($request->expectsJson()) {
            return response()->json(['message' => $why ?? __('Please sign in.')], 401);
        }
        if ($request->isMethod('GET')) {
            $request->session()->put('learn_next', $request->fullUrl());
        }

        return redirect()->route('learn.login')->with('notice', $why);
    }
}
