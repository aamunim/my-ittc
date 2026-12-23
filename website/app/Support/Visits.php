<?php

namespace App\Support;

use App\Models\Album;
use App\Models\Item;
use App\Models\Page;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** How often each page has been opened, as the server sees it. Who came and for how long is in Usage. */
class Visits
{
    // Counted beside the pages, so their names begin with a star. Visitors: until visits were timed.
    private const VISITORS = '*';

    private const TRAINEES = '*lms';

    private const ROBOTS = '~bot|crawl|spider|slurp|preview|monitor|headless|lighthouse|facebookexternalhit|whatsapp|curl|wget|python|java/|go-http|okhttp|^$~i';

    public static function count(Request $request): void
    {
        if (self::isRobot($request) || str_contains((string) $request->header('Sec-Purpose', $request->header('Purpose')), 'prefetch')) {
            return;
        }
        // The same page in either language.
        $page = '/'.trim(preg_replace('~^/bn(?=/|$)~', '', $request->getPathInfo()), '/');
        self::add(today()->toDateString(), mb_substr($page, 0, 150));
    }

    /** How often each of these pages has been opened since the site began: page => count. */
    public static function of(array $pages): Collection
    {
        return DB::table('visits')->whereIn('page', $pages)->groupBy('page')->selectRaw('page, sum(n) as n')->pluck('n', 'page');
    }

    public static function isRobot(Request $request): bool
    {
        return (bool) preg_match(self::ROBOTS, (string) $request->userAgent());
    }

    private static function add(string $day, string $page): void
    {
        DB::table('visits')->upsert([['day' => $day, 'page' => $page, 'n' => 1]], ['day', 'page'], ['n' => DB::raw('visits.n + 1')]);
    }

    /** A trainee's first time in the LMS today. Only how many, not who. */
    public static function trainee(): void
    {
        self::add(today()->toDateString(), self::TRAINEES);
    }

    /** Trainees in the LMS on each of the last days: date => count. */
    public static function trainees(int $days): Collection
    {
        $from = CarbonImmutable::today()->subDays($days - 1);
        $counts = self::counted(self::TRAINEES, $from->toDateString(), today()->toDateString());

        return collect(range(0, $days - 1))->mapWithKeys(fn ($i) => [($day = $from->addDays($i)->toDateString()) => $counts[$day] ?? 0]);
    }

    /** Visitors of the days before visits were timed: date => count. */
    public static function old(string $from, string $to): Collection
    {
        return self::counted(self::VISITORS, $from, $to);
    }

    private static function counted(string $what, string $from, string $to): Collection
    {
        return DB::table('visits')->where('page', $what)->whereBetween('day', [$from, $to])->pluck('n', 'day')->mapWithKeys(fn ($n, $day) => [substr($day, 0, 10) => (int) $n]);
    }

    /** The first day visitors were counted. */
    public static function first(): ?string
    {
        return DB::table('visits')->where('page', self::VISITORS)->min('day') ?? DB::table('trips')->min('day');
    }

    /** What a page is called: its title when it has one. */
    public static function name(string $page): string
    {
        [$first, $id] = explode('/', trim($page, '/'), 2) + ['', null];
        $list = collect([...config('site.lists'), ...config('site.people')])->firstWhere('path', $first);
        $name = match (true) {
            $first === '' => __('Home page'),
            $first === 'about' => __('About the college'),
            $first === 'contact' => __('Contact'),
            $first === 'gallery' => $id ? Album::withTrashed()->find($id)?->t('title') : __('Photo gallery'),
            $list !== null => $id ? Item::withTrashed()->find($id)?->t('title') : Site::label($list),
            default => Page::withTrashed()->where('slug', $first)->first()?->t('title'),
        };

        return $name ?: $page;
    }

    /** Once a day: pages' counts older than a year. Those of notices stay. */
    public static function forget(): void
    {
        DB::table('visitors')->where('day', '<', today()->toDateString())->delete();
        DB::table('visits')->where('page', 'not like', '*%')->where('page', 'not like', '/notices/%')->where('day', '<', today()->subDays(400)->toDateString())->delete();
    }
}
