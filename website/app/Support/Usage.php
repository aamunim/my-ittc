<?php

namespace App\Support;

use App\Models\Learn\Student;
use App\Models\Learn\Teacher;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/**
 * Who uses the website, the LMS and the app, and for how long. The pages tell it themselves
 * (js/count.js): time runs only while a page is in front of somebody. A phone or computer is known by
 * a random number of its own, kept here only as a code; a trainee or teacher who is signed in, by name.
 */
class Usage
{
    public const PLACES = ['web', 'lms', 'app'];

    // A visit is over after this many minutes without a sign.
    private const GAP = 30;

    /**
     * A sign from a page: opened, or in front for some more seconds.
     *
     * @param  ?string  $person  s12: a trainee, t3: a teacher
     * @param  ?CarbonInterface  $at  when it was, for the app, which may tell it days later
     */
    public static function sign(string $place, string $visitor, string $page, int $seconds, bool $opened, string $device, ?string $person = null, ?string $source = null, ?CarbonInterface $at = null): void
    {
        $code = self::code($visitor);
        $at = ($at ?? now())->toImmutable();
        $trip = DB::table('trips')->where('place', $place)->where('code', $code)->where('seen_at', '>', $at->subMinutes(self::GAP))
            // Someone else signed in on the same computer: another visit.
            ->when($person, fn ($q) => $q->where(fn ($q) => $q->whereNull('person')->orWhere('person', $person)))->latest('id')->first();
        if ($trip) {
            // Never more than the time that has really passed since the visit began.
            $seconds = max(0, min($seconds, (int) CarbonImmutable::parse($trip->started_at)->diffInSeconds($at) + 5 - $trip->seconds));
            DB::table('trips')->where('id', $trip->id)->update([
                'seen_at' => $at->max($trip->seen_at), 'seconds' => DB::raw("seconds + $seconds"), 'views' => DB::raw('views + '.(int) $opened), 'person' => $person ?? $trip->person,
            ]);
        } elseif ($opened) {
            self::begin($place, $code, $at->subSeconds($seconds = $place === 'app' ? $seconds : 0), $at, $seconds, 1, $device, $person, $source);
        } else {
            // The page was in front again after a long rest.
            $seconds = min($seconds, $place === 'app' ? 3600 : 60);
            self::begin($place, $code, $at->subSeconds($seconds), $at, $seconds, 1, $device, $person, $source);
        }
        self::page($at->toDateString(), $page, (int) $opened, $seconds);
    }

    public static function begin(string $place, string $code, CarbonInterface $from, CarbonInterface $to, int $seconds, int $views, string $device, ?string $person, ?string $source = null): void
    {
        DB::table('trips')->insert([
            'place' => $place, 'code' => $code, 'person' => $person, 'day' => $from->toDateString(), 'started_at' => $from, 'seen_at' => $to, 'seconds' => $seconds, 'views' => $views,
            'is_new' => ! DB::table('trips')->where('code', $code)->exists(), 'device' => $device, 'source' => $source,
        ]);
    }

    public static function page(string $day, string $page, int $opened, int $seconds): void
    {
        DB::table('page_times')->upsert([['day' => $day, 'page' => $page, 'n' => $opened, 'seconds' => $seconds]], ['day', 'page'],
            ['n' => DB::raw("page_times.n + $opened"), 'seconds' => DB::raw("page_times.seconds + $seconds")]);
    }

    public static function code(string $visitor): string
    {
        return substr(hash_hmac('sha256', $visitor, config('app.key')), 0, 40);
    }

    /** What a page of the LMS carries, so that its signs say who is there. */
    public static function pass(Student|Teacher|null $who): ?string
    {
        return $who ? Crypt::encryptString(self::person($who)) : null;
    }

    public static function person(Student|Teacher $who): string
    {
        return ($who->isTeacher() ? 't' : 's').$who->id;
    }

    /** Where someone came from, by the site that led here: "Google", "Facebook", or its address. Null: they came straight. */
    public static function source(?string $host): ?string
    {
        $host = preg_replace('/^(www|m|l|lm|mobile)\./', '', mb_strtolower(trim((string) $host)));
        if ($host === '' || ! preg_match('/^[a-z0-9.-]{1,80}$/', $host) || $host === preg_replace('/^www\./', '', (string) parse_url(config('app.url'), PHP_URL_HOST))) {
            return null;
        }

        return match (true) {
            (bool) preg_match('/(^|\.)google\./', $host), str_contains($host, 'googlequicksearchbox') => 'Google',
            str_contains($host, 'facebook') || str_contains($host, 'messenger') => 'Facebook',
            str_contains($host, 'youtube') || $host === 'youtu.be' => 'YouTube',
            str_contains($host, 'whatsapp') || $host === 'wa.me' => 'WhatsApp',
            str_contains($host, 'bing.') => 'Bing',
            default => $host,
        };
    }

    public static function device(string $agent): string
    {
        return match (true) {
            (bool) preg_match('/ipad|tablet|android(?!.*mobile)/i', $agent) => 'tablet',
            (bool) preg_match('/mobi|iphone|android/i', $agent) => 'phone',
            default => 'computer',
        };
    }

    /** The visits of a place (null: all) from one day to another. */
    private static function trips(?string $place, string $from, ?string $to = null): Builder
    {
        return DB::table('trips')->when($place, fn ($q) => $q->where('place', $place))->where('day', '>=', $from)->when($to, fn ($q) => $q->where('day', '<=', $to));
    }

    /** What tells one from another: in the LMS and the app the person, whose phone and computer are one. */
    private static function one(?string $place): string
    {
        return in_array($place, ['lms', 'app']) ? 'coalesce(person, code)' : 'code';
    }

    /** People of each of the last days: date => count. Before visits were timed, as Visits counted them. */
    public static function days(int $days, ?string $place = null): Collection
    {
        $from = CarbonImmutable::today()->subDays($days - 1);
        $counts = self::trips($place, $from->toDateString())->groupBy('day')->selectRaw('day, count(distinct '.self::one($place).') as n')->pluck('n', 'day')
            ->mapWithKeys(fn ($n, $day) => [substr($day, 0, 10) => (int) $n]);
        $old = in_array($place, [null, 'web']) ? Visits::old($from->toDateString(), self::since()) : collect();

        return collect(range(0, $days - 1))->mapWithKeys(fn ($i) => [($day = $from->addDays($i)->toDateString()) => max($counts[$day] ?? 0, $old[$day] ?? 0)]);
    }

    /** The first day visits were timed. */
    public static function since(): string
    {
        return substr((string) (DB::table('trips')->min('day') ?? today()->toDateString()), 0, 10);
    }

    /** People against the same number of days before, in per cent; null when not all of them were counted. */
    public static function change(int $days, ?string $place = null): ?int
    {
        $first = in_array($place, [null, 'web']) ? Visits::first() : self::trips($place, '2000-01-01')->min('day');
        if (! $first || substr($first, 0, 10) > today()->subDays($days * 2 - 1)->toDateString()) {
            return null;
        }
        $both = self::days($days * 2, $place)->values();
        $before = $both->take($days)->sum();

        return $before ? (int) round(($both->skip($days)->sum() / $before - 1) * 100) : null;
    }

    public static function now(?string $place = null): int
    {
        return (int) self::trips($place, today()->subDay()->toDateString())->where('seen_at', '>=', now()->subMinutes(2))->distinct()->count(DB::raw(self::one($place)));
    }

    /** The figures of the last days: people, new, visits, seconds, views, and seconds of a visit. */
    public static function sum(int $days, ?string $place = null): object
    {
        $one = self::one($place);
        $sum = self::trips($place, today()->subDays($days - 1)->toDateString())
            ->selectRaw("count(distinct $one) as people, count(distinct case when is_new = 1 then $one end) as fresh, count(*) as visits, coalesce(sum(seconds), 0) as seconds, coalesce(sum(views), 0) as views")->first();

        return (object) (array_map(intval(...), (array) $sum) + ['each' => $sum->visits ? (int) round($sum->seconds / $sum->visits) : 0]);
    }

    /** Visits and seconds of each day that had any: date => {visits, seconds}. */
    public static function daily(int $days, ?string $place = null): Collection
    {
        return self::trips($place, today()->subDays($days - 1)->toDateString())->groupBy('day')->selectRaw('day, count(*) as visits, sum(seconds) as seconds')->get()->keyBy(fn ($d) => substr($d->day, 0, 10));
    }

    /** People by "device", or visits by "source": [name, count], the most first. */
    public static function by(string $column, int $days, ?string $place = null): Collection
    {
        $count = $column === 'device' ? 'count(distinct '.self::one($place).')' : 'count(*)';

        return self::trips($place, today()->subDays($days - 1)->toDateString())->groupBy($column)->selectRaw("$column as name, $count as n")->orderByDesc('n')->limit(8)->get()
            ->map(fn ($r) => [$column === 'device' ? ['phone' => __('Phone'), 'tablet' => __('Tablet'), 'computer' => __('Computer')][$r->name] ?? $r->name : ($r->name ?? __('Came straight, or from a message')), (int) $r->n]);
    }

    /** The pages opened most: [name, address, count, seconds of one look]. */
    public static function pages(int $days, int $limit, ?string $place = null): Collection
    {
        $lms = fn ($q) => $q->where('page', '/learn')->orWhere('page', 'like', '/learn/%')->orWhere('page', '/teachers')->orWhere('page', 'like', '/teachers/%');

        return DB::table('page_times')->where('day', '>=', today()->subDays($days - 1)->toDateString())
            ->when($place === 'app', fn ($q) => $q->where('page', 'like', 'app:%'))
            ->when($place === 'lms', fn ($q) => $q->where($lms))
            ->when($place === 'web', fn ($q) => $q->where('page', 'not like', 'app:%')->whereNot($lms))
            ->groupBy('page')->selectRaw('page, sum(n) as total, sum(seconds) as seconds')->orderByDesc('total')->orderBy('page')->limit($limit)->get()
            ->map(fn ($r) => [self::name($r->page), str_contains($r->page, '#') || str_starts_with($r->page, 'app:') ? null : url($r->page), (int) $r->total, (int) round($r->seconds / max(1, $r->total))]);
    }

    /** A page as it is counted: the same in either language, and one line for all of a kind in the LMS. */
    public static function path(string $path): string
    {
        $path = '/'.trim(preg_replace('~^/bn(?=/|$)~', '', $path), '/');
        if (preg_match('~^/(learn|teachers)(/|$)~', $path)) {
            $path = preg_replace('~/\d[\d-]*(?=/|$)~', '/#', $path);
        }

        return mb_substr($path, 0, 150);
    }

    private static function name(string $page): string
    {
        if (str_starts_with($page, 'app:')) {
            $page = substr($page, 4);

            return __('App').': '.(str_starts_with($page, '/') ? self::name($page) : match ($page) {
                'home' => __('Home'), 'fees' => __('Fees'), 'pay' => __('Paying a fee'), 'receipts' => __('Receipts'), 'profile' => __('Profile'), 'id-card' => __('ID card'), 'statement' => __('Statement'), 'exam' => __('Exam'), 'admit-card' => __('Admit card'), 'sign-in' => __('Sign in'), default => $page
            });
        }
        [$first, $second, $third] = explode('/', trim($page, '/'), 3) + ['', '', ''];
        if ($first === 'teachers') {
            return __("Teachers' repository").($second === '' ? '' : ': '.__($second === 'login' ? 'Sign in' : 'one subject'));
        }
        if ($first !== 'learn') {
            return Visits::name($page);
        }

        return 'LMS: '.match ($second) {
            '' => __('Today'), 'login' => __('Sign in'), 'attendance' => __('Attendance'), 'notices' => __('Notices'), 'marks' => __('Marks'), 'teaching' => __('Practice Teaching'),
            'questions' => __('Q&A'), 'quizzes' => $third === '' ? __('Quizzes') : __('One quiz'), 'work' => $third === '' ? __('Assignments') : __('One assignment'),
            'materials' => $third === '' ? __('Materials') : __('One material'),
            'subjects' => match (true) {
                $third === '' => __('Subjects'), str_starts_with($third, 'lesson') => __('One lesson'), default => __('One subject')
            },
            default => substr($page, 7),
        };
    }

    /**
     * Trainees or teachers with their time in the LMS and the app over the last days, those with the least first:
     * who, seconds, days, last (null: has not come).
     */
    public static function people(int $days, bool $teachers = false, ?int $batch = null): Collection
    {
        $kind = $teachers ? 't' : 's';
        $sums = DB::table('trips')->where('person', 'like', "$kind%")->where('day', '>=', today()->subDays($days - 1)->toDateString())->groupBy('person')
            ->selectRaw('person, sum(seconds) as seconds, count(distinct day) as days, max(seen_at) as last')->get()->keyBy('person');
        $all = $teachers ? Teacher::where('is_active', true)->get() : Student::with('batch')->where('is_active', true)->when($batch, fn ($q) => $q->where('batch_id', $batch))->get();

        return $all->map(fn ($who) => (object) ['who' => $who, 'seconds' => (int) ($sums["$kind$who->id"]->seconds ?? 0), 'days' => (int) ($sums["$kind$who->id"]->days ?? 0),
            'last' => isset($sums["$kind$who->id"]) ? CarbonImmutable::parse($sums["$kind$who->id"]->last) : null])
            ->sortBy([['days', 'asc'], ['seconds', 'asc'], fn ($a, $b) => strcmp($a->who->called(), $b->who->called())])->values();
    }

    /** Once a day: what is older than thirteen months. */
    public static function forget(): void
    {
        DB::table('trips')->where('day', '<', today()->subDays(400)->toDateString())->delete();
        DB::table('page_times')->where('day', '<', today()->subDays(400)->toDateString())->delete();
    }
}
