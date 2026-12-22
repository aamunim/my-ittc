<?php

namespace App\Models\Learn;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Batch extends Model
{
    protected $table = 'learn_batches';

    protected $guarded = [];

    public function students(): HasMany
    {
        return $this->hasMany(Student::class);
    }

    /** The batch of this course and name, made when it is new; null when MY ITTC gives neither. */
    public static function named(?string $course, ?string $name): ?self
    {
        $of = ['course' => mb_substr(trim((string) $course), 0, 150), 'name' => mb_substr(trim((string) $name), 0, 150)];

        return implode('', $of) === '' ? null : static::firstOrCreate($of);
    }

    public function label(): string
    {
        return implode(', ', array_filter([$this->course, $this->name], filled(...)));
    }
}
