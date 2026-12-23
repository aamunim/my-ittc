<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Album;
use App\Models\Item;
use App\Models\Message;
use App\Models\Photo;
use App\Support\Html;
use App\Support\Library;
use App\Support\Local;
use App\Support\Media;
use App\Support\Panel;
use App\Support\StaffAuth;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use RuntimeException;

/**
 * The panel in the MY ITTC app, for work done with a phone in hand. The app draws what is said here
 * (ui/Office.kt), so a new field or list needs no new app; saving goes the panel's own way.
 *
 * A page is a "board" (a list), a "form" (as the LMS's: Learn\Form of the app) or a "message".
 */
class OfficeController extends Controller
{
    /** What can be kept from the app: kind => fields that stand open; the others are under "More". */
    private const KINDS = [
        'notice' => ['title_en', 'title', 'body_en', 'body', 'category', 'published_on', 'image', 'file', 'in_news', 'is_urgent'],
        'news' => ['title_en', 'title', 'link', 'published_on', 'ends_on', 'is_published'],
        'slide' => ['image', 'image_small', 'heading_en', 'heading', 'note_en', 'note', 'button_1_en', 'button_1', 'button_1_url', 'show_whole', 'is_published'],
        'review' => ['photo', 'name_en', 'name', 'session', 'rating', 'note_en', 'note', 'link', 'is_pinned', 'is_published'],
        'album' => ['title_en', 'title', 'held_on', 'is_published'],
    ];

    // field type => what the app calls it
    private const DRAWN = ['text' => 'text', 'url' => 'text', 'category' => 'text', 'area' => 'area', 'rich' => 'area', 'number' => 'number', 'range' => 'number', 'date' => 'date', 'check' => 'check', 'choice' => 'choice', 'topic' => 'choice', 'image' => 'picture', 'pdf' => 'file', 'files' => 'files'];

    /** Before the sign-in: the key of its forms. */
    public function door(): JsonResponse
    {
        return $this->say('door', ['open' => StaffAuth::ready()]);
    }

    public function home(): JsonResponse
    {
        $waiting = Message::whereNull('answered_at')->count();
        $todo = $waiting ? [['icon' => 'mail', 'title' => trans_choice(':n message to answer|:n messages to answer', $waiting, ['n' => Local::digits($waiting)]), 'sub' => __('From the website'), 'tag' => Local::digits($waiting), 'tone' => 'r', 'to' => 'staff/app/messages']] : [];

        return $this->say('home', [
            'name' => session('staff.name'), 'todo' => array_values(array_filter([OfficeLearnController::todo(), ...$todo])),
            'groups' => [
                ['title' => __('Website'), 'tiles' => [
                    ...array_map(fn ($kind) => ['icon' => self::icon($kind), 'name' => $this->label($kind), 'to' => "staff/app/$kind"], array_keys(self::KINDS)),
                    ['icon' => 'mail', 'name' => __('Messages'), 'to' => 'staff/app/messages'],
                ]],
                ['title' => __('LMS'), 'tiles' => OfficeLearnController::tiles()],
            ],
        ]);
    }

    /** The records of a kind, as they stand on the site. */
    public function records(string $kind): JsonResponse
    {
        $spec = $this->spec($kind);
        $query = Panel::query($kind);
        $all = match ($kind) {
            'news' => $query->inOrder(), 'slide' => $query->inTurn(), 'review' => $query->newest(),
            'album' => $query->with('cover')->withCount('photos')->orderByDesc('held_on')->orderByDesc('id'),
            default => $query->orderByDesc('published_on')->orderByDesc('id'),
        };
        // All slides at once: they are put in order here.
        $all = $all->paginate($kind === 'slide' ? 100 : 30);

        return $this->say('board', [
            'title' => $this->label($kind), 'sub' => match (true) {
                $kind === 'news' => __('The red line on the home page'),
                $kind === 'slide' && $all->count() > 1 => __('Hold one and move it to change the order'),
                default => __(':n in all', ['n' => Local::digits($all->total())]),
            },
            'large' => in_array($kind, ['slide', 'album']), 'order' => $kind === 'slide' && $all->count() > 1 ? 'staff/app/slide/order' : null,
            'add' => ['title' => __('Add :one', ['one' => mb_strtolower($spec['one'])]), 'to' => "staff/app/$kind/new"],
            'rows' => $all->map(fn (Model $r) => $this->row($kind, $r))->all(),
            'next' => $all->hasMorePages() ? $all->currentPage() + 1 : null,
        ]);
    }

    private function row(string $kind, Model $record): array
    {
        [$tag, $tone] = match ($record instanceof Item ? $record->state() : ($record->is_published ? 'live' : 'off')) {
            'off' => [__('Off'), ''], 'waiting' => [__('Waits'), 'y'], 'ended' => [__('Past'), ''], default => [__('On'), 'g'],
        };

        if ($kind === 'review' && $record->is_published && $record->is_pinned) {
            [$tag, $tone] = [__('At the top'), 'b'];
        }
        $sub = match ($kind) {
            'review' => [$record->session, $record->rating ? str_repeat('★', $record->rating) : null],
            'album' => [trans_choice(':n photo|:n photos', $record->photos_count, ['n' => Local::digits($record->photos_count)]), Local::date($record->held_on)],
            'slide' => [$record->t('heading'), $record->published_on > today() ? Local::date($record->published_on) : null],
            default => [Local::date($record->published_on), $record->t('category')],
        };
        $picture = match ($kind) {
            'review' => $record->photo, 'album' => $record->cover?->path, 'slide' => $record->image ?? $record->image_small, default => null,
        };

        return ['id' => $record->id, 'icon' => self::icon($kind), 'title' => (string) $record->t(Panel::spec($kind)['title']), 'sub' => collect($sub)->filter()->join(', '),
            'tag' => $tag, 'tone' => $tone, 'to' => "staff/app/$kind/$record->id", 'picture' => $picture ? Media::url($picture) : null];
    }

    public function create(RecordController $records, string $kind): JsonResponse
    {
        $spec = $this->spec($kind);

        return $this->formOf($records, $kind, (new $spec['model'])->fill($spec['new'] ?? []));
    }

    public function edit(RecordController $records, string $kind, int $id): JsonResponse
    {
        $this->spec($kind);

        return $this->formOf($records, $kind, Panel::query($kind)->findOrFail($id));
    }

    /** The slides as they were put on the phone. */
    public function order(Request $request): RedirectResponse
    {
        $ids = array_map(intval(...), array_values($request->validate(['ids' => 'required|array|max:100', 'ids.*' => 'integer|distinct'])['ids']));
        // One added meanwhile comes last.
        foreach (Panel::query('slide')->inTurn()->get()->sortBy(fn ($s) => ($at = array_search($s->id, $ids)) === false ? 1000 : $at)->values() as $i => $slide) {
            $slide->position === $i + 1 || $slide->update(['position' => $i + 1]);
        }
        Activity::often('arranged', __('Home page slides'));

        return redirect('staff/app/slide')->with('ok', __('The new order is saved.'));
    }

    /** An album and its photos. */
    public function album(Album $album): JsonResponse
    {
        $all = $album->photos()->reorder('id', 'desc')->paginate(12);

        return $this->say('album', [
            'title' => (string) $album->t('title'), 'sub' => trans_choice(':n photo|:n photos', $all->total(), ['n' => Local::digits($all->total())]).($album->is_published ? '' : ', '.__('Not on the site')),
            'edit' => "staff/app/album/$album->id/edit", 'send' => "staff/app/album/$album->id/photos",
            'rows' => $all->map(fn (Photo $p) => ['id' => $p->id, 'url' => Media::url($p->path), 'title' => (string) $p->t('caption'), 'drop' => "staff/app/photo/$p->id"])->all(),
            'next' => $all->hasMorePages() ? $all->currentPage() + 1 : null,
        ]);
    }

    /** One photo; the app sends them one after another. */
    public function addPhoto(Request $request, Album $album): RedirectResponse
    {
        $file = $request->validate(['photo' => 'required|file|max:20480'], [], ['photo' => __('Photo')])['photo'];
        try {
            $album->photos()->create(['path' => Library::add($file)]);
        } catch (RuntimeException $e) {
            throw ValidationException::withMessages(['photo' => $e->getMessage()]);
        }
        Activity::often('added a photo', (string) $album->t('title'));

        return redirect("staff/app/album/$album->id")->with('ok', __('The photos are in the album.'));
    }

    public function dropPhoto(Photo $photo): RedirectResponse
    {
        $photo->delete();
        Activity::often('moved a photo to trash', (string) $photo->album?->t('title'));

        return redirect("staff/app/album/$photo->album_id")->with('ok', __('The photo is in the trash.'));
    }

    private function formOf(RecordController $records, string $kind, Model $record): JsonResponse
    {
        $spec = $this->spec($kind);
        $all = $records->fields($kind, $record);
        $open = self::KINDS[$kind];
        $fields = [];
        foreach ([...$open, ...array_diff(array_keys($all), $open)] as $name) {
            if (isset($all[$name]) && $field = $this->field($name, $all, $records, $record)) {
                $fields[] = $field + ['more' => ! in_array($name, $open)];
            }
        }

        return $this->say('form', [
            'title' => $record->exists ? $spec['one'] : __('Add :one', ['one' => mb_strtolower($spec['one'])]),
            'send' => "staff/app/$kind/".($record->id ?? 'new'), 'press' => $record->exists ? __('Save') : __('Publish'), 'fields' => $fields,
            'drop' => $record->exists ? ['title' => __('Delete'), 'to' => "staff/app/$kind/$record->id"] : null, 'ask' => __('Move it to the trash? It can be brought back in the panel for 30 days.'),
        ]);
    }

    private function field(string $name, array $all, RecordController $records, Model $record): ?array
    {
        [$label, $type] = $all[$name];
        $kind = self::DRAWN[$type] ?? null;
        $rules = is_string($all[$name][2] ?? null) ? $all[$name][2] : '';
        if (! $kind) {
            return null;
        }
        if (isset($all["{$name}_en"]) || str_ends_with($name, '_en')) {
            $label .= ' '.(str_ends_with($name, '_en') ? __('(English)') : __('(Bangla)'));
        }
        $value = $record->$name;
        if ($name === 'rating') {
            return ['kind' => 'stars', 'name' => $name, 'label' => __('Stars'), 'value' => (string) ($record->exists ? $value : 5)];
        }
        $field = ['kind' => $kind, 'name' => $name, 'label' => $label];
        if ($type === 'rich') {
            $words = self::words($value);

            // What is more than words is written on a computer: it would be lost here.
            return $words === null ? ['kind' => 'note', 'name' => $name, 'label' => $label, 'value' => __('This text has headings, a list or pictures. Change it in the panel, on a computer.')] : $field + ['value' => $words, 'most' => 20000];
        }

        return $field + match ($type) {
            'date' => ['value' => (string) ($value?->format('Y-m-d') ?? ($name === 'published_on' ? today()->format('Y-m-d') : '')), 'required' => str_starts_with($rules, 'required')],
            'check' => ['value' => $value ? '1' : ''],
            'range' => ['value' => (string) $value],
            'choice' => ['value' => (string) $value, 'options' => collect($all[$name]['of'])->map(fn ($o, $key) => [(string) $key, $o[0]])->values()->all()],
            'topic' => ['value' => (string) $record->categoryKey(), 'options' => [['', __('Nothing chosen')], ...collect($records->topics($record))->map(fn ($t, $key) => [(string) $key, Local::pick($t[1] ?? null, $t[0] ?? null)])->values()->all()]],
            'image' => ['value' => $value ? Media::url($value) : ''],
            'pdf' => ['accept' => ['pdf'], 'had' => $value ? [[$name, __('The PDF there is now')]] : []],
            'files' => ['accept' => ['pdf'], 'most' => 10, 'had' => array_map(fn ($p) => [basename($p['path'], '.pdf'), $p['name']], $value ?? [])],
            default => ['value' => (string) $value, 'most' => preg_match('/max:(\d+)/', $rules, $m) && $kind !== 'number' ? (int) $m[1] : null],
        };
    }

    public function save(Request $request, RecordController $records, string $kind, ?int $id = null): RedirectResponse
    {
        $this->spec($kind);
        $record = $id ? Panel::query($kind)->findOrFail($id) : new (Panel::spec($kind)['model']);
        foreach ($records->fields($kind, $record) as $name => [, $type]) {
            if ($type === 'rich' && $request->has($name)) {
                // Only words are changed here, whatever was sent.
                self::words($record->$name) === null ? $request->request->remove($name) : $request->merge([$name => self::html((string) $request->input($name))]);
            } elseif ($type === 'check') {
                $request->merge([$name => $request->boolean($name)]);
            } elseif (in_array($type, ['pdf', 'image', 'files'])) {
                // What it had and is to go, by the names field() gave.
                $gone = array_filter(explode(',', (string) $request->input("{$name}_gone")));
                $request->merge($type === 'files' ? ["{$name}_was" => array_fill_keys($gone, ['drop' => 1])] : ["{$name}_remove" => (bool) $gone]);
            }
        }
        if ($kind === 'slide' && blank($request->input('title')) && blank($request->input('title_en'))) {
            // The name is only for the list.
            $request->merge(['title_en' => mb_substr((string) $request->input('heading_en'), 0, 200), 'title' => mb_substr((string) $request->input('heading'), 0, 200)]);
        }
        $to = $id ? $records->update($request, $kind, $id) : $records->store($request, $kind);

        // A new album is opened: its photos come next.
        return redirect("staff/app/$kind".($kind === 'album' ? '/'.($id ?? preg_replace('~\D~', '', (string) parse_url($to->getTargetUrl(), PHP_URL_PATH))) : ''))->with('ok', $id ? __('Saved.') : ($request->filled('published_on') && $request->date('published_on')->isFuture() ? __('Saved. It goes up on its day.') : __('It is on the website now.')));
    }

    public function delete(RecordController $records, string $kind, int $id): RedirectResponse
    {
        $this->spec($kind);
        $records->destroy($kind, $id);

        return redirect("staff/app/$kind")->with('ok', __('Moved to the trash.'));
    }

    public function messages(): JsonResponse
    {
        $all = Message::orderByRaw('answered_at is not null')->latest('id')->paginate(30);
        $waiting = Message::whereNull('answered_at')->count();

        return $this->say('board', [
            'title' => __('Messages'), 'sub' => $waiting ? trans_choice(':n message to answer|:n messages to answer', $waiting, ['n' => Local::digits($waiting)]) : __('All are answered'),
            'none' => __('No messages yet.'),
            'rows' => $all->map(fn (Message $m) => ['id' => $m->id, 'icon' => 'mail', 'title' => $m->name, 'sub' => Html::excerpt($m->body, 90), 'to' => "staff/app/messages/$m->id",
                'tag' => $m->answered_at ? __('Done') : ($m->seen_at ? null : __('New')), 'tone' => $m->answered_at ? 'g' : 'r'] + $this->reach($m))->all(),
            'next' => $all->hasMorePages() ? $all->currentPage() + 1 : null,
        ]);
    }

    public function message(Message $message): JsonResponse
    {
        if (! $message->seen_at) {
            $message->update(['seen_at' => now()]);
        }

        return $this->say('message', ['title' => $message->name, 'sub' => Local::date($message->created_at), 'contact' => $message->contact, 'text' => $message->body, 'done' => (bool) $message->answered_at,
            'by' => $message->answered_at ? __('Answered by :name', ['name' => $message->answered_by]) : null, 'send' => "staff/app/messages/$message->id"] + $this->reach($message));
    }

    public function answered(Request $request, Message $message): RedirectResponse
    {
        $on = $request->boolean('answered');
        $message->update(['answered_at' => $on ? now() : null, 'answered_by' => $on ? mb_substr(session('staff.name'), 0, 255) : null]);
        Activity::log($on ? 'answered' : 'put back in waiting', __('A message from the contact page'));

        return redirect("staff/app/messages/$message->id")->with('ok', $on ? __('The message is marked as answered.') : __('The message is back in waiting.'));
    }

    private function reach(Message $message): array
    {
        return ['tel' => $message->phone(), 'email' => $message->email()];
    }

    private function spec(string $kind): array
    {
        abort_unless(isset(self::KINDS[$kind]), 404);

        return Panel::spec($kind);
    }

    private static function icon(string $kind): string
    {
        return $kind === 'notice' ? 'bell' : Panel::icon($kind);
    }

    private function label(string $kind): string
    {
        return match ($kind) {
            'news' => __('Latest news'), 'slide' => __('Home slider'), 'review' => __('Reviews'), 'album' => __('Gallery'), default => Panel::spec($kind)['label'],
        };
    }

    /** A text of the editor as plain words; null when it is more than that. */
    public static function words(?string $html): ?string
    {
        $text = html_entity_decode(strip_tags(preg_replace(['~</p>\s*<p>~', '~<br\s*/?>~'], ["\n\n", "\n"], Html::show($html))), ENT_QUOTES | ENT_HTML5);

        // Addresses are links when they were written here, and may be bare from the panel's editor.
        return in_array(Html::clean(Html::show($html)), [Html::clean(self::html($text)), Html::clean(self::html($text, false))], true) ? $text : null;
    }

    /** Words as the editor would write them: paragraphs, and addresses that can be pressed. */
    private static function html(string $text, bool $links = true): string
    {
        $parts = preg_split('/\R\s*\R/u', trim($text), -1, PREG_SPLIT_NO_EMPTY);

        return implode('', array_map(function ($p) use ($links) {
            $p = preg_replace('/\R/u', '<br>', e(trim($p)));

            return '<p>'.($links ? preg_replace('~https?://[^\s<]+[^\s<.,;:)।]~u', '<a href="$0">$0</a>', $p) : $p).'</p>';
        }, $parts));
    }

    protected function say(string $page, array $data): JsonResponse
    {
        return response()->json($data + ['page' => "office.$page", 'csrf' => csrf_token()], options: JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)->header('Cache-Control', 'no-store, private');
    }
}
