<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class Photo extends Model
{
    use Bilingual, SoftDeletes;

    protected $guarded = [];

    protected $attributes = ['is_pinned' => false];

    protected function casts(): array
    {
        return ['is_pinned' => 'boolean'];
    }

    public function album(): BelongsTo
    {
        return $this->belongsTo(Album::class);
    }
}
