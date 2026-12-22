<?php

namespace App\Support;

use App\Models\Item;
use App\Models\Link;
use App\Models\Page;
use App\Models\Setting;
use Illuminate\Support\Collection;

/** The site's settings and menu, read once per request. */
class Site
{
    private ?array $saved = null;

    private ?array $defaults = null;

    private ?Collection $links = null;

    public string $design;

    public function __construct()
    {
        $design = $this->raw('design');
        $this->design = isset(config('site.designs')[$design]) ? $design : 'ko';
    }

    /** A setting as staff left it (an emptied one stays empty), or its default. */
    public function get(string $key): ?string
    {
        $this->defaults ??= collect(config('site.settings'))->collapse()->map(fn ($s) => $s[2])->all();

        return array_key_exists($key, $this->saved()) ? $this->saved()[$key] : ($this->defaults[$key] ?? null);
    }

    public function raw(string $key): ?string
    {
        return $this->saved()[$key] ?? null;
    }

    public function save(string $key, ?string $value): void
    {
        Setting::updateOrCreate(['key' => $key], ['value' => $value]);
        $this->saved = null;
    }

    private function saved(): array
    {
        return $this->saved ??= Setting::pluck('value', 'key')->all();
    }

    public function image(string $key): ?string
    {
        return ($path = $this->get($key)) ? Media::url($path) : null;
    }

    /** The home page's sections in order: key => [title, show]. */
    public function sections(): array
    {
        $all = config('site.sections');
        $sections = [];
        foreach (json_decode($this->raw('sections') ?? '[]', true) ?: [] as $s) {
            if (isset($all[$s['key'] ?? ''])) {
                $sections[$s['key']] = ['title' => $s['title'] ?: $all[$s['key']], 'show' => (bool) $s['show']];
            }
        }
        foreach ($all as $key => $title) {
            $sections[$key] ??= ['title' => $title, 'show' => true];
        }

        return $sections;
    }

    /** Menu groups with their links: [label, items => [[label, url]]]. */
    public function menu(): array
    {
        $pages = Page::shown()->orderBy('position')->orderBy('id')->get(['slug', 'title', 'menu']);
        $bySlug = $pages->keyBy('slug');
        $fixed = collect(config('site.menu'))->pluck('items')->flatten();

        return collect(config('site.menu'))->map(function ($group, $key) use ($pages, $bySlug, $fixed) {
            $items = collect($group['items'])->map(fn ($name) => match (true) {
                $name === 'faq' && ! Item::shown('faq')->exists() => null,
                $name === 'gallery' => ['ছবি', route('gallery')],
                (bool) $list = config("site.lists.$name") => [$list['label'], route('list', $list['path'])],
                (bool) $people = config("site.people.$name") => [$people['label'], route('people', $people['path'])],
                $bySlug->has($name) => [$bySlug[$name]->title, route('page', $name)],
                default => null,
            })->filter();
            $added = $pages->where('menu', $key)->whereNotIn('slug', $fixed)
                ->map(fn ($p) => [$p->title, route('page', $p->slug)]);

            return ['label' => $group['label'], 'items' => $items->concat($added)->values()->all()];
        })->all();
    }

    public function links(bool $urgent): Collection
    {
        return ($this->links ??= Link::shown()->orderBy('id')->get())->where('is_urgent', $urgent);
    }

    /** A phone number for tel: and wa.me links: 8801... */
    public static function dial(?string $phone): string
    {
        $digits = preg_replace('/\D/', '', strtr((string) $phone, array_combine(['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'], range(0, 9))));

        return preg_match('/^01\d{9}$/', $digits) ? "88$digits" : $digits;
    }
}
