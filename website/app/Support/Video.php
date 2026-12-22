<?php

namespace App\Support;

class Video
{
    /** The YouTube video a link points to, or null. */
    public static function id(?string $url): ?string
    {
        $pattern = '~^https://(?:(?:www\.|m\.)?youtube\.com/(?:watch\?(?:[^#]*&)?v=|embed/|shorts/|live/)|youtu\.be/)([\w-]{11})(?![\w-])~';

        return preg_match($pattern, (string) $url, $m) ? $m[1] : null;
    }
}
