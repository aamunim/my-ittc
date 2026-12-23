<?php

namespace App\Models\Repo;

use App\Models\Learn\Subject;
use App\Support\Local;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/** One class of a subject in the teachers' repository. Its position is its number. */
class Lecture extends Model
{
    public const MOST = 200;

    protected $table = 'repo_lectures';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['position' => 'integer'];
    }

    protected static function booted(): void
    {
        static::deleting(fn (self $lecture) => $lecture->items()->get()->each->delete());
    }

    public function subject(): BelongsTo
    {
        return $this->belongsTo(Subject::class);
    }

    /** Slides first, then in the order of their kinds. */
    public function items(): HasMany
    {
        return $this->hasMany(Item::class)->orderByRaw('case kind '.collect(array_keys(Item::KINDS))->map(fn ($kind, $i) => "when '$kind' then $i")->join(' ').' end')->orderBy('id');
    }

    /** "Class 3" */
    public function number(): string
    {
        return __('Class :n', ['n' => Local::digits($this->position)]);
    }

    public function name(): string
    {
        return $this->title ?: $this->number();
    }

    /** "slides" when they are there, "some" with other files only, or "bare". */
    public function state(): string
    {
        return $this->items->contains('kind', 'slides') ? 'slides' : ($this->items->isEmpty() ? 'bare' : 'some');
    }

    /** The classes of a subject numbered 1, 2, 3 again: in this order, or as they stand. */
    public static function renumber(int $subject, ?array $ids = null): void
    {
        $ids ??= static::where('subject_id', $subject)->orderBy('position')->orderBy('id')->pluck('id')->all();
        DB::transaction(function () use ($ids) {
            foreach (array_values($ids) as $i => $id) {
                static::whereKey($id)->where('position', '!=', $i + 1)->update(['position' => $i + 1]);
            }
        });
    }
}
