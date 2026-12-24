<?php

namespace App\Support;

use App\Http\Middleware\PageLanguage;
use App\Models\Item;
use App\Models\Link;
use App\Models\Page;
use App\Models\Setting;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/** The site's settings and menu, read once per request. */
class Site
{
    private ?array $saved = null;

    private ?array $defaults = null;

    private ?Collection $links = null;

    private ?Collection $blocks = null;

    private ?bool $faq = null;

    /** @var array<string, string>|null */
    private ?array $legal = null;

    public string $design;

    public function __construct()
    {
        $design = $this->raw('design');
        $this->design = isset(config('site.designs')[$design]) ? $design : 'ko';
    }

    /** A setting in the page's language, or in the other when that is all there is. */
    public function get(string $key): ?string
    {
        return $this->isPair($key) ? Local::pick($this->own("{$key}_en"), $this->own($key)) : $this->own($key);
    }

    /** Is it written in both languages, as "key" and "key_en"? */
    public function isPair(string $key): bool
    {
        return array_key_exists(3, $this->defaults()[$key] ?? []);
    }

    /** One setting as staff left it (an emptied one stays empty), or its default. */
    public function own(string $key): ?string
    {
        if (array_key_exists($key, $this->saved())) {
            return $this->saved()[$key];
        }
        $base = Str::chopEnd($key, '_en');
        if ($base === $key || ! $this->isPair($base)) {
            return $this->defaults()[$key][2] ?? null;
        }

        // The English it came with says what the Bangla did then: not after staff have changed that.
        return $this->own($base) === $this->defaults()[$base][2] ? $this->defaults()[$base][3] : null;
    }

    private function defaults(): array
    {
        return $this->defaults ??= [...collect(config('site.settings'))->collapse(), ...collect(config('site.home'))->collapse()];
    }

    /** The name of a list or menu group from config/site.php, in the page's language. */
    public static function label(array $of): string
    {
        return Local::pick($of['en'], $of['label']);
    }

    /** The college's name in the other language, when it has one. */
    public function otherName(): ?string
    {
        $name = $this->own(Local::bangla() ? 'name_en' : 'name');

        return $name === $this->get('name') ? null : $name;
    }

    /** This page in the other language. */
    public function otherLanguage(): string
    {
        $request = request();
        if ($request->is('staff/preview/*')) {
            return $request->fullUrlWithQuery(['lang' => Local::bangla() ? 'en' : 'bn']);
        }
        if ($request->is('staff', 'staff/*')) {
            return url('/');
        }
        $path = $request->getPathInfo();
        $path = Local::bangla() ? preg_replace('~^/bn(?=/|$)~', '', $path) : PageLanguage::bangla($path);
        $query = $request->getQueryString();

        return rtrim(asset(''), '/').($path === '' ? '/' : rtrim($path, '/')).($query ? "?$query" : '');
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

    /** Settings as they would be, for this request only: a preview. */
    public function with(array $values): void
    {
        $this->saved = array_replace($this->saved(), $values);
    }

    public function image(string $key): ?string
    {
        return ($path = $this->get($key)) ? Media::url($path) : null;
    }

    /** The home page's sections in order: key => [title, show], and the title's two languages: bn, en. */
    public function sections(): array
    {
        $all = config('site.sections');
        $sections = [];
        foreach (json_decode($this->raw('sections') ?? '[]', true) ?: [] as $s) {
            if ($block = $this->blocks()[$s['key'] ?? ''] ?? null) {
                $sections[$s['key']] = self::asSection($block);
            } elseif (isset($all[$s['key'] ?? ''])) {
                [$bn, $en] = $all[$s['key']];
                $title = $s['title'] ?: $bn;
                $sections[$s['key']] = ['bn' => $title, 'en' => ($s['title_en'] ?? null) ?: ($title === $bn ? $en : null), 'show' => (bool) $s['show']];
            }
        }
        foreach ($all as $key => [$bn, $en]) {
            $sections[$key] ??= ['bn' => $bn, 'en' => $en, 'show' => true];
        }
        foreach ($this->blocks() as $key => $block) {
            $sections[$key] ??= self::asSection($block);
        }

        return array_map(fn ($s) => $s + ['title' => Local::pick($s['en'], $s['bn'])], $sections);
    }

    private static function asSection(Item $block): array
    {
        return ['bn' => (string) $block->title, 'en' => $block->title_en, 'show' => $block->is_published, 'block' => $block];
    }

    /** The sections staff made themselves: key => record. A preview puts its own in place. */
    public function blocks(): Collection
    {
        return $this->blocks ??= Item::where('type', 'block')->orderBy('id')->get()->toBase()->keyBy(fn ($b) => "block-$b->id");
    }

    /** How a section looks: layout, head, ground, gap and place, as in config/site.php. */
    public function dress(string $section): array
    {
        return collect(['look', 'head', 'ground', 'gap', 'place'])->mapWithKeys(function ($part) use ($section) {
            $value = $this->own("{$section}_$part");
            $of = $this->defaults()["{$section}_$part"]['of'] ?? null;

            return [$part => $of && ! isset($of[$value]) ? array_key_first($of) : $value];
        })->all();
    }

    /** A list of the settings, for a page. */
    public function rows(string $key): array
    {
        return Rows::show($this->defaults()[$key]['of'], $this->own($key));
    }

    /** Records staff chose for a section, by their numbers in the order they were chosen. */
    public function picks(string $key): array
    {
        return array_map(intval(...), array_filter(explode(',', (string) $this->own($key))));
    }

    /** The fees of the course: [[text, amount]]. */
    public function fees(): Collection
    {
        return collect($this->rows('fees_rows'))->map(fn ($r) => ['text' => $r['text'], 'amount' => (int) $r['amount']]);
    }

    /** What a part of the home page is called in the panel: a section, or what is not one. */
    public function part(string $key): string
    {
        return $this->sections()[$key]['title'] ?? match ($key) {
            'slider' => __('How the slides look and move'),
            'helpline' => __('Helpline'),
            'kinds' => __('Kinds of notices'),
            default => __('The large part at the top'),
        };
    }

    /** The home page's links for the classroom. */
    public function resources(): Collection
    {
        return collect($this->rows('resources_rows'))->filter(fn ($r) => filled($r['text']) && filled($r['url']));
    }

    /** What a notice may be about: the key that names it in an address => [Bangla, English]. */
    public function kinds(): array
    {
        return collect(Rows::read($this->own('notice_kinds')))->map(fn ($r) => [$r['name'] ?? null, $r['name_en'] ?? null])
            ->keyBy(fn ($r) => $r[0] ?? $r[1])->all();
    }

    /** Who answers the helpline: name, phone, whatsapp and hours of each; none when it is switched off. */
    public function helpline(): array
    {
        return $this->own('helpline_show') ? array_filter($this->rows('helpline_rows'), fn ($r) => filled($r['phone'])) : [];
    }

    /** An address staff wrote: "/notices" is this site's, in the visitor's language. */
    public static function place(?string $address): string
    {
        return str_starts_with((string) $address, '/') ? url($address) : (string) $address;
    }

    /** Menu groups with their links: [label, items => [[label, url]]]. */
    /** The groups of the menu: label, icon and items, each [label, address, ['icon', 'text']]. */
    public function menu(): array
    {
        $pages = Page::shown()->orderBy('position')->orderBy('id')->get(['slug', 'title', 'title_en', 'menu']);
        $bySlug = $pages->keyBy('slug');
        $fixed = collect(config('site.menu'))->pluck('items')->flatten();

        return collect(config('site.menu'))->map(function ($group, $key) use ($pages, $bySlug, $fixed) {
            $items = collect($group['items'])->map(fn ($name) => match (true) {
                $name === 'faq' && ! $this->hasFaq() => null,
                $name === 'gallery' => [__('Photos'), route('gallery')],
                (bool) $list = config("site.lists.$name") => [self::label($list), route('list', $list['path'])],
                (bool) $people = config("site.people.$name") => [self::label($people), route('people', $people['path'])],
                $bySlug->has($name) => [$bySlug[$name]->t('title'), route('page', $name)],
                default => null,
            })->map(fn ($item, $i) => $item ? [...$item, self::look($group['items'][$i], $key)] : null)->filter();
            $added = $pages->where('menu', $key)->whereNotIn('slug', $fixed)
                ->map(fn ($p) => [$p->t('title'), route('page', $p->slug), ['icon' => 'file', 'text' => null]]);

            return ['label' => self::label($group), 'icon' => config("site.menu_looks.$key")[0], 'items' => $items->concat($added)->values()->all()];
        })->all();
    }

    /** Its icon and the few words under it. The page "admission" has the name of its group. */
    private static function look(string $name, string $group): array
    {
        [$icon, $bn, $en] = config('site.menu_looks')[$name === $group ? "$name-page" : $name];

        return ['icon' => $icon, 'text' => Local::bangla() ? $bn : $en];
    }

    /** The privacy policy, terms and refund policy that are on the site: [slug => title]. Each waits, switched off, until it has been read. */
    public function legal(): array
    {
        return $this->legal ??= Page::shown()->whereIn('slug', ['privacy-policy', 'terms', 'refund-policy'])->orderBy('position')->get()->mapWithKeys(fn ($p) => [$p->slug => $p->t('title')])->all();
    }

    public function hasFaq(): bool
    {
        return $this->faq ??= Item::shown('faq')->exists();
    }

    public function links(bool $urgent): Collection
    {
        return ($this->links ??= Link::shown()->orderBy('id')->get())->where('is_urgent', $urgent);
    }

    /** A phone number for tel: and wa.me links: 8801... */
    public static function dial(?string $phone): string
    {
        $digits = preg_replace('/\D/', '', Local::latin($phone));

        return preg_match('/^01\d{9}$/', $digits) ? "88$digits" : $digits;
    }
}
