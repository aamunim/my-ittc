<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Http\Controllers\SiteController;
use App\Http\Middleware\PageLanguage;
use App\Models\Activity;
use App\Models\Item;
use App\Models\Message;
use App\Models\Person;
use App\Models\Photo;
use App\Support\Media;
use App\Support\Site;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use RuntimeException;

class SettingsController extends Controller
{
    public function __construct(private Site $site) {}

    public function dashboard(): View
    {
        return view('staff.dashboard', [
            'counts' => Item::selectRaw('type, count(*) as n')->groupBy('type')->pluck('n', 'type')
                ->union(Person::selectRaw('kind, count(*) as n')->groupBy('kind')->pluck('n', 'kind')),
            'photos' => Photo::count(),
            'messages' => Message::where('created_at', '>=', now()->subWeek())->count(),
            'activities' => Activity::latest('id')->limit(6)->get(),
        ]);
    }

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

    public function home(): View
    {
        return view('staff.home', ['sections' => $this->site->sections()]);
    }

    public function saveHome(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'sections' => 'required|array',
            'sections.*.title' => 'nullable|string|max:80',
            'sections.*.title_en' => 'nullable|string|max:80',
            'sections.*.position' => 'required|integer|min:1|max:99',
        ])['sections'];
        $sections = collect(config('site.sections'))
            ->map(fn ($titles, $key) => [
                'key' => $key,
                'title' => trim($data[$key]['title'] ?? '') ?: $titles[0],
                'title_en' => trim($data[$key]['title_en'] ?? ''),
                'show' => $request->boolean("sections.$key.show"),
                'position' => (int) ($data[$key]['position'] ?? 99),
            ])
            ->sortBy('position')->map(fn ($s) => collect($s)->except('position'))->values();
        $this->site->save('sections', $sections->toJson(JSON_UNESCAPED_UNICODE));
        Activity::log('সাজিয়েছেন', 'হোম পেজ');

        return back()->with('ok', 'হোম পেজ সেভ হয়েছে।');
    }

    public function settings(): View
    {
        return view('staff.settings', ['groups' => config('site.settings')]);
    }

    public function saveSettings(Request $request): RedirectResponse
    {
        // Those in two languages have two boxes, and an English one missing from the form is not an emptied one.
        $fields = collect(config('site.settings'))->collapse()->flatMap(fn ($f, $key) => [$key => $f]
            + ($this->site->isPair($key) && $request->exists("{$key}_en") ? ["{$key}_en" => [$f[0].' (ইংরেজি)', $f[1]]] : []));
        $before = $fields->map(fn ($f, $key) => $this->site->own($key));
        $request->validate($fields->map(fn ($f) => match ($f[1]) {
            'number' => 'required|integer|min:0|max:10000000',
            'email' => 'nullable|email|max:200',
            'url' => 'nullable|url:https|max:500',
            'phone' => ['nullable', 'regex:/^[0-9০-৯+ -]{6,20}$/u'],
            'image' => 'nullable|file|max:20480',
            'area' => 'nullable|string|max:1000',
            default => 'nullable|string|max:200',
        })->all(), [], $fields->map(fn ($f) => $f[0])->all());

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
        if ($changed) {
            Activity::log('সেটিং বদলেছেন', implode(', ', $changed));
        }

        return back()->with('ok', $changed ? 'সেটিং সেভ হয়েছে।' : 'কিছু বদলানো হয়নি।');
    }

    public function messages(): View
    {
        return view('staff.messages', ['messages' => Message::latest('id')->paginate(30)]);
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
