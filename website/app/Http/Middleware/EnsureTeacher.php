<?php

namespace App\Http\Middleware;

use App\Models\Learn\Notice;
use App\Support\Learn;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\View;
use Symfony\Component\HttpFoundation\Response;

/** The teachers' repository: a teacher signed in here or in the LMS, also while the LMS is closed. */
class EnsureTeacher
{
    public function handle(Request $request, Closure $next): Response
    {
        $login = $request->session()->get('learn');
        $me = ($login['role'] ?? null) === 'teacher' ? EnsureLearner::teacher($login) : null;
        if (! $me) {
            // A trainee stays signed in to the LMS, and sees only the sign-in page here.
            ($login['role'] ?? null) === 'teacher' && $request->session()->forget('learn');
            if ($request->expectsJson()) {
                return response()->json(['message' => __('Your sign-in has ended. Please sign in again.')], 401);
            }
            $request->isMethod('GET') && $request->session()->put('teachers_next', $request->fullUrl());

            return redirect()->route('teachers.login');
        }
        if (! $me->seen_at || $me->seen_at->lt(now()->subMinutes(5))) {
            $me->newQuery()->whereKey($me->id)->update(['seen_at' => now()]);
        }
        $request->attributes->set('learner', $me);
        View::share(['me' => $me, 'lms' => Learn::lets($me), 'unread' => Notice::of($me)->whereNull('read_at')->count()]);

        return $next($request);
    }
}
