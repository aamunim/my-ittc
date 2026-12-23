<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Activity extends Model
{
    public const UPDATED_AT = null;

    protected $guarded = [];

    /** Records what the signed-in staff member did. */
    public static function log(string $action, string $subject): void
    {
        $staff = session('staff');
        static::create([
            'staff_id' => $staff['id'],
            'staff_name' => mb_substr($staff['name'], 0, 255),
            'action' => $action,
            'subject' => mb_substr($subject, 0, 255),
        ]);
    }

    /** The same, for what saves itself many times: written once in half an hour. */
    public static function often(string $action, string $subject): void
    {
        static::where(['staff_id' => session('staff')['id'], 'action' => $action, 'subject' => mb_substr($subject, 0, 255)])->where('created_at', '>', now()->subMinutes(30))->exists() || static::log($action, $subject);
    }
}
