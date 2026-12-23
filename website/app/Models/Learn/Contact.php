<?php

namespace App\Models\Learn;

use App\Support\Local;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Collection;

/** A phone call to a trainee, or a note about one. For staff only: nothing under /learn may show it. */
class Contact extends Model
{
    protected $table = 'learn_contacts';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['again_on' => 'immutable_date'];
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    /** Who was spoken to: [key => name]. */
    public static function spoke(): array
    {
        return ['trainee' => __('Spoke to the trainee'), 'home' => __('Spoke to the family'), 'none' => __('Nobody answered')];
    }

    /** The last call to each trainee, by the trainee's id. A new call puts the date of the one before it to rest. */
    public static function last(): Collection
    {
        return static::whereIn('id', static::where('kind', 'call')->groupBy('student_id')->selectRaw('max(id)'))->get()->keyBy('student_id');
    }

    /** Is it time to call again? */
    public function isDue(): bool
    {
        return $this->again_on !== null && $this->again_on->lte(today());
    }

    /** "Nobody answered, 3 January, by …" */
    public function said(): string
    {
        return collect([$this->kind === 'call' ? self::spoke()[$this->spoke] ?? null : __('Note'), Local::date($this->created_at), $this->who])->filter()->join(', ');
    }
}
