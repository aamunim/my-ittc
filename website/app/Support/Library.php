<?php

namespace App\Support;

use App\Models\Draft;
use App\Models\Photo;
use App\Models\Setting;
use App\Models\Upload;
use App\Models\Version;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Every uploaded picture and PDF, and where each is used. One file may be used in many places, so a
 * file is looked for by its random name in everything staff write.
 */
class Library
{
    private const NAME = '/[a-z0-9]{24}\.(?:webp|pdf)/';

    // The tables that may name a file, and their columns.
    private const PLACES = [
        'items' => ['image', 'image_small', 'file', 'files', 'link', 'body', 'body_en', 'cards'], 'people' => ['photo', 'link', 'note', 'note_en'], 'photos' => ['path'],
        'pages' => ['body', 'body_en'], 'links' => ['url'], 'settings' => ['value'], 'versions' => ['data'], 'drafts' => ['data'],
    ];

    /** Saves what staff uploaded, and remembers its name. */
    public static function add(UploadedFile $file, bool $pdf = false, int $max = 2000): string
    {
        $path = $pdf ? Media::pdf($file->getRealPath()) : Media::image($file->getRealPath(), $max);
        Upload::create(['path' => $path, 'name' => mb_substr($file->getClientOriginalName(), 0, 255), 'staff_name' => mb_substr(session('staff.name'), 0, 255)]);

        return $path;
    }

    /** The file chosen from here for a field of a form, when it is one of that type. */
    public static function picked(Request $request, string $field, string $type): ?string
    {
        $path = $request->input("{$field}_pick");

        return is_string($path) && preg_match($type === 'pdf' ? '~^files/[a-z0-9]+\.pdf$~' : '~^images/[a-z0-9]+\.webp$~', $path)
            && Storage::disk('public')->exists($path) ? $path : null;
    }

    public static function isUsed(string $path): bool
    {
        foreach (self::PLACES as $table => $columns) {
            if (DB::table($table)->whereAny($columns, 'like', '%'.basename($path).'%')->exists()) {
                return true;
            }
        }

        return false;
    }

    /** All files, the newest first: path, type, size, time, name, uses. */
    public static function all(): Collection
    {
        $disk = Storage::disk('public');
        $names = Upload::pluck('name', 'path');
        $uses = self::uses();

        return collect([...$disk->files('images'), ...$disk->files('files')])
            ->filter(fn ($path) => preg_match('~^(images/[a-z0-9]+\.webp|files/[a-z0-9]+\.pdf)$~', $path))
            ->map(fn ($path) => [
                'path' => $path, 'type' => str_ends_with($path, '.pdf') ? 'pdf' : 'image', 'size' => $disk->size($path),
                'time' => $disk->lastModified($path), 'name' => $names[$path] ?? null, 'uses' => array_values($uses[basename($path)] ?? []),
            ])->sortByDesc('time')->values();
    }

    /** File name => where it is used: [[what, address]]. */
    private static function uses(): array
    {
        $uses = [];
        $see = function (string $text, string $what, string $url) use (&$uses) {
            preg_match_all(self::NAME, $text, $names);
            foreach (array_unique($names[0]) as $name) {
                $uses[$name][$what.$url] = [$what, $url];
            }
        };
        foreach (Panel::kinds() as $kind) {
            $spec = Panel::spec($kind);
            foreach (Panel::query($kind)->withTrashed()->lazyById(200) as $r) {
                $of = $spec['one'].': '.$r->t($spec['title']);
                $see(implode(' ', $r->getAttributes()), $r->trashed() ? __('In the trash, :of', ['of' => $of]) : $of, $r->trashed() ? route('staff.trash') : route('staff.records.edit', [$kind, $r->id]));
            }
        }
        foreach (Photo::withTrashed()->with(['album' => fn ($q) => $q->withTrashed()])->lazyById(500) as $p) {
            $gone = $p->trashed() || $p->album?->trashed();
            $of = __('Album: :title', ['title' => $p->album?->t('title')]);
            $see($p->path, $gone ? __('In the trash, :of', ['of' => $of]) : $of, $gone ? route('staff.trash') : route('staff.records.edit', ['album', $p->album_id]));
        }
        $sections = collect(config('site.home'))->map(fn ($fields) => array_keys($fields));
        foreach (Setting::all() as $setting) {
            $section = $sections->search(fn ($keys) => in_array($setting->key, $keys));
            [$what, $url] = Draft::place($section ? "section-$section" : 'settings');
            $see((string) $setting->value, $what, $url);
        }
        foreach ([[Version::class, __('In an earlier version')], [Draft::class, __('In an unsaved draft')]] as [$model, $what]) {
            foreach ($model::query()->lazyById(100) as $kept) {
                $text = implode(' ', $kept->data);
                if (! preg_match(self::NAME, $text)) {
                    continue;
                }
                $place = Draft::place($kept->subject);
                // Others' drafts are not read here, only that they need the file.
                $see($text, $what.($place ? ", $place[0]" : ''), $place[1] ?? route('staff.trash'));
            }
        }

        return $uses;
    }
}
