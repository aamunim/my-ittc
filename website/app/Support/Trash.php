<?php

namespace App\Support;

use App\Models\Album;
use App\Models\Draft;
use App\Models\Item;
use App\Models\Message;
use App\Models\Photo;
use App\Models\Version;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

/** What staff deleted: kept with its files for thirty days, then gone. One is named "notice-12". */
class Trash
{
    public const DAYS = 30;

    /** Everything in it, the last deleted first: [kind, id, deleted_at]. */
    public static function all(): Collection
    {
        return collect(self::kinds())->flatMap(fn ($kind) => self::query($kind)->toBase()->get(['id', 'deleted_at'])
            ->map(fn ($row) => ['kind' => $kind, 'id' => $row->id, 'deleted_at' => $row->deleted_at]))
            ->sortByDesc('deleted_at')->values();
    }

    /** The records of these names that are still in it: name => record. */
    public static function find(array $names): Collection
    {
        return collect($names)->filter(fn ($name) => is_string($name) && preg_match('/^[a-z]+-\d{1,18}$/', $name))
            ->map(fn ($name) => explode('-', $name))->groupBy(0)->only(self::kinds())
            ->flatMap(fn ($of, $kind) => self::query($kind)->whereKey($of->pluck(1))->get()->mapWithKeys(fn ($r) => ["$kind-$r->id" => $r]));
    }

    public static function name(string $kind, Model $record): string
    {
        return "$kind-$record->id";
    }

    /** [icon, what it is, its title] */
    public static function describe(string $kind, Model $record): array
    {
        return match ($kind) {
            'photo' => ['picture', __('Photo'), $record->t('caption') ?: __('Album: :title', ['title' => $record->album->t('title')])],
            'message' => ['mail', __('Messages'), $record->name],
            default => [Panel::icon($kind), Panel::spec($kind)['one'], $record->t(Panel::spec($kind)['title'])],
        };
    }

    /** Deletes for good, with its files. */
    public static function wipe(Model $record, string $name): void
    {
        Version::where('subject', $name)->delete();
        Draft::where('subject', $name)->delete();
        $files = [$record->image, $record->image_small, $record->photo, $record->file, $record instanceof Photo ? $record->path : null, ...array_column($record instanceof Item ? $record->files ?? [] : [], 'path')];
        if ($record instanceof Album) {
            // Its pictures too, those deleted before it included.
            $files = $record->photos()->withTrashed()->pluck('path')->all();
            $record->photos()->withTrashed()->forceDelete();
        }
        $record->forceDelete();
        array_map(Media::delete(...), $files);
    }

    /** Deletes for good what has been in it for its days, and drafts as old. Returns how many. */
    public static function wipeOld(): int
    {
        $old = collect(self::kinds())->flatMap(fn ($kind) => self::query($kind)->where('deleted_at', '<', self::since())->get()
            ->mapWithKeys(fn ($record) => [self::name($kind, $record) => $record]));
        $old->each(self::wipe(...));
        Draft::where('updated_at', '<', self::since())->delete();

        return $old->count();
    }

    public static function daysLeft(CarbonInterface $deleted): int
    {
        return max(0, (int) ceil(self::since()->diffInDays($deleted)));
    }

    private static function since(): CarbonInterface
    {
        return now()->subDays(self::DAYS);
    }

    private static function kinds(): array
    {
        return [...Panel::kinds(), 'photo', 'message'];
    }

    private static function query(string $kind): Builder
    {
        return match ($kind) {
            // A deleted album's pictures come and go with it.
            'photo' => Photo::onlyTrashed()->whereHas('album'),
            'message' => Message::onlyTrashed(),
            default => Panel::query($kind)->onlyTrashed(),
        };
    }
}
