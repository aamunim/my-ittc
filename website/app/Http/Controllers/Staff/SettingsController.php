<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Http\Controllers\SiteController;
use App\Http\Middleware\PageLanguage;
use App\Models\Activity;
use App\Models\Draft;
use App\Models\Version;
use App\Support\Library;
use App\Support\Media;
use App\Support\Panel;
use App\Support\Rows;
use App\Support\Site;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use RuntimeException;

class SettingsController extends Controller
{
    public function __construct(private Site $site) {}

    public function design(): View
    {
        return view('staff.design');
    }

    public function saveDesign(Request $request): RedirectResponse
    {
        $design = $request->validate(['design' => ['required', Rule::in(array_keys(config('site.designs')))]])['design'];
        $this->site->save('design', $design);
        Activity::log('changed the design', __(config("site.designs.$design.name")));

        return back()->with('ok', __(':design is now in use.', ['design' => __(config("site.designs.$design.name"))]));
    }

    /** The home page in a design, before visitors see it. */
    public function preview(Request $request, string $design): View
    {
        abort_unless(isset(config('site.designs')[$design]), 404);
        $this->site->design = $design;
        PageLanguage::set($request->query('lang') === 'bn');

        return SiteController::homeView()->with('preview', $design);
    }

    /** The home page: its sections' order, and which of them show. */
    public function home(): View
    {
        return view('staff.home', ['sections' => $this->site->sections()]);
    }

    public function saveHome(Request $request): RedirectResponse
    {
        $this->site->save('sections', $this->arranged($request));
        $this->site->blocks()->filter->isDirty()->each->save();
        Activity::log('arranged', __('Home page'));

        return back()->with('ok', __('The home page is saved.'));
    }

    public function previewHome(Request $request): View
    {
        $this->site->with(['sections' => $this->arranged($request)]);

        return $this->preview($request, $this->site->design);
    }

    /** One section, or the top of the page ("hero"): its name, texts, pictures and numbers. */
    public function section(string $section): View
    {
        return view('staff.section', [
            'section' => $section, 'fields' => Panel::named(config("site.home.$section")),
            'of' => $this->site->sections()[$section] ?? null,
            ...$this->kept("section-$section"),
        ]);
    }

    public function saveSection(Request $request, string $section): RedirectResponse
    {
        $renamed = $this->renamed($request, $section);
        $before = $this->texts("section-$section");
        $changed = $this->store($request, config("site.home.$section"));
        if ($renamed && $renamed !== $this->named()) {
            $this->site->save('sections', $renamed);
            array_unshift($changed, __('Title'));
        }
        $this->keep("section-$section", $before);
        $name = $this->site->part($section);
        if ($changed) {
            Activity::log('changed the home page', "$name: ".implode(', ', $changed));
        }

        return back()->with('ok', $changed ? __('":name" is saved.', ['name' => $name]) : __('Nothing was changed.'));
    }

    public function previewSection(Request $request, string $section): View
    {
        [$images, $fields] = $this->checked($request, config("site.home.$section"))->partition(fn ($f) => $f[1] === 'image');
        $this->site->with($images->map(fn ($f, $key) => Library::picked($request, $key, 'image'))->filter()->all() + $request->only($fields->keys()->all()) + array_filter(['sections' => $this->renamed($request, $section)]));

        return $this->preview($request, $this->site->design);
    }

    /** The sections as the form puts them, to be saved. */
    private function arranged(Request $request): string
    {
        $data = $request->validate([
            'sections' => 'required|array',
            'sections.*.position' => 'required|integer|min:1|max:99',
        ])['sections'];
        $sections = collect($this->site->sections())
            ->map(fn ($s, $key) => ['show' => $request->boolean("sections.$key.show")] + $s)
            ->sortBy(fn ($s, $key) => (int) ($data[$key]['position'] ?? 99));
        // A section of staff's own keeps its switch itself; saved only with the page.
        foreach ($this->site->blocks() as $key => $block) {
            if (isset($data[$key])) {
                $block->is_published = $request->boolean("sections.$key.show");
            }
        }

        return $this->named($sections->all());
    }

    /** The sections with this one's name from the form; null for the top, which has none. */
    private function renamed(Request $request, string $section): ?string
    {
        $sections = $this->site->sections();
        if (! isset($sections[$section])) {
            return null;
        }
        $request->validate(['section_title' => 'nullable|string|max:80', 'section_title_en' => 'nullable|string|max:80'], [], ['section_title' => __('Title'), 'section_title_en' => __('Title (English)')]);
        $sections[$section]['bn'] = trim((string) $request->input('section_title')) ?: config("site.sections.$section.0");
        $sections[$section]['en'] = trim((string) $request->input('section_title_en'));

        return $this->named($sections);
    }

    private function named(?array $sections = null): string
    {
        return collect($sections ?? $this->site->sections())
            ->map(fn ($s, $key) => ['key' => $key, 'title' => $s['bn'], 'title_en' => (string) $s['en'], 'show' => $s['show']])
            ->values()->toJson(JSON_UNESCAPED_UNICODE);
    }

    public function settings(): View
    {
        return view('staff.settings', ['groups' => array_map(Panel::named(...), config('site.settings'))] + $this->kept('settings'));
    }

    public function saveSettings(Request $request): RedirectResponse
    {
        $before = $this->texts('settings');
        $changed = $this->store($request, $this->fieldsOf('settings'));
        $this->keep('settings', $before);
        if ($changed) {
            Activity::log('changed settings', implode(', ', $changed));
        }

        return back()->with('ok', $changed ? __('The settings are saved.') : __('Nothing was changed.'));
    }

    /** Puts back the settings of an earlier version. */
    public function restore(Version $version): RedirectResponse
    {
        $subject = $version->subject;
        abort_unless($subject === 'settings' || str_starts_with($subject, 'section-'), 404);
        $before = $this->texts($subject);
        $then = array_intersect_key($version->data, $before);
        $differs = fn ($key) => array_key_exists($key, $then) && (string) $then[$key] !== (string) $before[$key];
        foreach (array_keys($this->fieldsOf($subject)) as $key) {
            if ($differs($key) || $differs("{$key}_en")) {
                // Both languages, as when a form is saved.
                foreach (array_intersect([$key, "{$key}_en"], array_keys($then)) as $one) {
                    $this->site->save($one, $then[$one]);
                }
            }
        }
        if ($differs('section_title') || $differs('section_title_en')) {
            $sections = $this->site->sections();
            $section = substr($subject, 8);
            $sections[$section] = ['bn' => $then['section_title'], 'en' => $then['section_title_en']] + $sections[$section];
            $this->site->save('sections', $this->named($sections));
        }
        $this->keep($subject, $before);
        Activity::log('brought back an earlier text of', Draft::place($subject)[0]);

        return back()->with('ok', __('The earlier text is back.'));
    }

    /** What the form of these settings needs besides its fields. */
    private function kept(string $subject): array
    {
        return ['subject' => $subject, 'draft' => Draft::open($subject), 'versions' => Version::of($subject)];
    }

    /** The settings are saved: their draft goes, and what they were is kept. */
    private function keep(string $subject, array $before): void
    {
        $changed = [];
        foreach (array_diff_assoc(array_map(strval(...), $this->texts($subject)), array_map(strval(...), $before)) as $key => $text) {
            $base = Str::chopEnd($key, '_en');
            $changed[$key] = ($base === 'section_title' ? __('Title') : $this->fieldsOf($subject)[$base][0]).($base === $key ? '' : ' '.__('(English)'));
        }
        Draft::drop($subject);
        Version::keep($subject, $before, $changed);
    }

    private function fieldsOf(string $subject): array
    {
        return Panel::named($subject === 'settings' ? collect(config('site.settings'))->collapse()->all() : config('site.home.'.substr($subject, 8), []));
    }

    /** The texts of these settings now, in both languages. Pictures are not among them. */
    private function texts(string $subject): array
    {
        $texts = [];
        foreach ($this->fieldsOf($subject) as $key => [, $type]) {
            if ($type !== 'image') {
                $texts[$key] = $this->site->own($key);
                if ($this->site->isPair($key)) {
                    $texts["{$key}_en"] = $this->site->own("{$key}_en");
                }
            }
        }
        if ($of = $this->site->sections()[substr($subject, 8)] ?? null) {
            $texts += ['section_title' => $of['bn'], 'section_title_en' => (string) $of['en']];
        }

        return $texts;
    }

    /** The fields of a form, those in two languages as two, once what was written in them is found right. */
    private function checked(Request $request, array $fields): Collection
    {
        // An English box missing from the form is not an emptied one.
        $fields = collect(Panel::named($fields))->flatMap(fn ($f, $key) => [$key => $f]
            + ($this->site->isPair($key) && $request->exists("{$key}_en") ? ["{$key}_en" => [__(':f (English)', ['f' => $f[0]]), $f[1]]] : []));
        $request->validate($fields->map(fn ($f) => match ($f[1]) {
            'number' => 'required|integer|min:0|max:10000000',
            'count' => 'required|integer|min:1|max:12',
            'seconds' => 'required|integer|min:3|max:30',
            'choice' => ['sometimes', 'required', Rule::in(array_keys($f['of']))],
            'check' => 'sometimes|required|boolean',
            'rows' => ['nullable', 'string', 'max:30000', Rows::rule($f['of'])],
            'pick' => ['nullable', 'regex:/^\d{1,9}(,\d{1,9}){0,23}$/'],
            'place' => Panel::PLACE,
            'email' => 'nullable|email|max:200',
            'url' => 'nullable|url:https|max:500',
            'phone' => ['nullable', Panel::PHONE],
            'ga' => ['nullable', 'regex:/^G-[A-Z0-9]{4,20}$/'],
            'image' => 'nullable|file|max:20480',
            'area' => 'nullable|string|max:1000',
            default => 'nullable|string|max:200',
        })->all(), [], $fields->map(fn ($f) => $f[0])->all());

        return $fields;
    }

    /** Saves what changed and says which. */
    private function store(Request $request, array $fields): array
    {
        // Pictures first: one that cannot be read stops it before any text is saved.
        $fields = $this->checked($request, $fields)->sortBy(fn ($f) => $f[1] !== 'image');
        $before = $fields->map(fn ($f, $key) => $this->site->own($key));

        $changed = [];
        foreach ($fields as $key => [$label, $type]) {
            $old = $before[$key];
            if ($type === 'image') {
                if ($request->hasFile($key)) {
                    try {
                        $new = Library::add($request->file($key));
                    } catch (RuntimeException $e) {
                        throw ValidationException::withMessages([$key => $e->getMessage()]);
                    }
                } elseif ($pick = Library::picked($request, $key, 'image')) {
                    $new = $pick;
                } elseif ($request->boolean("{$key}_remove")) {
                    $new = null;
                } else {
                    continue;
                }
            } elseif (in_array($type, ['choice', 'check', 'rows', 'pick']) && ! $request->exists($key)) {
                continue; // A form opened before the site had these.
            } else {
                $new = $type === 'rows' ? Rows::clean($fields[$key]['of'], $request->input($key)) : $request->input($key);
            }
            if ((string) $new !== (string) $old) {
                $this->site->save($key, $new);
                $changed[$key] = $label;
                if ($type === 'image') {
                    Media::delete($old);
                }
            }
        }
        // From now on both texts are the staff's own: the English must not go when only the Bangla changed.
        foreach ($fields as $key => $f) {
            if (isset($changed[$key]) && $this->site->isPair($key) && $fields->has("{$key}_en")) {
                $this->site->save("{$key}_en", $request->input("{$key}_en"));
            }
        }

        return $changed;
    }

    public function activity(): View
    {
        return view('staff.activity', ['activities' => Activity::latest('id')->paginate(50)]);
    }
}
