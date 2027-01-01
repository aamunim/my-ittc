<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

/** A Google Meet room made here, with a teacher's account. A class is held in it while it has its link. */
class Meet extends Model
{
    protected $table = 'learn_meets';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['is_auto' => 'boolean', 'is_recorded' => 'boolean'];
    }

    public static function at(?string $link): ?self
    {
        return $link ? static::firstWhere('link', $link) : null;
    }

    /**
     * The rooms of these classes of one day, as ClassTime::days() gives them.
     *
     * @return Collection<string, self> by link
     */
    public static function among(Collection $classes): Collection
    {
        $links = $classes->pluck('link')->filter()->unique();

        return $links->isEmpty() ? collect() : static::whereIn('link', $links->values())->get()->keyBy('link');
    }

    public function account(): ?GoogleAccount
    {
        return GoogleAccount::firstWhere('teacher_id', $this->teacher_id);
    }
}
