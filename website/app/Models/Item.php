<?php

namespace App\Models;

use App\Support\Local;
use App\Support\Media;
use App\Support\Site;
use App\Support\Video;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Collection;

class Item extends Model
{
    use Bilingual, SoftDeletes;

    protected $guarded = [];

    protected $attributes = ['is_published' => true];

    protected function casts(): array
    {
        return ['published_on' => 'date', 'ends_on' => 'date', 'is_urgent' => 'boolean', 'is_pinned' => 'boolean', 'is_published' => 'boolean'];
    }

    /** What visitors see: published, dated today or before, and not past its last day. */
    public function scopeShown(Builder $query, string $type): void
    {
        $query->where('type', $type)->where('is_published', true)->whereDate('published_on', '<=', today())
            ->where(fn ($q) => $q->whereNull('ends_on')->orWhereDate('ends_on', '>=', today()));
    }

    public function scopeNewest(Builder $query): void
    {
        $query->orderByDesc('is_pinned')->orderByDesc('published_on')->orderByDesc('id');
    }

    /** The news strip: numbered ones first, then the newest. */
    public function scopeInOrder(Builder $query): void
    {
        $query->orderByRaw('position is null')->orderBy('position')->orderByDesc('published_on')->orderByDesc('id');
    }

    /** Questions and answers read from the first one added. */
    public function scopeAsked(Builder $query): void
    {
        $query->shown('faq')->orderByDesc('is_pinned')->orderBy('id');
    }

    /** Where its title goes: its own page when it has text, else straight to the file or link. */
    public function href(): string
    {
        if (in_array($this->type, ['slide', 'news'])) {
            return Site::place($this->link);
        }
        if (blank($this->t('body')) && ($this->file || $this->link)) {
            return $this->file ? Media::url($this->file) : $this->link;
        }

        return route('item', [config("site.lists.$this->type.path"), $this]);
    }

    /**
     * The categories in use: key => [label, n]. The key, which names one in an address, is its Bangla,
     * or its English when there is no Bangla.
     */
    public static function categories(string $type): Collection
    {
        return static::shown($type)->where(fn ($q) => $q->whereNotNull('category')->orWhereNotNull('category_en'))
            ->selectRaw('category, category_en, count(*) as n')->groupBy('category', 'category_en')
            ->orderBy('category')->orderBy('category_en')->get()
            ->groupBy(fn ($item) => $item->categoryKey())
            ->map(fn ($same) => [
                'label' => Local::pick($same->pluck('category_en')->filter()->first(), $same[0]->category),
                'n' => (int) $same->sum('n'),
            ]);
    }

    public function categoryKey(): ?string
    {
        return $this->category ?? $this->category_en;
    }

    public function scopeInCategory(Builder $query, string $key): void
    {
        $query->where(fn ($q) => $q->where('category', $key)->orWhere(fn ($q) => $q->whereNull('category')->where('category_en', $key)));
    }

    public function video(): ?string
    {
        return Video::id($this->link);
    }
}
