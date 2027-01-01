<?php

namespace App\Support;

use App\Models\Learn\GoogleAccount;
use App\Models\Learn\Notice;
use App\Models\Learn\Student;
use App\Models\Learn\Teacher;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Pool;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Google, with the college's own OAuth client (docs/google-meet.md): whose an account is, and Google Meet with a teacher's.
 * A trainee gives only their name and ID. Its calls throw ConnectionException, RequestException or GoogleEnded.
 */
class Google
{
    private const MEET = 'https://meet.googleapis.com/v2';

    private const TOKEN = 'https://oauth2.googleapis.com/token';

    // To make Meet rooms, and to see who was in those made here; nothing of any other meeting.
    private const ROOMS = 'https://www.googleapis.com/auth/meetings.space.created';

    private const MINUTES = 15; // to sign in at Google

    public static function ready(): bool
    {
        return filled(config('services.google.id')) && filled(config('services.google.secret'));
    }

    /** Where Google sends them back to: the same in both languages, as Google knows only this one. */
    public static function back(): string
    {
        return rtrim((string) config('app.url'), '/').'/learn/google';
    }

    /** Google's page that asks them. Its answer comes with a word that says who was asked. */
    public static function ask(Student|Teacher $who): string
    {
        $state = Str::random(48);
        Cache::put('learn-google-'.hash('sha256', $state), ['teacher' => $who->isTeacher(), 'id' => $who->id, 'bangla' => Local::bangla()], self::MINUTES * 60);

        return 'https://accounts.google.com/o/oauth2/v2/auth?'.http_build_query([
            'client_id' => config('services.google.id'), 'redirect_uri' => self::back(), 'response_type' => 'code', 'state' => $state,
            'scope' => 'openid profile'.($who->isTeacher() ? ' '.self::ROOMS : ''),
            // Only with "consent" does Google give a teacher's lasting token each time.
            ...$who->isTeacher() ? ['access_type' => 'offline', 'prompt' => 'consent select_account'] : ['prompt' => 'select_account'],
        ]);
    }

    /** Who was asked with this word; it works once. */
    public static function asked(string $state): ?array
    {
        return Cache::pull('learn-google-'.hash('sha256', $state));
    }

    /** What the answer is worth: google_id, name and, of a teacher, the tokens. Null when they did not allow it all. */
    public static function account(string $code, bool $teacher): ?array
    {
        $answer = Http::asForm()->timeout(20)->connectTimeout(8)->post(self::TOKEN, self::client() + ['code' => $code, 'grant_type' => 'authorization_code', 'redirect_uri' => self::back()])->throw();
        // It comes from Google itself over https, so its signature says nothing more.
        $claims = json_decode((string) base64_decode(strtr(explode('.', (string) $answer->json('id_token'))[1] ?? '', '-_', '+/')), true);
        if (! is_array($claims) || ! is_string($claims['sub'] ?? null) || ($claims['aud'] ?? null) !== config('services.google.id')) {
            return null;
        }
        $of = ['google_id' => $claims['sub'], 'name' => mb_substr((string) ($claims['name'] ?? ''), 0, 200)];
        if (! $teacher) {
            return $of;
        }
        $allowed = in_array(self::ROOMS, explode(' ', (string) $answer->json('scope'))) && filled($answer->json('refresh_token'));

        return $allowed ? $of + ['refresh_token' => $answer->json('refresh_token')] + self::short($answer) : null;
    }

    /** Google forgets that it was allowed. It may have already. */
    public static function revoke(GoogleAccount $account): void
    {
        if ($account->refresh_token) {
            rescue(fn () => Http::asForm()->timeout(10)->connectTimeout(5)->post('https://oauth2.googleapis.com/revoke', ['token' => $account->refresh_token]), report: false);
        }
    }

    // ---- Google Meet

    /** A new room, which everyone with the link may enter: its name and link. */
    public static function room(GoogleAccount $account): array
    {
        $room = self::with($account, fn ($http) => $http->post(self::MEET.'/spaces', ['config' => ['accessType' => 'OPEN']]));

        return ['space' => (string) $room->json('name'), 'link' => (string) $room->json('meetingUri')];
    }

    /** Meet records what is held in it from when one comes who may record, or does not. False: Google does not let this account. */
    public static function record(GoogleAccount $account, string $space, bool $on): bool
    {
        $field = 'config.artifactConfig.recordingConfig.autoRecordingGeneration';
        $body = [];
        data_set($body, $field, $on ? 'ON' : 'OFF');

        return self::with($account, fn ($http) => $http->patch(self::MEET."/$space?updateMask=$field", $body), [400, 403])->successful();
    }

    /** What was recorded in the room between two moments: from, till (seconds) and file, its ID in Google Drive, or null while it is being made. */
    public static function films(GoogleAccount $account, string $space, CarbonImmutable $from, CarbonImmutable $till): array
    {
        $films = [];
        foreach (self::held($account, $space, $from, $till) as $one) {
            foreach (self::all($account, "/$one[name]/recordings", 'recordings') as $r) {
                $begins = self::second($r['startTime'] ?? $one['startTime']);
                $films[] = ['from' => $begins, 'till' => isset($r['endTime']) ? self::second($r['endTime']) : max($begins, now()->getTimestamp()),
                    'file' => ($r['state'] ?? '') === 'FILE_GENERATED' ? $r['driveDestination']['file'] ?? null : null];
            }
        }

        return $films;
    }

    /** When the room was in use between two moments: [[second it began, second it ended or null], ...]. */
    public static function meetings(GoogleAccount $account, string $space, CarbonImmutable $from, CarbonImmutable $till): array
    {
        return array_map(fn ($one) => [self::second($one['startTime']), isset($one['endTime']) ? self::second($one['endTime']) : null], self::held($account, $space, $from, $till));
    }

    /** Everyone leaves it. Nobody in it is no mistake. */
    public static function end(GoogleAccount $account, string $space): void
    {
        self::with($account, fn ($http) => $http->withBody('{}', 'application/json')->post(self::MEET."/$space:endActiveConference"), [400, 404]);
    }

    /**
     * Who was in the room between two moments, one for each account: who, is_signed_in, name, in (still there) and parts, [[second, second], ...].
     *
     * @param  bool  $whole  with every time they came and went; else only the first and the last
     */
    public static function guests(GoogleAccount $account, string $space, CarbonImmutable $from, CarbonImmutable $till, bool $whole): array
    {
        $people = [];
        foreach (self::held($account, $space, $from, $till) as $one) {
            array_push($people, ...self::all($account, "/$one[name]/participants", 'participants'));
        }
        $times = [];
        foreach ($whole ? array_chunk(array_column($people, 'name'), 10) : [] as $some) {
            $token = self::token($account);
            $answers = Http::pool(fn (Pool $pool) => array_map(fn ($name) => $pool->as($name)->withToken($token)->acceptJson()->timeout(20)->connectTimeout(8)
                ->get(self::MEET."/$name/participantSessions", ['pageSize' => 250]), $some));
            foreach ($answers as $name => $answer) {
                if (! $answer instanceof Response) {
                    throw $answer;
                }
                $times[$name] = $answer->throw()->json('participantSessions') ?? [];
            }
        }
        $all = [];
        foreach ($people as $p) {
            $kind = $p['signedinUser'] ?? $p['anonymousUser'] ?? $p['phoneUser'] ?? [];
            $id = isset($p['signedinUser']['user']) ? Str::after($p['signedinUser']['user'], 'users/') : null;
            $who = $id ?? $p['name'];
            $all[$who] ??= ['who' => $who, 'is_signed_in' => $id !== null, 'name' => mb_substr($kind['displayName'] ?? '', 0, 200), 'in' => false, 'parts' => []];
            foreach ($times[$p['name']] ?? [['startTime' => $p['earliestStartTime'] ?? null, 'endTime' => $p['latestEndTime'] ?? null]] as $t) {
                $all[$who]['in'] = $all[$who]['in'] || ! isset($t['endTime']);
                isset($t['startTime']) && $all[$who]['parts'][] = [self::second($t['startTime']), isset($t['endTime']) ? self::second($t['endTime']) : now()->getTimestamp()];
            }
        }

        return array_values($all);
    }

    // ----

    /** The meetings held in the room that began between two moments. */
    private static function held(GoogleAccount $account, string $space, CarbonImmutable $from, CarbonImmutable $till): array
    {
        $utc = fn (CarbonImmutable $at) => $at->utc()->format('Y-m-d\TH:i:s\Z');

        return self::all($account, '/conferenceRecords', 'conferenceRecords', ['filter' => sprintf('space.name = "%s" AND start_time >= "%s" AND start_time < "%s"', $space, $utc($from), $utc($till))]);
    }

    private static function second(string $at): int
    {
        return CarbonImmutable::parse($at)->getTimestamp();
    }

    /** Every page of a list. */
    private static function all(GoogleAccount $account, string $path, string $key, array $query = []): array
    {
        $rows = [];
        $next = null;
        do {
            $answer = self::with($account, fn ($http) => $http->get(self::MEET.$path, $query + ['pageSize' => 100] + array_filter(['pageToken' => $next])));
            array_push($rows, ...$answer->json($key) ?? []);
            $next = $answer->json('nextPageToken');
        } while ($next);

        return $rows;
    }

    /** @param  array<int>  $fine  answers that are no mistake either */
    private static function with(GoogleAccount $account, callable $ask, array $fine = []): Response
    {
        $send = fn () => $ask(Http::withToken(self::token($account))->acceptJson()->timeout(20)->connectTimeout(8));
        $answer = $send();
        if ($answer->status() === 401) {
            // Taken back before its time.
            $account->update(['expires_at' => null]);
            $answer = $send();
        }

        return in_array($answer->status(), $fine) ? $answer : $answer->throw();
    }

    /** The token of the next hour. */
    private static function token(GoogleAccount $account): string
    {
        if ($account->access_token && $account->expires_at?->gt(now()->addMinutes(2))) {
            return $account->access_token;
        }
        if (! $account->refresh_token) {
            throw new GoogleEnded;
        }
        $answer = Http::asForm()->timeout(20)->connectTimeout(8)->post(self::TOKEN, self::client() + ['refresh_token' => $account->refresh_token, 'grant_type' => 'refresh_token']);
        if ($answer->json('error') === 'invalid_grant') {
            $account->update(['refresh_token' => null, 'access_token' => null, 'expires_at' => null]);
            Notice::tell('teacher', [$account->teacher_id], 'google', ['go' => ['online']]);
            throw new GoogleEnded;
        }
        $account->update(self::short($answer->throw()));

        return $account->access_token;
    }

    private static function short(Response $answer): array
    {
        return ['access_token' => $answer->json('access_token'), 'expires_at' => now()->addSeconds((int) $answer->json('expires_in'))];
    }

    private static function client(): array
    {
        return ['client_id' => config('services.google.id'), 'client_secret' => config('services.google.secret')];
    }

    /** $do; when Google could not, $else with the words to say, or back to the form with them. */
    public static function try(callable $do, ?callable $else = null): mixed
    {
        $else ??= fn (string $why) => back()->withInput()->withErrors(['google' => $why]);
        try {
            return $do();
        } catch (GoogleEnded) {
            return $else(__('Google has ended the connection. Please connect your Google account again.'));
        } catch (ConnectionException|RequestException $e) {
            report($e);

            return $else(__('Google Meet did not answer. Please try again in a while.'));
        }
    }
}
