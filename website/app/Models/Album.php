<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Album extends Model
{
    use Bilingual;

    protected $guarded = [];

    protected $attributes = ['is_published' => true];

    protected function casts(): array
    {
        return ['held_on' => 'date', 'is_published' => 'boolean'];
    }

    public function photos(): HasMany
    {
        return $this->hasMany(Photo::class)->orderBy('id');
    }

    public function scopeShown(Builder $query): void
    {
        $query->where('is_published', true)->has('photos')->orderByDesc('held_on')->orderByDesc('id');
    }
}
