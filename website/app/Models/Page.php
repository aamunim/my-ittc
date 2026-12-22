<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

class Page extends Model
{
    use Bilingual;

    protected $guarded = [];

    protected $attributes = ['is_published' => true];

    protected function casts(): array
    {
        return ['is_system' => 'boolean', 'is_published' => 'boolean'];
    }

    public function scopeShown(Builder $query): void
    {
        $query->where('is_published', true);
    }
}
