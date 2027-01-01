<?php

namespace App\Http\Middleware;

use App\Support\LearnSync;
use App\Support\StaffAuth;
use Closure;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Signed in, and still allowed: MY ITTC is asked again every minute. */
class EnsureStaff
{
    public const REASONS = [
        'locked' => 'You were signed out after a long time without any work. Please sign in again.',
        'ip_blocked' => 'Staff only opens only from the places the super admin has allowed.',
        'not_staff' => 'Your staff account is not active now.',
    ];

    public function __construct(private StaffAuth $auth) {}

    public function handle(Request $request, Closure $next): Response
    {
        $staff = $request->session()->get('staff');
        if (! $staff) {
            return $this->out($request);
        }
        if ($staff['checked_at'] <= time() - 7200) {
            return $this->out($request, 'locked');
        }
        if ($staff['checked_at'] <= time() - 60) {
            try {
                if ($staff['expires_at'] <= time() + 120) {
                    $new = $this->auth->refresh($staff['refresh_token']);
                    if (! $new) {
                        return $this->out($request, 'expired');
                    }
                    $staff = ['access_token' => $new['access_token'], 'refresh_token' => $new['refresh_token'], 'expires_at' => time() + $new['expires_in']] + $staff;
                    // Kept even if the check below fails: the old refresh token is used up.
                    $request->session()->put('staff', $staff);
                }
                $state = $this->auth->check($staff['access_token'], $request->ip(), $request->userAgent());
                if ($state !== 'ok') {
                    return $this->out($request, $state);
                }
                $request->session()->put('staff', ['checked_at' => time()] + $staff);
            } catch (ConnectionException|RequestException $e) {
                // MY ITTC cannot be reached: carry on for a few minutes only.
                if ($staff['checked_at'] <= time() - 300) {
                    report($e);
                    abort(503);
                }
            }
        }

        $request->isMethod('GET') && LearnSync::now($this->auth, $staff['access_token']);

        return $next($request);
    }

    private function out(Request $request, ?string $state = null): Response
    {
        // Without a login there is nothing to end, and a login waiting for its code goes on.
        if ($state) {
            // Their part as a teacher has a login of its own.
            $learn = $request->session()->get('learn');
            $request->session()->invalidate();
            $request->session()->regenerateToken();
            $learn && $request->session()->put('learn', $learn);
        }
        if ($request->expectsJson()) {
            return response()->json(['message' => __('Please sign in again.')], 401);
        }
        if ($request->isMethod('GET')) {
            $request->session()->put('url.intended', $request->fullUrl());
        }

        return redirect()->route('staff.login')
            ->with('notice', $state ? __(self::REASONS[$state] ?? 'Your sign-in has ended. Please sign in again.') : null);
    }
}
