<?php

namespace App\Support;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/** The student app's API (docs/app-api.md): trainees sign in to the LMS with the same account. */
class AppApi
{
    /** Its answer, whatever the status. Throws ConnectionException when it cannot be reached. */
    public function call(string $method, string $path, array $body = [], ?string $token = null): Response
    {
        $key = config('site.supabase_key');
        $answer = Http::baseUrl(config('site.supabase_url').'/functions/v1/app-api/v1')->timeout(20)->connectTimeout(8)->acceptJson()
            // The limits on wrong tries are the visitor's, not this server's.
            ->withHeaders(['apikey' => $key, 'X-Forwarded-For' => (string) request()->ip()])
            ->withToken($token ?? $key)
            ->send($method, $path, $method === 'GET' ? [] : ['json' => (object) $body]);
        if ($answer->serverError() && ! $answer->json('error.code')) {
            throw new ConnectionException("app-api $path: {$answer->status()}");
        }

        return $answer;
    }

    /**
     * Has these phones ask for their news.
     *
     * @param  array<string>  $phones  as Firebase knows them
     * @return array<string> those the app is no longer on
     */
    public function wake(array $phones): array
    {
        return (array) $this->call('POST', '/learn/wake', ['phones' => $phones])->throw()->json('gone');
    }

    /** Can trainees sign in with a code by SMS? */
    public function sendsCodes(): bool
    {
        return (bool) Cache::remember('app-api-otp', 300, fn () => rescue(fn () => $this->call('GET', '/config')->json('login.otp') ? 1 : 0, 0, false));
    }
}
