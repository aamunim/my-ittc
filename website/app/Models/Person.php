<?php

namespace App\Models;

use App\Support\Video;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

class Person extends Model
{
    use Bilingual;

    protected $table = 'people';

    protected $guarded = [];

    protected $attributes = ['is_published' => true];

    protected function casts(): array
    {
        return ['is_published' => 'boolean', 'rating' => 'integer'];
    }

    public function scopeShown(Builder $query, string $kind): void
    {
        $query->where('kind', $kind)->where('is_published', true);
    }

    public function video(): ?string
    {
        return Video::id($this->link);
    }
}
