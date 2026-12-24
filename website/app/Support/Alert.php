<?php

namespace App\Support;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Mail;

/** An email to the office when something on the server needs a person. */
class Alert
{
    /** The same one ($key) not again within these hours. */
    public static function send(string $key, int $hours, string $subject, string $text): void
    {
        // The database itself may be what is broken.
        $to = config('backup.alert') ?: rescue(fn () => app(Site::class)->get('email'));
        if (! $to || rescue(fn () => Cache::has("alert-$key"), false)) {
            return;
        }
        rescue(function () use ($to, $key, $hours, $subject, $text) {
            Mail::raw($text, fn ($mail) => $mail->to($to)->subject($subject));
            Cache::put("alert-$key", 1, now()->addHours($hours));
        });
    }
}
