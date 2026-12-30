<?php

namespace App\Support;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * Staff sign in with their MY ITTC account, against the same Supabase project, always with the
 * code of their 2FA app. The tokens stay on this server, in the encrypted session.
 */
class StaffAuth
{
    public static function ready(): bool
    {
        return filled(config('site.supabase_url')) && filled(config('site.supabase_key'));
    }

    public function password(string $email, string $password): Response
    {
        return $this->http()->post('/auth/v1/token?grant_type=password', compact('email', 'password'));
    }

    /** The code of the 2FA app: a new session, or null when the code is wrong. */
    public function verify(string $token, string $factor, string $code): ?array
    {
        $challenge = $this->http($token)->post("/auth/v1/factors/$factor/challenge")->throw()->json('id');
        $answer = $this->http($token)->post("/auth/v1/factors/$factor/verify", ['challenge_id' => $challenge, 'code' => $code]);
        if ($answer->clientError()) {
            return null;
        }

        return $answer->throw()->json();
    }

    /** A new session when this one is about to end; null when it is over. */
    public function refresh(string $refreshToken): ?array
    {
        $answer = $this->http()->post('/auth/v1/token?grant_type=refresh_token', ['refresh_token' => $refreshToken]);
        if ($answer->clientError() && $answer->status() !== 429) {
            return null;
        }

        return $answer->throw()->json();
    }

    /** The database's own check: active staff, 2FA done, not idle, not signed out elsewhere. */
    public function check(string $token, ?string $ip, ?string $agent): string
    {
        $answer = $this->http($token)->post('/rest/v1/rpc/staff_session_check', ['p_ip' => $ip, 'p_user_agent' => mb_substr($agent.' (website)', 0, 300)]);

        return $answer->status() === 401 ? 'expired' : (string) $answer->throw()->json('state');
    }

    /** Is this the token of someone working on the panel now? The database looks at the role, the 2FA and the session. */
    public function isStaff(string $token): bool
    {
        $answer = $this->http($token)->post('/rest/v1/rpc/is_staff', (object) []);

        return ! in_array($answer->status(), [401, 403], true) && $answer->throw()->json() === true;
    }

    public function name(string $token, string $id): ?string
    {
        return $this->http($token)->get('/rest/v1/staff', ['select' => 'full_name', 'user_id' => "eq.$id"])->json('0.full_name');
    }

    /**
     * Every student and batch of MY ITTC, for the LMS. It works with the panel's IP list on too, when no table can be read from here.
     *
     * @return array{students: list<array>, batches: list<array>}|null null when MY ITTC does not take them for staff now
     */
    public function trainees(string $token): ?array
    {
        return $this->http($token)->timeout(60)->post('/rest/v1/rpc/lms_trainees', (object) [])->throw()->json();
    }

    public function signOut(string $token): void
    {
        rescue(fn () => $this->http($token)->post('/auth/v1/logout?scope=local'), report: false);
    }

    private function http(?string $token = null): PendingRequest
    {
        $key = config('site.supabase_key');

        return Http::baseUrl(config('site.supabase_url'))->timeout(15)->connectTimeout(8)
            ->withHeaders(['apikey' => $key])->withToken($token ?? $key)->acceptJson()->asJson();
    }
}
