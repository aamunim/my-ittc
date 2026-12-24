<?php

namespace App\Support;

use Carbon\CarbonImmutable;

/** What the hosting account uses of its space and its number of files, as cPanel last told deploy/update.sh. */
class Hosting
{
    /** So full, in percent, that someone should look. */
    public const FULL = 85;

    /** "used" and "most" in bytes, "files" and "most_files", the "percent" of whichever is fuller, and "at". Null when cPanel did not say. What has no limit is null. */
    public static function room(): ?object
    {
        $path = storage_path('app/quota.json');
        $d = is_file($path) ? json_decode((string) file_get_contents($path), true)['result']['data'] ?? null : null;
        if (! is_array($d) || ! is_numeric($d['megabytes_used'] ?? null)) {
            return null;
        }
        $limit = fn (string $key) => is_numeric($d[$key] ?? null) && $d[$key] > 0 ? (float) $d[$key] : null;
        [$used, $most, $files, $mostFiles] = [(float) $d['megabytes_used'], $limit('megabyte_limit'), (float) ($d['inodes_used'] ?? 0), $limit('inode_limit')];

        return (object) [
            'used' => (int) ($used * 1048576), 'most' => $most ? (int) ($most * 1048576) : null, 'files' => (int) $files, 'most_files' => $mostFiles ? (int) $mostFiles : null,
            'percent' => (int) floor(100 * max($most ? $used / $most : 0, $mostFiles ? $files / $mostFiles : 0)), 'at' => CarbonImmutable::createFromTimestamp(filemtime($path), config('app.timezone')),
        ];
    }

    /** "8.1 GB of 20 GB, 120,000 files of 300,000" */
    public static function words(object $room): string
    {
        $n = fn (int $x) => Local::digits(number_format($x));

        return ($room->most ? __(':used of :most', ['used' => Local::size($room->used), 'most' => Local::size($room->most)]) : Local::size($room->used)).', '
            .($room->most_files ? __(':n files of :most', ['n' => $n($room->files), 'most' => $n($room->most_files)]) : __(':n files', ['n' => $n($room->files)]));
    }
}
