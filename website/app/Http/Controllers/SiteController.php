<?php

namespace App\Http\Controllers;

use App\Http\Middleware\PageLanguage;
use App\Models\Album;
use App\Models\Item;
use App\Models\Page;
use App\Models\Person;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Site;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;
use Illuminate\View\View;

class SiteController extends Controller
{
    public function home(): View
    {
        return self::homeView();
    }

    /** The home page; its look comes from $site->design. $first: a slide to open with, not saved yet. */
    public static function homeView(?Item $first = null): View
    {
        $site = app(Site::class);
        $rated = Person::shown('review')->whereNotNull('rating');
        $average = (float) $rated->avg('rating');

        return view('home', [
            'notices' => Item::shown('notice')->newest()->limit((int) $site->get('notices_count') ?: 4)->get(),
            'photos' => Album::pictures((int) $site->get('gallery_count') ?: 12, $site->picks('gallery_pick')),
            'reviewCount' => $rated->count(),
            'average' => $average,
            'rating' => Local::digits(number_format($average, 1)),
            'reviews' => self::picked(Person::shown('review'), $site->picks('reviews_pick')) ?? Person::shown('review')->newest()->limit((int) $site->get('reviews_count') ?: 12)->get(),
        ] + (in_array($site->design, ['ga', 'gha']) ? [
            'stats' => self::stats($site, $rated->count(), $average),
            'questions' => Item::categories('question')->sortByDesc('n')->take(4),
            'questionCount' => Item::shown('question')->count(),
            'faqs' => self::picked(Item::shown('faq'), $site->picks('faq_pick')) ?? Item::asked()->limit((int) $site->get('faq_count') ?: 6)->get(),
        ] : []) + match ($site->design) {
            'ga' => ['news' => self::news(), 'frames' => self::frames($site, $first)],
            'gha' => ['frames' => self::frames($site, $first), 'doors' => self::doors(), 'demo' => Item::shown('demo')->newest()->limit(20)->get()->first(fn ($i) => $i->video())],
            default => [],
        });
    }

    /** The numbers below the large picture: [number, text]. What the site knows by itself stands where staff have not written a number or a text of their own. */
    private static function stats(Site $site, int $reviews, float $average): Collection
    {
        $fees = $site->fees();
        $known = [
            'batch' => [$site->get('admission_batch'), $site->get('admission_title')],
            'fee' => $fees->isNotEmpty() ? [Local::money($fees->sum('amount')), __('Fee for the whole course')] : [null, null],
            'rating' => $reviews ? [__(':n rating', ['n' => Local::digits(number_format($average, 1))]), trans_choice('From :count trainee review|From :count trainee reviews', $reviews, ['count' => Local::digits($reviews)])] : [null, null],
        ];

        return collect($site->rows('stats_rows'))->map(fn ($r) => filled($r['number']) ? [$r['number'], $r['text']] : [$known[$r['from']][0] ?? null, $r['text'] ?: ($known[$r['from']][1] ?? null)])->filter(fn ($s) => filled($s[0]));
    }

    /** The first cards of the Black design, of the pages that are on the site: [title, a few words, address]. */
    private static function doors(): array
    {
        $pages = Page::shown()->whereIn('slug', ['admission', 'curriculum', 'nu-affiliation'])->get()->keyBy('slug');
        $words = Local::bangla() ? 1 : 2;

        return collect(['admission' => 'admission-page', 'curriculum' => 'curriculum', 'nu-affiliation' => 'nu-affiliation'])->intersectByKeys($pages)
            ->map(fn ($look, $slug) => [$pages[$slug]->t('title'), config('site.menu_looks')[$look][$words], route('page', $slug)])->values()->all();
    }

    /** Pages, lists and albums with these words; those with them in the title first. Without words, the whole menu. */
    public function search(Request $request): View
    {
        $search = mb_substr(trim((string) $request->string('q')), 0, 80);
        $found = collect();
        if ($search !== '') {
            $texts = ['title', 'title_en', 'body', 'body_en'];
            $found = Panel::like(Page::shown(), $texts, $search)->limit(20)->get()->map(fn ($p) => [__('Page'), $p->t('title'), route('page', $p->slug)])->toBase();
            foreach (config('site.lists') as $type => $list) {
                $found = $found->concat(Panel::like(Item::shown($type), $texts, $search)->newest()->limit(20)->get()
                    ->map(fn ($i) => [Site::label($list), $i->t('title'), $type === 'faq' ? route('list', 'faq')."#q-$i->id" : $i->href()]));
            }
            $found = $found->concat(Panel::like(Album::shown(), ['title', 'title_en'], $search)->limit(20)->get()->map(fn ($a) => [__('Photos'), $a->t('title'), route('album', $a->id)]));
            $found = $found->sortByDesc(fn ($f) => mb_stripos((string) $f[1], $search) !== false)->values();
        }

        return view('search', ['search' => $search, 'found' => $found]);
    }

    /** The records staff chose, in their order; null when they chose none that can be shown. */
    private static function picked(Builder $query, array $ids): ?Collection
    {
        $found = $ids ? $query->whereKey($ids)->get()->sortBy(fn ($r) => array_search($r->getKey(), $ids))->values() : null;

        return $found?->isNotEmpty() ? $found : null;
    }

    /** The thin line below the menu: staff's own news in their order, and with those without a number the notices sent there. */
    private static function news(): Collection
    {
        $own = Item::shown('news')->inOrder()->limit(50)->get();
        $rest = $own->whereNull('position')->concat(Item::shown('notice')->where('in_news', true)->newest()->limit(10)->get());

        return $own->whereNotNull('position')->concat($rest->sortByDesc('published_on')->values());
    }

    /** What the large picture shows. Until staff make slides: the texts of the settings, over the newest photos in turn. */
    private static function frames(Site $site, ?Item $first): Collection
    {
        $slides = Item::shown('slide')->inTurn()->limit(10)->get()->when($first, fn ($all) => $all->where('id', '!=', $first->id)->prepend($first));
        if ($slides->isNotEmpty()) {
            return $slides->toBase()->map(fn ($slide) => $slide->frame())->values();
        }
        $words = [
            'image' => null, 'phone' => null, 'side' => 'left', 'dark' => 90, 'heading' => $site->get('hero_title'), 'note' => $site->get('hero_text'),
            'buttons' => array_values(array_filter([[$site->get('hero_button'), route('page', 'admission'), 'gold'], [$site->get('hero_button_2'), route('page', 'e-prospectus'), 'clear']], fn ($b) => filled($b[0]))),
        ];
        if ($site->design === 'gha') {
            // Its first is the picture of the settings, which has the same words as the others.
            return Album::pictures($site->get('hero_image') ? 3 : 4)->map(fn ($p) => ['image' => $p->path])->when($site->get('hero_image'), fn ($all) => $all->prepend([]))->whenEmpty(fn ($all) => $all->push([]))
                ->map(fn ($of) => $of + ['small' => null, 'foot' => null, 'name' => $site->get('hero_title'), 'url' => null] + $words)->values();
        }
        $news = collect([$site->get('admission_title'), $site->get('admission_batch')])->filter()->join(', ');

        return collect([['small' => __('Admission'), 'foot' => $news, 'name' => $news, 'url' => route('page', 'admission')] + $words])
            ->concat(Album::pictures(3)->map(fn ($p) => ['image' => $p->path, 'small' => __('Campus'), 'foot' => $name = $p->t('caption') ?: $p->album->t('title'), 'name' => $name, 'url' => route('album', $p->album_id)] + $words))->values();
    }

    public function about(): View
    {
        return view('about');
    }

    public function page(string $slug): View
    {
        return view('page', ['page' => Page::shown()->where('slug', $slug)->firstOrFail()]);
    }

    public function list(Request $request, string $path): View
    {
        $type = $this->key('lists', $path);
        $search = mb_substr(trim((string) $request->string('q')), 0, 80);
        if ($type === 'faq') {
            return $this->faq($search);
        }
        $category = (string) $request->string('category');
        $query = Item::shown($type)
            ->when($search !== '', fn ($q) => $q->tap(fn ($q) => Panel::like($q, ['title', 'title_en', ...$type === 'notice' ? ['memo', 'body', 'body_en'] : []], $search)))
            ->when($category !== '', fn ($q) => $q->inCategory($category));
        $year = $request->integer('year');
        $years = $type === 'notice' ? Item::shown($type)->distinct()->pluck('published_on')->map->year->unique()->sortDesc()->values() : collect();
        if ($years->contains($year)) {
            $query->whereBetween('published_on', ["$year-01-01", "$year-12-31 23:59:59"]);
        } else {
            $year = null;
        }

        return view('list', [
            'type' => $type,
            'list' => config("site.lists.$type"),
            'items' => $query->newest()->paginate(24)->withQueryString(),
            'categories' => Item::categories($type),
            'search' => $search,
            'category' => $category,
            'years' => $years,
            'year' => $year,
        ]);
    }

    /** All questions on one page, in their sections. Words are looked for in the answers too. */
    private function faq(string $search): View
    {
        return view('faq', [
            'list' => config('site.lists.faq'), 'search' => $search,
            'items' => Item::asked()->when($search !== '', fn ($q) => Panel::like($q, ['title', 'title_en', 'body', 'body_en'], $search))->limit(500)->get(),
        ]);
    }

    public function item(string $path, int $item): View
    {
        $type = $this->key('lists', $path);

        return self::itemView(Item::shown($type)->findOrFail($item));
    }

    /** An item's own page, saved or not. */
    public static function itemView(Item $item): View
    {
        $with = ['item' => $item, 'list' => config("site.lists.$item->type")];
        if ($item->type !== 'notice') {
            return view('item', $with);
        }
        // By date alone, whatever is kept at the top of the list.
        $day = ($item->published_on ?? today())->toDateString();
        $beside = fn (string $than, string $turn) => Item::shown('notice')
            ->where(fn ($q) => $q->whereDate('published_on', $than, $day)->orWhere(fn ($q) => $q->whereDate('published_on', $day)->where('id', $than, $item->id ?? PHP_INT_MAX)))
            ->orderBy('published_on', $turn)->orderBy('id', $turn)->first();

        return view('notice', $with + ['older' => $beside('<', 'desc'), 'newer' => $beside('>', 'asc')]);
    }

    public function people(Request $request, string $path): View
    {
        $kind = $this->key('people', $path);
        if ($kind === 'review') {
            return $this->reviews($request);
        }
        $session = (string) $request->string('session');

        return view('people', [
            'kind' => $kind,
            'list' => config("site.people.$kind"),
            'people' => Person::shown($kind)->when($session !== '', fn ($q) => $q->where('session', $session))
                ->orderByDesc('session')->orderBy('name')->paginate(48)->withQueryString(),
            'sessions' => Person::shown($kind)->whereNotNull('session')->distinct()->orderByDesc('session')->pluck('session'),
            'session' => $session,
        ]);
    }

    private function reviews(Request $request): View
    {
        $type = (string) $request->string('type');
        $filter = [
            'type' => in_array($type, ['video', 'written']) ? $type : '',
            'session' => (string) $request->string('session'),
            'q' => mb_substr(trim((string) $request->string('q')), 0, 80),
        ];
        $stars = Person::shown('review')->whereNotNull('rating')->selectRaw('rating, count(*) as n')->groupBy('rating')->pluck('n', 'rating');

        return view('reviews', [
            'list' => config('site.people.review'),
            'filter' => $filter,
            'total' => Person::shown('review')->count(),
            'stars' => $stars,
            'average' => $stars->map(fn ($n, $rating) => $n * $rating)->sum() / max(1, $stars->sum()),
            'sessions' => Person::shown('review')->whereNotNull('session')->distinct()->orderByDesc('session')->pluck('session'),
            'reviews' => Person::shown('review')->newest()
                ->when($filter['type'] === 'video', fn ($q) => $q->where('link', 'like', '%youtu%'))
                ->when($filter['type'] === 'written', fn ($q) => $q->where(fn ($q) => $q->where('note', '<>', '')->orWhere('note_en', '<>', '')))
                ->when($filter['session'] !== '', fn ($q) => $q->where('session', $filter['session']))
                ->when($filter['q'] !== '', fn ($q) => $q->whereAny(['name', 'name_en'], 'like', '%'.addcslashes($filter['q'], '%_\\').'%'))
                ->paginate(24)->withQueryString(),
        ]);
    }

    public function gallery(): View
    {
        return view('gallery', ['albums' => Album::shown()->with('photos')->paginate(24)]);
    }

    public function album(int $album): View
    {
        return view('album', ['album' => Album::shown()->with('photos')->findOrFail($album)]);
    }

    public function sitemap(): Response
    {
        $at = fn (string $name, mixed $with = []) => route($name, $with, false);
        $paths = collect([$at('home'), $at('about'), $at('contact'), $at('gallery')])
            ->concat(collect(config('site.lists'))->map(fn ($l) => $at('list', $l['path'])))
            ->concat(collect(config('site.people'))->map(fn ($l) => $at('people', $l['path'])))
            ->concat(Page::shown()->pluck('slug')->map(fn ($s) => $at('page', $s)))
            ->concat(Album::shown()->pluck('id')->map(fn ($id) => $at('album', $id)));
        foreach (config('site.lists') as $type => $list) {
            $ids = Item::shown($type)->when($type !== 'notice', fn ($q) => $q->where(fn ($q) => $q->whereNotNull('body')->orWhereNotNull('body_en')))->pluck('id');
            $paths = $paths->concat($ids->map(fn ($id) => $at('item', [$list['path'], $id])));
        }
        $urls = $paths->flatMap(fn ($path) => [url($path), url(rtrim(PageLanguage::bangla($path), '/'))]);

        return response()->view('sitemap', ['urls' => $urls])->header('Content-Type', 'application/xml');
    }

    public function robots(): Response
    {
        $text = config('site.indexable')
            ? "User-agent: *\nDisallow: /staff\nSitemap: ".route('sitemap')."\n"
            : "User-agent: *\nDisallow: /\n";

        return response($text)->header('Content-Type', 'text/plain');
    }

    private function key(string $group, string $path): string
    {
        return collect(config("site.$group"))->search(fn ($l) => $l['path'] === $path);
    }
}
