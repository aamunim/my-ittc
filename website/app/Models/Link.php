<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

class Link extends Model
{
    use Bilingual;

    protected $guarded = [];

    protected $attributes = ['is_published' => true];

    protected function casts(): array
    {
        return ['ends_on' => 'date', 'is_urgent' => 'boolean', 'is_published' => 'boolean'];
    }

    public function scopeShown(Builder $query): void
    {
        $query->where('is_published', true)
            ->where(fn (Builder $q) => $q->whereNull('ends_on')->orWhereDate('ends_on', '>=', today()));
    }

    public function href(): string
    {
        return str_starts_with($this->url, '/') ? url($this->url) : $this->url;
    }
}
