<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Item;
use App\Models\Message;
use App\Support\Html;
use App\Support\Local;
use App\Support\Media;
use App\Support\Panel;
use App\Support\StaffAuth;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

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
    ];

    // field type => what the app calls it
    private const DRAWN = ['text' => 'text', 'url' => 'text', 'category' => 'text', 'area' => 'area', 'rich' => 'area', 'number' => 'number', 'date' => 'date', 'check' => 'check', 'choice' => 'choice', 'topic' => 'choice', 'image' => 'picture', 'pdf' => 'file', 'files' => 'files'];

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
            'name' => session('staff.name'), 'todo' => $todo,
            'groups' => [
                ['title' => __('Website'), 'tiles' => [
                    ...array_map(fn ($kind) => ['icon' => Panel::icon($kind) === 'text' ? 'bell' : Panel::icon($kind), 'name' => $this->label($kind), 'to' => "staff/app/$kind"], array_keys(self::KINDS)),
                    ['icon' => 'mail', 'name' => __('Messages'), 'to' => 'staff/app/messages'],
                ]],
            ],
        ]);
    }

    /** The records of a kind, as they stand on the site. */
    public function records(string $kind): JsonResponse
    {
        $spec = $this->spec($kind);
        $all = Panel::query($kind)->when($kind === 'news', fn ($q) => $q->inOrder(), fn ($q) => $q->orderByDesc('published_on')->orderByDesc('id'))->paginate(30);

        return $this->say('board', [
            'title' => $this->label($kind), 'sub' => $kind === 'news' ? __('The red line on the home page') : __(':n in all', ['n' => Local::digits($all->total())]),
            'add' => ['title' => __('Add :one', ['one' => mb_strtolower($spec['one'])]), 'to' => "staff/app/$kind/new"],
            'rows' => $all->map(fn (Item $r) => $this->row($kind, $r))->all(),
            'next' => $all->hasMorePages() ? $all->currentPage() + 1 : null,
        ]);
    }

    private function row(string $kind, Item $record): array
    {
        [$tag, $tone] = match ($record->state()) {
            'off' => [__('Off'), ''], 'waiting' => [__('Waits'), 'y'], 'ended' => [__('Past'), ''], default => [__('On'), 'g'],
        };

        return ['id' => $record->id, 'icon' => $kind === 'notice' ? 'bell' : 'calendar', 'title' => (string) $record->t('title'), 'sub' => collect([Local::date($record->published_on), $record->t('category')])->filter()->join(', '),
            'tag' => $tag, 'tone' => $tone, 'to' => "staff/app/$kind/$record->id"];
    }

    public function create(RecordController $records, string $kind): JsonResponse
    {
        $spec = $this->spec($kind);

        return $this->form($records, $kind, (new $spec['model'])->fill($spec['new'] ?? []));
    }

    public function edit(RecordController $records, string $kind, int $id): JsonResponse
    {
        $this->spec($kind);

        return $this->form($records, $kind, Panel::query($kind)->findOrFail($id));
    }

    private function form(RecordController $records, string $kind, Model $record): JsonResponse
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
        $field = ['kind' => $kind, 'name' => $name, 'label' => $label];
        if ($type === 'rich') {
            $words = self::words($value);

            // What is more than words is written on a computer: it would be lost here.
            return $words === null ? ['kind' => 'note', 'name' => $name, 'label' => $label, 'value' => __('This text has headings, a list or pictures. Change it in the panel, on a computer.')] : $field + ['value' => $words, 'most' => 20000];
        }

        return $field + match ($type) {
            'date' => ['value' => (string) ($value?->format('Y-m-d') ?? ($name === 'published_on' ? today()->format('Y-m-d') : '')), 'required' => str_starts_with($rules, 'required')],
            'check' => ['value' => $value ? '1' : ''],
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
            } elseif (in_array($type, ['pdf', 'image', 'files'])) {
                // What it had and is to go, by the names field() gave.
                $gone = array_filter(explode(',', (string) $request->input("{$name}_gone")));
                $request->merge($type === 'files' ? ["{$name}_was" => array_fill_keys($gone, ['drop' => 1])] : ["{$name}_remove" => (bool) $gone]);
            }
        }
        $id ? $records->update($request, $kind, $id) : $records->store($request, $kind);

        return redirect("staff/app/$kind")->with('ok', $id ? __('Saved.') : ($request->filled('published_on') && $request->date('published_on')->isFuture() ? __('Saved. It goes up on its day.') : __('It is on the website now.')));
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

    private function label(string $kind): string
    {
        return $kind === 'news' ? __('Latest news') : Panel::spec($kind)['label'];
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

    private function say(string $page, array $data): JsonResponse
    {
        return response()->json($data + ['page' => "office.$page", 'csrf' => csrf_token()], options: JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)->header('Cache-Control', 'no-store, private');
    }
}
