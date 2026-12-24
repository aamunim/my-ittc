<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Album;
use App\Models\AppCrash;
use App\Models\Draft;
use App\Models\Item;
use App\Models\Link;
use App\Models\Message;
use App\Models\Person;
use App\Models\Photo;
use App\Support\Hosting;
use App\Support\LinkCheck;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Site;
use App\Support\Usage;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\View\View;

/** The panel's first page, with what waits to be done, and the search over everything in it. */
class StartController extends Controller
{
    public function show(LinkCheck $links): View
    {
        return view('staff.dashboard', ['todo' => $this->todo($links), 'visitors' => Usage::days(7), 'days' => 7, 'change' => Usage::change(7), 'pages' => Usage::pages(7, 3, 'web'), 'activities' => Activity::latest('id')->limit(6)->get()]);
    }

    /** What waits for someone: [icon, colour, title, note, button, address]. */
    private function todo(LinkCheck $links): Collection
    {
        $todo = collect();
        $n = fn (int $count) => Local::bangla() ? Local::digits($count).'টা' : (string) $count;

        foreach (Draft::mine()->latest('updated_at')->limit(3)->get(['subject', 'updated_at']) as $draft) {
            if ($place = Draft::place($draft->subject)) {
                $todo[] = ['text', '', $place[0], __('Your unsaved draft of :updatedat', ['updatedat' => Local::shortDate($draft->updated_at)]), __('Finish it'), $place[1]];
            }
        }

        $waiting = Message::whereNull('answered_at');
        if ($count = $waiting->count()) {
            $todo[] = ['mail', 'late', __('Messages waiting for an answer: :count', ['count' => $n($count)]), __('The oldest is from :createdat', ['createdat' => Local::date($waiting->oldest('id')->first()->created_at)]), __('Answer'), route('staff.messages', ['show' => 'waiting'])];
        }
        if ($count = Person::where('kind', 'review')->where('is_published', false)->count()) {
            $todo[] = ['star', '', __('Reviews not on the site: :count', ['count' => $n($count)]), __('Check the name and rating, then switch on'), __('Check and switch on'), route('staff.records.index', ['review', 'show' => 'off'])];
        }

        if ($broken = $links->last()['broken'] ?? []) {
            $todo[] = ['link', 'late', __('Links or files that do not open: :broken', ['broken' => $n(count($broken))]), $broken[0][2].(count($broken) > 1 ? ' '.__('and elsewhere') : ''), __('Watch'), route('staff.health')];
        }

        if (($room = Hosting::room()) && $room->percent >= Hosting::FULL) {
            $todo[] = ['folder', 'late', __('The hosting is nearly full: :n%', ['n' => Local::digits($room->percent)]), Hosting::words($room), __('See what is large'), route('staff.lms.space')];
        }

        if ($crashed = AppCrash::where('updated_at', '>', now()->subDays(7))->count()) {
            $todo[] = ['phone', 'late', __('Crashes of the MY ITTC app to look at: :n', ['n' => Local::digits($crashed)]), __('In the last 7 days'), __('Watch'), route('staff.health').'#app'];
        }

        $soon = fn ($query) => $query->where('is_published', true)->whereDate('ends_on', '>=', today())->whereDate('ends_on', '<=', today()->addDays(3))->orderBy('ends_on')->limit(3)->get();
        foreach (['news' => $soon(Item::where('type', 'news')), 'link' => $soon(Link::query())] as $kind => $ending) {
            foreach ($ending as $record) {
                $days = (int) today()->diffInDays($record->ends_on);
                $spec = Panel::spec($kind);
                $todo[] = ['calendar', 'sun', $record->t($spec['title']), __(':label leaves :tonight', ['label' => $spec['label'], 'tonight' => $days ? trans_choice('in :days day|in :days days', $days, ['days' => Local::digits($days)]) : __('Tonight')]), __('Give it more time'), route('staff.records.edit', [$kind, $record->id])];
            }
        }

        $empty = Album::where('is_published', true)->doesntHave('photos')->latest('id')->get();
        if ($empty->isNotEmpty()) {
            $todo[] = ['picture', 'sun', __('Albums without photos: :empty', ['empty' => $n($empty->count())]), __('An album without photos is not on the site: :title', ['title' => $empty->take(3)->map->t('title')->join(', ')]), __('Add photos'), route('staff.records.edit', ['album', $empty[0]->id])];
        }

        $lacking = collect(Panel::kinds())->mapWithKeys(fn ($kind) => [$kind => Panel::withoutEnglish(Panel::query($kind), Panel::spec($kind))->count()])->filter()->sortDesc();
        if ($lacking->isNotEmpty()) {
            $todo[] = ['language', 'sun', __('Without an English text: :lacking', ['lacking' => $n($lacking->sum())]), __('The site opens in English, and these show in Bangla there: :count', ['count' => $lacking->map(fn ($count, $kind) => Panel::spec($kind)['label'].' '.Local::digits($count))->take(4)->join(', ')]),
                __('Fix'), route('staff.records.index', [$lacking->keys()[0], 'show' => 'en'])];
        }

        return $todo;
    }

    /** Pages of the panel, settings, records, captions and messages with the words in them. */
    public function search(Request $request, Site $site): View
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $found = $words === '' ? $this->pages() : $this->pages()->filter(fn ($f) => $this->has($f[1], $words))
            ->concat($this->settings($site, $words))->concat($this->records($words))->take(30);

        return view($request->ajax() ? 'staff.found' : 'staff.search', ['found' => $found, 'words' => $words]);
    }

    /** [icon, title, what it is, address] */
    private function pages(): Collection
    {
        $new = collect(['notice', 'review', 'trainee', 'news', 'blog', 'album'])
            ->map(fn ($kind) => ['plus', __('New: :one', ['one' => Panel::spec($kind)['one']]), __('Add'), route('staff.records.create', $kind)]);

        return $new->concat(collect(Panel::menu())->filter()->flatMap(fn ($m) => is_array($m[2])
            ? array_map(fn ($link) => [$m[0], $link[0], $m[1], $link[1]], $m[2])
            : [[$m[0], $m[1], __('Page'), $m[2]]]));
    }

    private function settings(Site $site, string $words): Collection
    {
        $fields = fn ($fields, $of, $url) => collect(Panel::named($fields))
            ->filter(fn ($f, $key) => $this->has($f[0], $words) || ($f[1] !== 'image' && ($this->has((string) $site->own($key), $words) || ($site->isPair($key) && $this->has((string) $site->own("{$key}_en"), $words)))))
            ->map(fn ($f, $key) => ['tune', $f[0], $of, "$url#f-$key"])->values();

        return $fields(collect(config('site.settings'))->collapse(), __('Settings'), route('staff.settings'))
            ->concat(collect(config('site.home'))->flatMap(fn ($f, $section) => $fields($f, __('Home page: :the', ['the' => $site->part($section)]), route('staff.section', $section))))
            ->take(8);
    }

    private function records(string $words): Collection
    {
        $found = collect(Panel::kinds())->flatMap(function ($kind) use ($words) {
            $spec = Panel::spec($kind);

            return Panel::like(Panel::query($kind), [$spec['title'], "{$spec['title']}_en"], $words)->latest('id')->limit(5)->get()
                ->map(fn ($r) => [Panel::icon($kind), $r->t($spec['title']), $spec['one'], route('staff.records.edit', [$kind, $r->id])]);
        });

        return $found
            ->concat(Panel::like(Photo::query(), ['caption', 'caption_en'], $words)->latest('id')->limit(5)->get()
                ->map(fn ($p) => ['picture', $p->t('caption'), __('Photo'), route('staff.records.edit', ['album', $p->album_id])]))
            ->concat(Panel::like(Message::query(), ['name', 'contact', 'body', 'note'], $words)->latest('id')->limit(5)->get()
                ->map(fn ($m) => ['mail', $m->name, __('Messages'), route('staff.message', $m)]));
    }

    private function has(string $text, string $words): bool
    {
        return mb_stripos(Panel::spellings($text)[0], Panel::spellings($words)[0]) !== false;
    }
}
