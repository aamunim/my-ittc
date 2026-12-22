<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Album;
use App\Models\Item;
use App\Models\Link;
use App\Models\Page;
use App\Models\Person;
use App\Support\Html;
use App\Support\Media;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use RuntimeException;

/** Lists, forms and saving for everything staff edit: items, people, albums, pages, menu links. */
class RecordController extends Controller
{
    // An address on this site or any https one.
    private const PLACE = ['nullable', 'max:500', 'regex:~^(https://\S+|/(?!/)\S*)$~'];

    // Written in Bangla and in English: "title" and "title_en". One may be left empty.
    private const PAIRS = ['title', 'name', 'label', 'category', 'author', 'note', 'body'];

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

    public function index(Request $request, string $kind): View
    {
        $spec = $this->spec($kind);
        $search = mb_substr(trim((string) $request->string('q')), 0, 80);
        $title = $spec['title'];
        $records = $this->query($kind)
            ->when($search !== '', fn ($q) => $q->whereAny([$title, "{$title}_en"], 'like', '%'.addcslashes($search, '%_\\').'%'));
        match (true) {
            $kind === 'page' => $records->orderBy('id'),
            $kind === 'news' => $records->inOrder(),
            in_array('published_on', $spec['fields']) => $records->orderByDesc('published_on')->orderByDesc('id'),
            default => $records->orderByDesc('id'),
        };

        return view('staff.records.index', [
            'kind' => $kind, 'spec' => $spec, 'search' => $search,
            'records' => $records->paginate(40)->withQueryString(),
        ]);
    }

    public function create(string $kind): View
    {
        return $this->form($kind, new ($this->spec($kind)['model']));
    }

    public function edit(string $kind, int $id): View
    {
        return $this->form($kind, $this->query($kind)->findOrFail($id));
    }

    public function store(Request $request, string $kind): RedirectResponse
    {
        $spec = $this->spec($kind);
        $record = new ($spec['model']);
        if ($spec['column']) {
            $record->{$spec['column']} = $kind;
        }
        $this->save($request, $kind, $record);
        Activity::log('যোগ করেছেন', $spec['one'].': '.$record->t($spec['title']));

        // An album is of no use before its pictures: on to those.
        return ($kind === 'album' ? redirect()->route('staff.records.edit', [$kind, $record->id]) : redirect()->route('staff.records.index', $kind))
            ->with('ok', 'সেভ হয়েছে।');
    }

    public function update(Request $request, string $kind, int $id): RedirectResponse
    {
        $spec = $this->spec($kind);
        $record = $this->query($kind)->findOrFail($id);
        $this->save($request, $kind, $record);
        Activity::log('বদলেছেন', $spec['one'].': '.$record->t($spec['title']));

        return redirect()->route('staff.records.index', $kind)->with('ok', 'সেভ হয়েছে।');
    }

    public function destroy(string $kind, int $id): RedirectResponse
    {
        $spec = $this->spec($kind);
        $record = $this->query($kind)->findOrFail($id);
        abort_if($kind === 'page' && $record->is_system, 403);
        $files = $kind === 'album' ? $record->photos->pluck('path')->all() : [$record->image, $record->photo, $record->file];
        $record->delete();
        array_map(Media::delete(...), $files);
        Activity::log('মুছেছেন', $spec['one'].': '.$record->t($spec['title']));

        return redirect()->route('staff.records.index', $kind)->with('ok', 'মোছা হয়েছে।');
    }

    /** What a kind of record is: its model, names and fields. */
    private function spec(string $kind): array
    {
        if ($list = config("site.lists.$kind")) {
            return ['model' => Item::class, 'column' => 'type', 'title' => 'title', 'label' => $list['label'], 'one' => $list['one'],
                'fields' => ['title', ...$list['fields'], 'published_on', 'is_published']];
        }
        if ($people = config("site.people.$kind")) {
            return ['model' => Person::class, 'column' => 'kind', 'title' => 'name', 'label' => $people['label'], 'one' => $people['one'],
                'fields' => ['name', ...$people['fields'], 'is_published']];
        }

        return match ($kind) {
            'album' => ['model' => Album::class, 'column' => null, 'title' => 'title', 'label' => 'ছবির গ্যালারি', 'one' => 'অ্যালবাম', 'fields' => ['title', 'held_on', 'is_published']],
            'page' => ['model' => Page::class, 'column' => null, 'title' => 'title', 'label' => 'পাতার লেখা', 'one' => 'পাতা', 'fields' => ['title', 'slug', 'menu', 'body', 'is_published']],
            'slide' => ['model' => Item::class, 'column' => 'type', 'title' => 'title', 'label' => 'হোম পেজের স্লাইড', 'one' => 'স্লাইড', 'fields' => ['title', 'category', 'image', 'link', 'is_pinned', 'published_on', 'is_published'],
                'own' => ['category' => ['ওপরের ছোট লেখা (যেমন ভর্তি)', 'text', 'nullable|string|max:40'], 'image' => ['বড় ছবি (চওড়া, অন্তত ১৬০০ পিক্সেল)', 'image', 'nullable|file|max:20480'], 'link' => ['কোথায় যাবে (https://… বা এই সাইটের /notices)', 'text', self::PLACE]]],
            'news' => ['model' => Item::class, 'column' => 'type', 'title' => 'title', 'label' => 'নতুন খবর', 'one' => 'খবর', 'fields' => ['title', 'link', 'position', 'published_on', 'ends_on', 'is_published'],
                'own' => ['title' => ['খবর (এক লাইনে)', 'text', 'required|string|max:200'], 'link' => ['কোথায় যাবে (https://… বা এই সাইটের /notices, না দিলেও চলে)', 'text', self::PLACE], 'ends_on' => ['কত তারিখ পর্যন্ত দেখাবে (ফাঁকা রাখলে সব সময়)', 'date', 'nullable|date_format:Y-m-d|after_or_equal:published_on']]],
            'link' => ['model' => Link::class, 'column' => null, 'title' => 'label', 'label' => 'জরুরি মেনু', 'one' => 'মেনু', 'fields' => ['label', 'url', 'ends_on', 'is_urgent', 'is_published']],
            default => abort(404),
        };
    }

    private function query(string $kind): Builder
    {
        $spec = $this->spec($kind);

        return $spec['model']::query()->when($spec['column'], fn ($q, $column) => $q->where($column, $kind));
    }

    /** The fields of this record's form: a page that came with the site keeps its place. */
    private function fields(string $kind, Model $record): array
    {
        $names = $this->spec($kind)['fields'];
        if ($kind === 'page' && $record->is_system) {
            $names = array_diff($names, ['slug', 'menu']);
        }

        $own = $this->spec($kind)['own'] ?? [];
        $fields = [];
        foreach ($names as $name) {
            $fields[$name] = $own[$name] ?? self::FIELDS[$name];
            if (in_array($name, self::PAIRS)) {
                $fields["{$name}_en"] = $fields[$name];
            }
        }

        return $fields;
    }

    private function form(string $kind, Model $record): View
    {
        return view('staff.records.form', [
            'kind' => $kind, 'spec' => $this->spec($kind), 'record' => $record, 'fields' => $this->fields($kind, $record),
            'categories' => $record instanceof Item ? array_map(fn ($column) => $this->query($kind)->whereNotNull($column)->distinct()->pluck($column), ['category' => 'category', 'category_en' => 'category_en']) : [],
        ]);
    }

    private function save(Request $request, string $kind, Model $record): void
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
            $rules['url'] = ['required', ...array_slice(self::PLACE, 1)];
        }
        $data = $request->validate($rules, array_fill_keys(['url.regex', 'link.regex'], 'https:// দিয়ে শুরু করুন, অথবা এই সাইটের পাতা হলে / দিয়ে।'), array_map(fn ($f) => $f[0], $fields));

        // The Bangla column of a title is never null.
        $title = $this->spec($kind)['title'];
        $data[$title] ??= '';

        $old = $fresh = [];
        try {
            foreach ($fields as $name => [, $type]) {
                if ($type === 'image' || $type === 'pdf') {
                    unset($data[$name]);
                    if ($request->hasFile($name)) {
                        $path = $request->file($name)->getRealPath();
                        $data[$name] = $fresh[] = $type === 'pdf' ? Media::pdf($path) : Media::image($path, $name === 'photo' ? 800 : 1600);
                    } elseif ($request->boolean("{$name}_remove")) {
                        $data[$name] = null;
                    }
                    if (array_key_exists($name, $data)) {
                        $old[] = $record->$name;
                    }
                } elseif ($type === 'check') {
                    $data[$name] = $request->boolean($name);
                } elseif ($type === 'rich' && array_key_exists($name, $data)) {
                    $data[$name] = Html::clean($data[$name]);
                }
            }
        } catch (RuntimeException $e) {
            array_map(Media::delete(...), $fresh);
            throw ValidationException::withMessages([$name => $e->getMessage()]);
        }
        $record->fill($data)->save();
        array_map(Media::delete(...), $old);
    }
}
