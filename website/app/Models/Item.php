<?php

namespace App\Models;

use App\Support\Media;
use App\Support\Video;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

class Item extends Model
{
    protected $guarded = [];

    protected $attributes = ['is_published' => true];

    protected function casts(): array
    {
        return ['published_on' => 'date', 'is_urgent' => 'boolean', 'is_pinned' => 'boolean', 'is_published' => 'boolean'];
    }

    /** What visitors see: published, and dated today or before. */
    public function scopeShown(Builder $query, string $type): void
    {
        $query->where('type', $type)->where('is_published', true)->whereDate('published_on', '<=', today());
    }

    public function scopeNewest(Builder $query): void
    {
        $query->orderByDesc('is_pinned')->orderByDesc('published_on')->orderByDesc('id');
    }

    /** Questions and answers read from the first one added. */
    public function scopeAsked(Builder $query): void
    {
        $query->shown('faq')->orderByDesc('is_pinned')->orderBy('id');
    }

    /** Where its title goes: its own page when it has text, else straight to the file or link. */
    public function href(): string
    {
        if ($this->type === 'slide') {
            return str_starts_with($this->link, '/') ? url($this->link) : $this->link;
        }
        if (blank($this->body) && ($this->file || $this->link)) {
            return $this->file ? Media::url($this->file) : $this->link;
        }

        return route('item', [config("site.lists.$this->type.path"), $this]);
    }

    public function video(): ?string
    {
        return Video::id($this->link);
    }
}
