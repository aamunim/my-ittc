<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Http\Controllers\SiteController;
use App\Http\Middleware\PageLanguage;
use App\Models\Activity;
use App\Models\Message;
use App\Support\Media;
use App\Support\Panel;
use App\Support\Site;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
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
        Activity::log('ডিজাইন বদলেছেন', config("site.designs.$design.name"));

        return back()->with('ok', config("site.designs.$design.name").' চালু হয়েছে।');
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
        Activity::log('সাজিয়েছেন', 'হোম পেজ');

        return back()->with('ok', 'হোম পেজ সেভ হয়েছে।');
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
            'section' => $section, 'fields' => config("site.home.$section"),
            'of' => $this->site->sections()[$section] ?? null,
        ]);
    }

    public function saveSection(Request $request, string $section): RedirectResponse
    {
        $renamed = $this->renamed($request, $section);
        $changed = $this->store($request, config("site.home.$section"));
        if ($renamed && $renamed !== $this->named()) {
            $this->site->save('sections', $renamed);
            array_unshift($changed, 'শিরোনাম');
        }
        $name = $this->site->sections()[$section]['bn'] ?? 'ওপরের বড় অংশ';
        if ($changed) {
            Activity::log('হোম পেজ বদলেছেন', "$name: ".implode(', ', $changed));
        }

        return back()->with('ok', $changed ? "\"$name\" সেভ হয়েছে।" : 'কিছু বদলানো হয়নি।');
    }

    public function previewSection(Request $request, string $section): View
    {
        $fields = $this->checked($request, config("site.home.$section"))->reject(fn ($f) => $f[1] === 'image');
        $this->site->with($request->only($fields->keys()->all()) + array_filter(['sections' => $this->renamed($request, $section)]));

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

        return $this->named($sections->all());
    }

    /** The sections with this one's name from the form; null for the top, which has none. */
    private function renamed(Request $request, string $section): ?string
    {
        $sections = $this->site->sections();
        if (! isset($sections[$section])) {
            return null;
        }
        $request->validate(['section_title' => 'nullable|string|max:80', 'section_title_en' => 'nullable|string|max:80'], [], ['section_title' => 'শিরোনাম', 'section_title_en' => 'শিরোনাম (ইংরেজি)']);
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
        return view('staff.settings', ['groups' => config('site.settings')]);
    }

    public function saveSettings(Request $request): RedirectResponse
    {
        $changed = $this->store($request, collect(config('site.settings'))->collapse()->all());
        if ($changed) {
            Activity::log('সেটিং বদলেছেন', implode(', ', $changed));
        }

        return back()->with('ok', $changed ? 'সেটিং সেভ হয়েছে।' : 'কিছু বদলানো হয়নি।');
    }

    /** The fields of a form, those in two languages as two, once what was written in them is found right. */
    private function checked(Request $request, array $fields): Collection
    {
        // An English box missing from the form is not an emptied one.
        $fields = collect($fields)->flatMap(fn ($f, $key) => [$key => $f]
            + ($this->site->isPair($key) && $request->exists("{$key}_en") ? ["{$key}_en" => [$f[0].' (ইংরেজি)', $f[1]]] : []));
        $request->validate($fields->map(fn ($f) => match ($f[1]) {
            'number' => 'required|integer|min:0|max:10000000',
            'count' => 'required|integer|min:1|max:12',
            'place' => Panel::PLACE,
            'email' => 'nullable|email|max:200',
            'url' => 'nullable|url:https|max:500',
            'phone' => ['nullable', 'regex:/^[0-9০-৯+ -]{6,20}$/u'],
            'image' => 'nullable|file|max:20480',
            'area' => 'nullable|string|max:1000',
            default => 'nullable|string|max:200',
        })->all(), [], $fields->map(fn ($f) => $f[0])->all());

        return $fields;
    }

    /** Saves what changed and says which. */
    private function store(Request $request, array $fields): array
    {
        $fields = $this->checked($request, $fields);
        $before = $fields->map(fn ($f, $key) => $this->site->own($key));

        $changed = [];
        foreach ($fields as $key => [$label, $type]) {
            $old = $before[$key];
            if ($type === 'image') {
                if ($request->hasFile($key)) {
                    try {
                        $new = Media::image($request->file($key)->getRealPath());
                    } catch (RuntimeException $e) {
                        throw ValidationException::withMessages([$key => $e->getMessage()]);
                    }
                } elseif ($request->boolean("{$key}_remove")) {
                    $new = null;
                } else {
                    continue;
                }
            } else {
                $new = $request->input($key);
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

    /** The messages, those without an answer first; or only those with the words searched for. */
    public function messages(Request $request): View
    {
        $words = mb_substr(trim((string) $request->string('q')), 0, 80);
        $messages = Message::when($words !== '', fn ($q) => Panel::like($q, ['name', 'contact', 'body'], $words))
            ->orderByRaw('answered_at is not null')->latest('id')->paginate(30)->withQueryString();

        return view('staff.messages', ['messages' => $messages, 'words' => $words]);
    }

    /** Marks a message as answered, or as waiting again. */
    public function answerMessage(Request $request, Message $message): RedirectResponse
    {
        $answered = $request->boolean('answered');
        $message->update(['answered_at' => $answered ? now() : null]);

        return back()->with('ok', $answered ? 'বার্তাটা শেষ হিসেবে রাখা হয়েছে।' : 'বার্তাটা আবার অপেক্ষায় রাখা হয়েছে।');
    }

    public function deleteMessage(Message $message): RedirectResponse
    {
        $message->delete();
        Activity::log('মুছেছেন', 'যোগাযোগের একটা বার্তা');

        return back()->with('ok', 'বার্তাটা মোছা হয়েছে।');
    }

    public function activity(): View
    {
        return view('staff.activity', ['activities' => Activity::latest('id')->paginate(50)]);
    }
}
