<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Album;
use App\Models\Draft;
use App\Models\Item;
use App\Models\Link;
use App\Models\Message;
use App\Models\Person;
use App\Models\Photo;
use App\Support\LinkCheck;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Site;
use App\Support\Visits;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\View\View;

/** The panel's first page, with what waits to be done, and the search over everything in it. */
class StartController extends Controller
{
    public function show(LinkCheck $links): View
    {
        return view('staff.dashboard', ['todo' => $this->todo($links), 'visitors' => Visits::days(7), 'days' => 7, 'change' => Visits::change(7), 'pages' => Visits::pages(7, 3), 'activities' => Activity::latest('id')->limit(6)->get()]);
    }

    /** What waits for someone: [icon, colour, title, note, button, address]. */
    private function todo(LinkCheck $links): Collection
    {
        $todo = collect();
        $n = fn (int $count) => Local::digits($count).'টা';

        foreach (Draft::mine()->latest('updated_at')->limit(3)->get(['subject', 'updated_at']) as $draft) {
            if ($place = Draft::place($draft->subject)) {
                $todo[] = ['text', '', $place[0], 'আপনার সেভ না করা খসড়া, '.Local::shortDate($draft->updated_at).' তারিখের', 'শেষ করুন', $place[1]];
            }
        }

        $waiting = Message::whereNull('answered_at');
        if ($count = $waiting->count()) {
            $todo[] = ['mail', 'late', $n($count).' বার্তার উত্তর বাকি', 'সবচেয়ে পুরোনোটা '.Local::date($waiting->oldest('id')->first()->created_at).' তারিখের', 'উত্তর দিন', route('staff.messages', ['show' => 'waiting'])];
        }
        if ($count = Person::where('kind', 'review')->where('is_published', false)->count()) {
            $todo[] = ['star', '', $n($count).' রিভিউ সাইটে নেই', 'নাম আর রেটিং দেখে চালু করুন', 'দেখে চালু করুন', route('staff.records.index', ['review', 'show' => 'off'])];
        }

        if ($broken = $links->last()['broken'] ?? []) {
            $todo[] = ['link', 'late', $n(count($broken)).' লিংক বা ফাইল খুলছে না', $broken[0][2].(count($broken) > 1 ? ' আর অন্য জায়গায়' : ''), 'দেখুন', route('staff.health')];
        }

        $soon = fn ($query) => $query->where('is_published', true)->whereDate('ends_on', '>=', today())->whereDate('ends_on', '<=', today()->addDays(3))->orderBy('ends_on')->limit(3)->get();
        foreach (['news' => $soon(Item::where('type', 'news')), 'link' => $soon(Link::query())] as $kind => $ending) {
            foreach ($ending as $record) {
                $days = (int) today()->diffInDays($record->ends_on);
                $spec = Panel::spec($kind);
                $todo[] = ['calendar', 'sun', $record->t($spec['title']), $spec['label'].' থেকে '.($days ? Local::digits($days).' দিন পরে' : 'আজ রাতে').' সরে যাবে', 'সময় বাড়ান', route('staff.records.edit', [$kind, $record->id])];
            }
        }

        $empty = Album::where('is_published', true)->doesntHave('photos')->latest('id')->get();
        if ($empty->isNotEmpty()) {
            $todo[] = ['picture', 'sun', $n($empty->count()).' অ্যালবামে ছবি নেই', 'ছবি না দিলে অ্যালবাম সাইটে দেখায় না: '.$empty->take(3)->map->t('title')->join(', '), 'ছবি দিন', route('staff.records.edit', ['album', $empty[0]->id])];
        }

        $lacking = collect(Panel::kinds())->mapWithKeys(fn ($kind) => [$kind => Panel::withoutEnglish(Panel::query($kind), Panel::spec($kind))->count()])->filter()->sortDesc();
        if ($lacking->isNotEmpty()) {
            $todo[] = ['language', 'sun', $n($lacking->sum()).' জিনিসে ইংরেজি লেখা নেই', 'সাইট ইংরেজিতে খোলে, এগুলো সেখানে বাংলায় দেখায়: '.$lacking->map(fn ($count, $kind) => Panel::spec($kind)['label'].' '.Local::digits($count))->take(4)->join(', '),
                'ঠিক করুন', route('staff.records.index', [$lacking->keys()[0], 'show' => 'en'])];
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
            ->map(fn ($kind) => ['plus', 'নতুন '.Panel::spec($kind)['one'], 'যোগ করুন', route('staff.records.create', $kind)]);

        return $new->concat(collect(Panel::menu())->filter()->flatMap(fn ($m) => is_array($m[2])
            ? array_map(fn ($link) => [$m[0], $link[0], $m[1], $link[1]], $m[2])
            : [[$m[0], $m[1], 'পাতা', $m[2]]]));
    }

    private function settings(Site $site, string $words): Collection
    {
        $fields = fn ($fields, $of, $url) => collect($fields)
            ->filter(fn ($f, $key) => $this->has($f[0], $words) || ($f[1] !== 'image' && ($this->has((string) $site->own($key), $words) || ($site->isPair($key) && $this->has((string) $site->own("{$key}_en"), $words)))))
            ->map(fn ($f, $key) => ['tune', $f[0], $of, "$url#f-$key"])->values();

        return $fields(collect(config('site.settings'))->collapse(), 'সেটিং', route('staff.settings'))
            ->concat(collect(config('site.home'))->flatMap(fn ($f, $section) => $fields($f, 'হোম পেজ: '.($site->sections()[$section]['bn'] ?? 'ওপরের বড় অংশ'), route('staff.section', $section))))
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
                ->map(fn ($p) => ['picture', $p->t('caption'), 'ছবি', route('staff.records.edit', ['album', $p->album_id])]))
            ->concat(Panel::like(Message::query(), ['name', 'contact', 'body', 'note'], $words)->latest('id')->limit(5)->get()
                ->map(fn ($m) => ['mail', $m->name, 'বার্তা', route('staff.message', $m)]));
    }

    private function has(string $text, string $words): bool
    {
        return mb_stripos(Panel::spellings($text)[0], Panel::spellings($words)[0]) !== false;
    }
}
