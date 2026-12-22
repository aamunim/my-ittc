<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

/** The texts of a record or of a group of settings as they were before a change. */
class Version extends Model
{
    public const UPDATED_AT = null;

    private const KEPT = 20;

    protected $guarded = [];

    protected function casts(): array
    {
        return ['data' => 'array', 'changed' => 'array'];
    }

    /**
     * @param  array<string, ?string>  $before  every text as it was
     * @param  array<string, string>  $changed  those that changed: key => label
     */
    public static function keep(string $subject, array $before, array $changed): void
    {
        if (! $changed) {
            return;
        }
        static::create(['subject' => $subject, 'data' => $before, 'changed' => $changed, 'staff_name' => mb_substr(session('staff.name'), 0, 255)]);
        $old = static::where('subject', $subject)->latest('id')->skip(self::KEPT)->take(100)->pluck('id');
        static::whereKey($old)->delete();
    }

    public static function of(string $subject): Collection
    {
        return static::where('subject', $subject)->latest('id')->get();
    }
}
