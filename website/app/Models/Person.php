<?php

namespace App\Models;

use App\Support\Video;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Person extends Model
{
    use Bilingual, SoftDeletes;

    protected $table = 'people';

    protected $guarded = [];

    protected $attributes = ['is_published' => true];

    protected function casts(): array
    {
        return ['is_pinned' => 'boolean', 'is_published' => 'boolean', 'rating' => 'integer'];
    }

    public function scopeShown(Builder $query, string $kind): void
    {
        $query->where('kind', $kind)->where('is_published', true);
    }

    /** Reviews: the pinned ones first, then the newest. */
    public function scopeNewest(Builder $query): void
    {
        $query->orderByDesc('is_pinned')->orderByDesc('id');
    }

    public function video(): ?string
    {
        return Video::id($this->link);
    }
}
