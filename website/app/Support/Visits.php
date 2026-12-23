<?php

namespace App\Support;

use App\Models\Album;
use App\Models\Item;
use App\Models\Page;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** How many came and what they read. No cookie, and neither the address nor the browser is kept. */
class Visits
{
    // Counted beside the pages, so their names begin with a star.
    private const VISITORS = '*';

    private const TRAINEES = '*lms';

    private const ROBOTS = '~bot|crawl|spider|slurp|preview|monitor|headless|lighthouse|facebookexternalhit|whatsapp|curl|wget|python|java/|go-http|okhttp|^$~i';

    public static function count(Request $request): void
    {
        $agent = (string) $request->userAgent();
        if (preg_match(self::ROBOTS, $agent) || str_contains((string) $request->header('Sec-Purpose', $request->header('Purpose')), 'prefetch')) {
            return;
        }
        $day = today()->toDateString();
        // The same page in either language.
        $page = '/'.trim(preg_replace('~^/bn(?=/|$)~', '', $request->getPathInfo()), '/');
        self::add($day, mb_substr($page, 0, 150));
        if (DB::table('visitors')->insertOrIgnore(['code' => hash_hmac('sha256', "$day|{$request->ip()}|$agent", config('app.key')), 'day' => $day])) {
            self::add($day, self::VISITORS);
        }
    }

    /** How often each of these pages has been opened since the site began: page => count. */
    public static function of(array $pages): Collection
    {
        return DB::table('visits')->whereIn('page', $pages)->groupBy('page')->selectRaw('page, sum(n) as n')->pluck('n', 'page');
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
        return self::days($days, self::TRAINEES);
    }

    /** Visitors of each of the last days: date => count. */
    public static function days(int $days, string $of = self::VISITORS): Collection
    {
        $from = CarbonImmutable::today()->subDays($days - 1);
        $counts = DB::table('visits')->where('page', $of)->where('day', '>=', $from->toDateString())->pluck('n', 'day')
            ->mapWithKeys(fn ($n, $day) => [substr($day, 0, 10) => (int) $n]);

        return collect(range(0, $days - 1))->mapWithKeys(fn ($i) => [($day = $from->addDays($i)->toDateString()) => $counts[$day] ?? 0]);
    }

    /** Against the same number of days before, in per cent; null when not all of them were counted. */
    public static function change(int $days): ?int
    {
        $first = DB::table('visits')->where('page', self::VISITORS)->min('day');
        if (! $first || substr($first, 0, 10) > today()->subDays($days * 2 - 1)->toDateString()) {
            return null;
        }
        $both = self::days($days * 2)->values();
        $before = $both->take($days)->sum();

        return $before ? (int) round(($both->skip($days)->sum() / $before - 1) * 100) : null;
    }

    /** The pages opened most: [name, address, count]. */
    public static function pages(int $days, int $limit): Collection
    {
        return DB::table('visits')->where('page', 'not like', '*%')->where('day', '>=', today()->subDays($days - 1)->toDateString())
            ->groupBy('page')->selectRaw('page, sum(n) as total')->orderByDesc('total')->orderBy('page')->limit($limit)->get()
            ->map(fn ($row) => [self::name($row->page), url($row->page), (int) $row->total]);
    }

    /** What a page is called: its title when it has one. */
    private static function name(string $page): string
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

    /** Once a day: the codes of the days before, and pages' counts older than a year. */
    public static function forget(): void
    {
        DB::table('visitors')->where('day', '<', today()->toDateString())->delete();
        DB::table('visits')->where('page', 'not like', '*%')->where('day', '<', today()->subDays(400)->toDateString())->delete();
    }
}
