<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Collection;

class Album extends Model
{
    use Bilingual, SoftDeletes;

    protected $guarded = [];

    protected $attributes = ['is_published' => true];

    protected function casts(): array
    {
        return ['held_on' => 'date', 'is_published' => 'boolean'];
    }

    public function photos(): HasMany
    {
        return $this->hasMany(Photo::class)->orderBy('id')->chaperone();
    }

    /** Its first picture. */
    public function cover(): HasOne
    {
        return $this->hasOne(Photo::class)->oldestOfMany();
    }

    /** For the home page: the pinned pictures, then some of each of the newest albums (or of those chosen), album by album. */
    public static function pictures(int $count, array $chosen = []): Collection
    {
        $albums = $chosen ? static::shown()->whereKey($chosen)->with('photos')->get()->sortBy(fn ($a) => array_search($a->id, $chosen))->values() : null;
        $chosen = $albums?->modelKeys();
        if (! $chosen) {
            $albums = static::shown()->limit($count)->with('photos')->get();
        }
        $pinned = Photo::where('is_pinned', true)->whereHas('album', fn ($q) => $q->shown()->when($chosen, fn ($q) => $q->whereKey($chosen)))->with('album')->latest('id')->limit($count)->get();
        $others = $albums->flatMap(fn ($album, $at) => $album->photos->where('is_pinned', false)->values()
            ->map(fn ($photo, $turn) => ['photo' => $photo, 'turn' => $turn, 'at' => $at]));

        return $pinned->toBase()->concat($others->toBase()->sortBy([['turn', 'asc'], ['at', 'asc']])->take($count - $pinned->count())
            ->sortBy([['at', 'asc'], ['turn', 'asc']])->pluck('photo'));
    }

    public function scopeShown(Builder $query): void
    {
        $query->where('is_published', true)->has('photos')->orderByDesc('held_on')->orderByDesc('id');
    }
}
