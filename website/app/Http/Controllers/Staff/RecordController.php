<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Http\Controllers\SiteController;
use App\Http\Middleware\PageLanguage;
use App\Models\Activity;
use App\Models\Draft;
use App\Models\Item;
use App\Models\Version;
use App\Support\Html;
use App\Support\Library;
use App\Support\Local;
use App\Support\Media;
use App\Support\Panel;
use App\Support\Rows;
use App\Support\Site;
use App\Support\Trash;
use App\Support\Visits;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Validator as ValidatorFacade;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use RuntimeException;

/** Lists, forms and saving for everything staff edit: items, people, albums, pages, menu links. */
class RecordController extends Controller
{
    // Written in Bangla and in English: "title" and "title_en". One may be left empty.
    private const PAIRS = ['title', 'name', 'label', 'category', 'author', 'note', 'body', 'heading', 'button_1', 'button_2', 'button_3'];

    // field => [label, type, rules]
    private const FIELDS = [
        'title' => ['শিরোনাম', 'text', 'required|string|max:200'],
        'name' => ['নাম', 'text', 'required|string|max:200'],
        'label' => ['মেনুর লেখা', 'text', 'required|string|max:60'],
        'slug' => ['ঠিকানার নাম (ইংরেজি ছোট হাতের অক্ষর, যেমন exam-form)', 'text', ''],
        'menu' => ['মেনুর কোন ভাগে থাকবে', 'menu', ''],
        'category' => ['বিষয় বা ভাগ', 'category', 'nullable|string|max:80'],
        'author' => ['লেখক বা প্রস্তুতকারী', 'text', 'nullable|string|max:200'],
        'session' => ['সেশন (যেমন ২০২৬)', 'text', 'nullable|string|max:40'],
        'rating' => ['রেটিং (১ থেকে ৫)', 'number', 'nullable|integer|min:1|max:5'],
        'note' => ['লেখা', 'area', 'nullable|string|max:2000'],
        'image' => ['ছবি', 'image', 'nullable|file|max:20480'],
        'photo' => ['ছবি', 'image', 'nullable|file|max:20480'],
        'file' => ['PDF ফাইল (২০ MB পর্যন্ত)', 'pdf', 'nullable|file|max:20480'],
        'memo' => ['স্মারক নম্বর (না দিলেও চলে)', 'text', 'nullable|string|max:80'],
        'files' => ['আরও PDF (নামানোর জন্য; সব মিলিয়ে ১০টি)', 'files', 'nullable|array|max:10'],
        'in_news' => ['হোম পেজের Latest news-এও দেখান', 'check', 'boolean'],
        'link' => ['লিংক (YouTube ভিডিও হলে এখানেই চলবে)', 'url', 'nullable|url:https|max:500'],
        'url' => ['কোথায় যাবে (https://… বা এই সাইটের /notices)', 'text', ''],
        'body' => ['লেখা', 'rich', 'nullable|string|max:400000'],
        'published_on' => ['তারিখ (পরের তারিখ দিলে সেদিন দেখাবে)', 'date', 'required|date_format:Y-m-d'],
        'held_on' => ['তারিখ', 'date', 'nullable|date_format:Y-m-d'],
        'ends_on' => ['কত তারিখ পর্যন্ত দেখাবে (ফাঁকা রাখলে সব সময়)', 'date', 'nullable|date_format:Y-m-d'],
        'position' => ['ক্রম (১ দিলে সবার আগে; ফাঁকা রাখলে তারিখ অনুযায়ী)', 'number', 'nullable|integer|min:1|max:999'],
        'is_urgent' => ['জরুরি', 'check', 'boolean'],
        'is_pinned' => ['সবার ওপরে রাখুন', 'check', 'boolean'],
        'is_published' => ['সাইটে দেখান', 'check', 'boolean'],
    ];

    public function index(Request $request, string $kind): View|RedirectResponse
    {
        $spec = Panel::spec($kind);
        $search = mb_substr(trim((string) $request->string('q')), 0, 80);
        $shows = [
            '' => [__('All'), fn ($q) => $q],
            'off' => [__('Not on the site'), fn ($q) => $q->where('is_published', false)],
            ...(in_array('ends_on', $spec['fields']) && $spec['model'] === Item::class ? [
                'live' => [__('On the site'), fn ($q) => $q->inState('live')],
                'waiting' => [__('Its day has not come'), fn ($q) => $q->inState('waiting')],
                'ended' => [__('Past'), fn ($q) => $q->inState('ended')],
            ] : []),
            'en' => [__('No English'), fn ($q) => Panel::withoutEnglish($q, $spec)],
        ];
        $show = isset($shows[(string) $request->string('show')]) ? (string) $request->string('show') : '';

        $records = $shows[$show][1](Panel::query($kind))->when($search !== '', fn ($q) => Panel::like($q, [$spec['title'], "{$spec['title']}_en"], $search))
            ->when($kind === 'album', fn ($q) => $q->with('cover')->withCount('photos'));
        match (true) {
            $kind === 'page' => $records->orderBy('id'),
            $kind === 'news' => $records->inOrder(),
            $kind === 'slide' => $records->inTurn(),
            // As they stand on the site.
            $kind === 'faq' => $records->orderByDesc('is_pinned')->orderBy('id'),
            in_array('published_on', $spec['fields']) => $records->orderByDesc('published_on')->orderByDesc('id'),
            default => $records->orderByDesc('id'),
        };
        $records = $records->paginate(40)->withQueryString();
        if ($records->isEmpty() && $records->currentPage() > 1) {
            return redirect($records->url($records->lastPage()));
        }
        // Where saving a record comes back to.
        $request->session()->put("list.$kind", $request->fullUrl());

        return view('staff.records.index', [
            'kind' => $kind, 'spec' => $spec, 'search' => $search, 'show' => $show, 'records' => $records,
            'reads' => $kind === 'notice' ? Visits::of($records->map(fn ($r) => "/notices/$r->id")->all()) : collect(),
            'shows' => array_map(fn ($s) => [$s[0], $s[1](Panel::query($kind))->count()], $shows),
        ]);
    }

    public function create(string $kind): View
    {
        return $this->form($kind, (new (Panel::spec($kind)['model']))->fill(Panel::spec($kind)['new'] ?? []));
    }

    public function edit(string $kind, int $id): View
    {
        return $this->form($kind, Panel::query($kind)->findOrFail($id));
    }

    public function store(Request $request, string $kind): RedirectResponse
    {
        $spec = Panel::spec($kind);
        $record = new ($spec['model']);
        if ($spec['column']) {
            $record->{$spec['column']} = $kind;
        }
        $this->save($request, $kind, $record);
        Activity::log('added', $spec['one'].': '.$record->t($spec['title']));
        if ($kind === 'block') {
            return redirect()->route('staff.home')->with('ok', __('Saved. The new section is the last one: drag it to its place and save the page.'));
        }

        // An album is of no use before its pictures: on to those.
        return ($kind === 'album' ? redirect()->route('staff.records.edit', [$kind, $record->id]) : redirect()->route('staff.records.index', $kind))
            ->with('ok', __('Saved.'));
    }

    public function update(Request $request, string $kind, int $id): RedirectResponse
    {
        $spec = Panel::spec($kind);
        $record = Panel::query($kind)->findOrFail($id);
        $this->save($request, $kind, $record);
        Activity::log('changed', $spec['one'].': '.$record->t($spec['title']));

        return redirect($request->session()->get("list.$kind") ?? ($kind === 'block' ? route('staff.home') : route('staff.records.index', $kind)))->with('ok', __('Saved.'));
    }

    /** The record's own page, or a slide or section on the home page, with what is in the form, before it is saved. */
    public function preview(Request $request, string $kind): View
    {
        abort_unless($kind === 'slide' || in_array('body', Panel::spec($kind)['fields']), 404);
        $record = $request->query('id') ? Panel::query($kind)->findOrFail((int) $request->query('id')) : new (Panel::spec($kind)['model']);
        $fields = $this->fields($kind, $record);
        // A mistake in one field does not keep the others from being seen.
        foreach ($this->validator($request, $kind, $record)->valid() as $name => $value) {
            if (isset($fields[$name]) && ! in_array($fields[$name][1], ['image', 'pdf', 'files', 'topic'])) {
                $record->$name = match ($fields[$name][1]) {
                    'rich' => Html::clean($value), 'rows' => Rows::clean($fields[$name]['of'], $value), default => $value,
                };
            }
        }
        foreach ($fields as $name => [, $type]) {
            if (in_array($type, ['image', 'pdf']) && (($pick = Library::picked($request, $name, $type)) || $request->boolean("{$name}_remove"))) {
                $record->$name = $pick;
            }
        }
        if (($fields['category'][1] ?? null) === 'topic') {
            $this->topic($request, $record);
        }
        PageLanguage::set($request->query('lang') === 'bn');
        if ($spec = Panel::spec($kind)['column']) {
            $record->$spec = $kind;
        }
        if (in_array($kind, ['slide', 'block'])) {
            $record->type = $kind;
            $site = app(Site::class);
            // The designs that show them: the Gold one, and for a section of their own the Black one too.
            $site->design = $kind === 'block' && $site->design === 'gha' ? 'gha' : 'ga';
            if ($kind === 'block') {
                // Seen now, whatever its switch and dates say.
                $site->blocks()->put('block-'.($record->id ?? 'new'), $record->forceFill(['is_published' => true, 'published_on' => today(), 'ends_on' => null]));
            }

            return SiteController::homeView($kind === 'slide' ? $record : null)->with('preview', $site->design);
        }

        return ($kind === 'page' ? view('page', ['page' => $record]) : SiteController::itemView($record))
            ->with('preview', app(Site::class)->design);
    }

    /** Puts back the texts of an earlier version. */
    public function restore(string $kind, int $id, Version $version): RedirectResponse
    {
        $spec = Panel::spec($kind);
        $record = Panel::query($kind)->findOrFail($id);
        abort_unless($version->subject === "$kind-$id", 404);
        $this->saveTexts($kind, $record->forceFill(array_intersect_key($version->data, $this->texts($kind, $record))));
        Draft::drop("$kind-$id");
        Activity::log('brought back an earlier text of', $spec['one'].': '.$record->t($spec['title']));

        return back()->with('ok', __('The earlier text is back.'));
    }

    public function destroy(string $kind, int $id): RedirectResponse
    {
        $spec = Panel::spec($kind);
        $record = Panel::query($kind)->findOrFail($id);
        abort_if($kind === 'page' && $record->is_system, 403);
        $record->delete();
        Activity::log('moved to trash', $spec['one'].': '.$record->t($spec['title']));

        return redirect()->route('staff.records.index', $kind)->with('ok', __('Moved to the trash.'))->with('undo', [Trash::name($kind, $record)]);
    }

    /** Puts the ticked records on the site, takes them off it, or puts them in the trash. One switch of the list comes here too. */
    public function bulk(Request $request, string $kind): RedirectResponse|JsonResponse
    {
        $spec = Panel::spec($kind);
        $data = $request->validate(['do' => 'required|in:on,off,delete', 'ids' => 'required|array|max:100', 'ids.*' => 'integer'], [], ['ids' => __('Select')]);
        $records = Panel::query($kind)->whereKey($data['ids'])->get();
        $kept = 0;
        if ($data['do'] === 'delete') {
            // The pages that came with the site stay.
            [$own, $records] = $records->partition(fn ($r) => $kind === 'page' && $r->is_system);
            $kept = $own->count();
            $records->each->delete();
        } else {
            $records->each->update(['is_published' => $data['do'] === 'on']);
        }

        [$done, $did] = ['on' => [__('Now on the site'), 'put on the site'], 'off' => [__('Taken off the site'), 'took off the site'], 'delete' => [__('Moved to the trash'), 'moved to trash']][$data['do']];
        $count = trans_choice(':records item|:records items', $records->count(), ['records' => Local::digits($records->count())]);
        $stop = Local::bangla() ? '।' : '.';
        if ($records->isNotEmpty()) {
            Activity::log($did, $spec['one'].': '.($records->count() === 1 ? $records->first()->t($spec['title']) : $count));
        }
        if ($request->expectsJson()) {
            abort_if($records->isEmpty(), 404);

            return response()->json(['message' => $done.$stop]);
        }

        return back()->with($records->isEmpty() ? 'notice' : 'ok', trim(($records->isEmpty() ? '' : (Local::bangla() ? "$count " : "$count: ").$done.$stop.' ').($kept ? __(':kept of the site\'s own pages cannot be deleted, only switched off.', ['kept' => Local::digits($kept)]) : ($records->isEmpty() ? __('These were already deleted.') : ''))))
            ->with('undo', $data['do'] === 'delete' ? $records->map(fn ($r) => Trash::name($kind, $r))->values()->all() : null);
    }

    /** The fields of this record's form: a page that came with the site keeps its place. */
    public function fields(string $kind, Model $record): array
    {
        $names = Panel::spec($kind)['fields'];
        if ($kind === 'page' && $record->is_system) {
            $names = array_diff($names, ['slug', 'menu']);
        }

        $own = Panel::spec($kind)['own'] ?? [];
        $fields = [];
        foreach ($names as $name) {
            $fields[$name] = $own[$name] ?? self::FIELDS[$name];
            if (in_array($name, self::PAIRS) && $fields[$name][1] !== 'topic') {
                $fields["{$name}_en"] = $fields[$name];
            }
        }

        return Panel::named($fields);
    }

    private function form(string $kind, Model $record): View
    {
        $subject = $kind.'-'.($record->id ?? 'new');

        return view('staff.records.form', [
            'subject' => $subject, 'draft' => Draft::open($subject), 'versions' => $record->exists ? Version::of($subject) : collect(),
            'kind' => $kind, 'spec' => Panel::spec($kind), 'record' => $record, 'fields' => $this->fields($kind, $record),
            'topics' => $kind === 'notice' ? $this->topics($record) : [],
            'categories' => $record instanceof Item ? array_map(fn ($column) => Panel::query($kind)->whereNotNull($column)->distinct()->pluck($column), ['category' => 'category', 'category_en' => 'category_en']) : [],
        ]);
    }

    /** What may be written in a record's form. */
    private function validator(Request $request, string $kind, Model $record): Validator
    {
        $fields = $this->fields($kind, $record);
        $rules = array_map(fn ($f) => $f[2], $fields);
        // A title in either language is enough.
        foreach ($rules as $name => $rule) {
            if (is_string($rule) && isset($rules["{$name}_en"]) && str_starts_with($rule, 'required|')) {
                $rules[$name] = str_replace('required|', "required_without:{$name}_en|nullable|", $rule);
                $rules["{$name}_en"] = str_replace('required|', 'nullable|', $rule);
            }
        }
        if (isset($rules['slug'])) {
            // Not an address the site already uses for something else.
            $taken = collect(Route::getRoutes())->map(fn ($r) => explode('/', $r->uri())[0])
                ->concat(array_column(config('site.lists'), 'path'))->concat(array_column(config('site.people'), 'path'))
                ->push('storage', 'css', 'js', 'img', 'fonts', 'vendor')->all();
            $rules['slug'] = ['required', 'max:60', 'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/', Rule::notIn($taken), Rule::unique('pages')->ignore($record->id)];
            $rules['menu'] = ['nullable', Rule::in(array_keys(config('site.menu')))];
        }
        if (isset($rules['url'])) {
            $rules['url'] = ['required', ...array_slice(Panel::PLACE, 1)];
        }

        if (isset($rules['files'])) {
            $rules['files.*'] = 'file|max:20480';
        }

        return ValidatorFacade::make($request->all(), $rules, array_fill_keys(['url.regex', 'link.regex', 'button_1_url.regex', 'button_2_url.regex', 'button_3_url.regex'], __('Begin with https://, or with / for a page of this site.'))
            + ['slug.unique' => __('There is already a page at this address. If it is not in the list, look in the trash: bring it back or delete it for good there.')], array_map(fn ($f) => $f[0], $fields));
    }

    private function save(Request $request, string $kind, Model $record): void
    {
        $fields = $this->fields($kind, $record);
        $data = $this->validator($request, $kind, $record)->validate();
        $new = ! $record->exists;

        // The Bangla column of a title is never null.
        $title = Panel::spec($kind)['title'];
        $data[$title] ??= '';

        $old = $fresh = [];
        try {
            foreach ($fields as $name => [, $type]) {
                if ($type === 'image' || $type === 'pdf') {
                    unset($data[$name]);
                    if ($request->hasFile($name)) {
                        $data[$name] = $fresh[] = Library::add($request->file($name), $type === 'pdf', $name === 'photo' ? 800 : 1600);
                    } elseif ($pick = Library::picked($request, $name, $type)) {
                        $data[$name] = $pick;
                    } elseif ($request->boolean("{$name}_remove")) {
                        $data[$name] = null;
                    }
                    if (array_key_exists($name, $data)) {
                        $old[] = $record->$name;
                    }
                } elseif ($type === 'files') {
                    $data[$name] = $this->papers($request, $name, $record->$name ?? [], $old, $fresh);
                } elseif ($type === 'topic') {
                    unset($data[$name]);
                    $this->topic($request, $record);
                } elseif ($type === 'check') {
                    $data[$name] = $request->boolean($name);
                } elseif ($type === 'rich' && array_key_exists($name, $data)) {
                    $data[$name] = Html::clean($data[$name]);
                } elseif ($type === 'rows' && array_key_exists($name, $data)) {
                    $data[$name] = Rows::clean($fields[$name]['of'], $data[$name]);
                }
            }
        } catch (RuntimeException $e) {
            array_map(Media::delete(...), $fresh);
            throw ValidationException::withMessages([$name => $e->getMessage()]);
        }
        $this->saveTexts($kind, $record->fill($data));
        array_map(Media::delete(...), $old);
        Draft::drop($new ? "$kind-new" : "$kind-$record->id");
    }

    /** What a notice may be about; the one it has now stays, though its name is gone from the list. */
    public function topics(Model $record): array
    {
        $all = app(Site::class)->kinds();
        $now = $record->categoryKey();

        return $now === null || isset($all[$now]) ? $all : $all + [$now => [$record->category, $record->category_en]];
    }

    private function topic(Request $request, Model $record): void
    {
        [$record->category, $record->category_en] = $this->topics($record)[(string) $request->string('category')] ?? [null, null];
    }

    /**
     * The further PDFs of a record: those it had, named anew or taken away, then the new ones.
     *
     * @param  list<string>  $gone  takes the files that go
     * @param  list<string>  $come  takes the files that came
     * @return ?list<array{path: string, name: string}>
     */
    private function papers(Request $request, string $name, array $had, array &$gone, array &$come): ?array
    {
        $kept = [];
        $said = (array) $request->input("{$name}_was");
        foreach ($had as $paper) {
            $of = (array) ($said[basename($paper['path'], '.pdf')] ?? []);
            if (! empty($of['drop'])) {
                $gone[] = $paper['path'];

                continue;
            }
            $kept[] = ['path' => $paper['path'], 'name' => mb_substr(trim(is_string($of['name'] ?? null) ? $of['name'] : ''), 0, 120) ?: $paper['name']];
        }
        $new = $request->file($name) ?? [];
        if (count($kept) + count($new) > 10) {
            throw ValidationException::withMessages([$name => __('At most :n files.', ['n' => Local::digits(10)])]);
        }
        foreach ($new as $file) {
            $kept[] = ['path' => $come[] = Library::add($file, true), 'name' => mb_substr($file->getClientOriginalName(), 0, 120)];
        }

        return $kept ?: null;
    }

    /** Saves the record, and its texts from before when they change. */
    private function saveTexts(string $kind, Model $record): void
    {
        $texts = $this->texts($kind, $record);
        $before = array_map(fn ($name) => $record->getRawOriginal($name), array_combine(array_keys($texts), array_keys($texts)));
        $changed = $record->exists ? array_filter(array_intersect_key($texts, $record->getDirty()), fn ($name) => (string) $before[$name] !== (string) $record->$name, ARRAY_FILTER_USE_KEY) : [];
        $record->save();
        Version::keep("$kind-$record->id", $before, $changed);
    }

    /** The fields earlier versions hold: name => label. Files are not kept, and an address or a switch is no text. */
    private function texts(string $kind, Model $record): array
    {
        $fields = array_filter($this->fields($kind, $record), fn ($f, $name) => ! in_array($f[1], ['image', 'pdf', 'files', 'topic', 'check', 'menu', 'choice', 'range']) && $name !== 'slug', ARRAY_FILTER_USE_BOTH);

        return collect($fields)->map(fn ($f, $name) => $f[0].(str_ends_with($name, '_en') ? ' '.__('(English)') : ''))->all();
    }
}
