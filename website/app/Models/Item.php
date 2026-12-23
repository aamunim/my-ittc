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
        return ['published_on' => 'date', 'ends_on' => 'date', 'is_urgent' => 'boolean', 'is_pinned' => 'boolean', 'is_published' => 'boolean',
            'show_heading' => 'boolean', 'show_note' => 'boolean', 'show_buttons' => 'boolean', 'show_title' => 'boolean', 'show_whole' => 'boolean', 'in_news' => 'boolean', 'files' => 'array'];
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

    /** The slides: numbered ones first, then as before. */
    public function scopeInTurn(Builder $query): void
    {
        $query->orderByRaw('position is null')->orderBy('position')->orderByDesc('is_pinned')->orderByDesc('published_on')->orderByDesc('id');
    }

    /** A slide as parts/slider shows it: only what is switched on, in the page's language. */
    public function frame(): array
    {
        return [
            'image' => $this->image, 'phone' => $this->image_small, 'side' => $this->side ?: 'left', 'dark' => $this->dark ?? 90, 'whole' => $this->show_whole && $this->image,
            'heading' => $this->show_heading ? $this->t('heading') : null, 'note' => $this->show_note ? $this->t('note') : null,
            'buttons' => $this->show_buttons ? $this->buttons()->all() : [],
            'small' => $this->t('category'), 'foot' => $this->show_title ? $this->t('title') : null, 'url' => $this->href(), 'name' => $this->t('title'),
        ];
    }

    /** Is a section of staff's own on the page today? As scopeShown says it. */
    public function isLive(): bool
    {
        return $this->is_published && $this->published_on <= today() && (! $this->ends_on || $this->ends_on >= today());
    }

    /** Its buttons with a text and an address: [text, address, colour]. */
    public function buttons(): Collection
    {
        return collect([1, 2, 3])->map(fn ($n) => [$this->t("button_$n"), Site::place($this->{"button_{$n}_url"}), $this->{"button_{$n}_look"} ?: ($n === 1 ? 'gold' : 'clear')])
            ->filter(fn ($b) => filled($b[0]) && filled($b[1]))->values();
    }

    /** Questions and answers read from the first one added. */
    public function scopeAsked(Builder $query): void
    {
        $query->shown('faq')->orderByDesc('is_pinned')->orderBy('id');
    }

    /** Where its title goes: its own page when it has text (a notice always), else straight to the file or link. */
    public function href(): string
    {
        if (in_array($this->type, ['slide', 'news', 'block'])) {
            return Site::place($this->link);
        }
        if ($this->type !== 'notice' && blank($this->t('body')) && ($this->file || $this->link)) {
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

    /** A notice of the last seven days. */
    public function isNew(): bool
    {
        return (bool) $this->published_on?->gt(today()->subDays(7));
    }

    /** On the site now ("live"), before its day ("waiting"), after its last ("ended") or switched off ("off"). */
    public function state(): string
    {
        return match (true) {
            ! $this->is_published => 'off',
            $this->published_on > today() => 'waiting',
            $this->ends_on && $this->ends_on < today() => 'ended',
            default => 'live',
        };
    }

    public function scopeInState(Builder $query, string $state): void
    {
        $query->where('is_published', true);
        match ($state) {
            'waiting' => $query->whereDate('published_on', '>', today()),
            'ended' => $query->whereDate('published_on', '<=', today())->whereDate('ends_on', '<', today()),
            default => $query->whereDate('published_on', '<=', today())->where(fn ($q) => $q->whereNull('ends_on')->orWhereDate('ends_on', '>=', today())),
        };
    }

    /** Its PDFs, the one shown on its page first: [path, name]. */
    public function papers(): array
    {
        $first = $this->file ? [['path' => $this->file, 'name' => Upload::whereKey($this->file)->value('name') ?: __('The notice').'.pdf']] : [];

        return [...$first, ...($this->files ?? [])];
    }

    public function video(): ?string
    {
        return Video::id($this->link);
    }
}
