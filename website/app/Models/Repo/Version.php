<?php

namespace App\Models\Repo;

use App\Models\Learn\File;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One file of an item, and who gave it. */
class Version extends Model
{
    protected $table = 'repo_versions';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['teacher_id' => 'integer'];
    }

    protected static function booted(): void
    {
        static::deleted(fn (self $version) => $version->file?->delete());
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(Item::class);
    }

    public function file(): BelongsTo
    {
        return $this->belongsTo(File::class);
    }

    /** It can be looked at in the browser. */
    public function opens(): bool
    {
        return $this->file->ext === 'pdf' || $this->file->isPicture() || $this->file->isSound();
    }
}
