<?php

namespace App\Http\Controllers;

use App\Http\Middleware\PageLanguage;
use App\Models\Album;
use App\Models\Item;
use App\Models\Page;
use App\Models\Person;
use App\Support\Local;
use App\Support\Site;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\View\View;

class SiteController extends Controller
{
    public function home(): View
    {
        return self::homeView();
    }

    /** The home page; its look comes from $site->design. */
    public static function homeView(): View
    {
        $site = app(Site::class);
        $reviews = Person::shown('review')->whereNotNull('rating');

        return view('home', [
            'notices' => Item::shown('notice')->newest()->limit((int) $site->get('notices_count') ?: 4)->get(),
            'photos' => Album::shown()->with('photos')->limit(4)->get()->flatMap->photos->take(4),
            'reviewCount' => $reviews->count(),
            'rating' => Local::digits(number_format((float) $reviews->avg('rating'), 1)),
        ] + ($site->design === 'ga' ? [
            'news' => Item::shown('news')->inOrder()->limit(50)->get(),
            'slides' => Item::shown('slide')->newest()->limit(6)->get(),
            'questions' => Item::categories('question')->sortByDesc('n')->take(4),
            'questionCount' => Item::shown('question')->count(),
            'reviews' => $reviews->orderByDesc('id')->limit(3)->get(),
            'faqs' => Item::asked()->limit((int) $site->get('faq_count') ?: 6)->get(),
        ] : []));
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
        $category = (string) $request->string('category');
        $query = Item::shown($type)
            ->when($search !== '', fn ($q) => $q->whereAny(['title', 'title_en'], 'like', '%'.addcslashes($search, '%_\\').'%'))
            ->when($category !== '', fn ($q) => $q->inCategory($category));

        return view('list', [
            'type' => $type,
            'list' => config("site.lists.$type"),
            'items' => ($type === 'faq' ? $query->asked() : $query->newest())->paginate(24)->withQueryString(),
            'categories' => Item::categories($type),
            'search' => $search,
            'category' => $category,
        ]);
    }

    public function item(string $path, int $item): View
    {
        $type = $this->key('lists', $path);

        return view('item', ['item' => Item::shown($type)->findOrFail($item), 'list' => config("site.lists.$type")]);
    }

    public function people(Request $request, string $path): View
    {
        $kind = $this->key('people', $path);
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
            $ids = Item::shown($type)->where(fn ($q) => $q->whereNotNull('body')->orWhereNotNull('body_en'))->pluck('id');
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
