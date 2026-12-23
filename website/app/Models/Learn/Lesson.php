<?php

namespace App\Models\Learn;

use App\Models\Bilingual;
use App\Support\Local;
use App\Support\Video;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Lesson extends Model
{
    use Bilingual;

    public const KINDS = ['video' => 'Video from YouTube', 'file' => 'PDF', 'text' => 'Text only'];

    protected $table = 'learn_lessons';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['is_published' => 'boolean', 'opens_on' => 'immutable_date', 'length' => 'integer'];
    }

    public function chapter(): BelongsTo
    {
        return $this->belongsTo(Chapter::class);
    }

    public function file(): BelongsTo
    {
        return $this->belongsTo(File::class);
    }

    public function materials(): HasMany
    {
        return $this->hasMany(Material::class)->orderBy('id');
    }

    public function progress(): HasMany
    {
        return $this->hasMany(Progress::class);
    }

    /** On the site, and its day has come. */
    public function scopeOpen(Builder $query): void
    {
        $query->where('learn_lessons.is_published', true)->where(fn ($q) => $q->whereNull('learn_lessons.opens_on')->orWhere('learn_lessons.opens_on', '<=', today()->toDateString()));
    }

    public function isOpen(): bool
    {
        return $this->is_published && ! $this->opens_on?->isFuture();
    }

    /** Has it what it needs to be shown? */
    public function isWhole(): bool
    {
        return (bool) match ($this->kind) {
            'video' => Video::id((string) $this->link),
            'file' => $this->file_id,
            default => filled($this->body),
        };
    }

    public function icon(): string
    {
        return $this->kind === 'video' ? 'go' : 'file';
    }

    /** "Video, 12 min" */
    public function about(): string
    {
        $n = ['n' => Local::digits($this->length)];

        return match ($this->kind) {
            'video' => __('Video').($this->length ? ', '.__(':n min', $n) : ''),
            'file' => 'PDF'.($this->length ? ', '.__(':n pages', $n) : ''),
            default => __('Reading'),
        };
    }
}
