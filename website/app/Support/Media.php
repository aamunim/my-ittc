<?php

namespace App\Support;

use App\Models\Upload;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;

/** Uploaded pictures and PDFs, in storage/app/public. Names are random: never the visitor's own. */
class Media
{
    public static function url(string $path): string
    {
        return Storage::disk('public')->url($path);
    }

    /**
     * A picture as WebP, no larger than needed. Drawing it anew drops everything else in the file,
     * such as where a phone took it.
     */
    public static function webp(string $file, int $max = 2000): string
    {
        $size = @getimagesize($file);
        if (! $size || ! in_array($size[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) {
            throw new RuntimeException(__('The picture could not be read. Use JPG, PNG or WebP.'));
        }
        [$w, $h] = $size;
        if ($w * $h > 36_000_000) {
            throw new RuntimeException(__('The picture is too large. Use one under 36 megapixels.'));
        }
        ini_set('memory_limit', '512M');
        $from = @imagecreatefromstring((string) file_get_contents($file));
        if (! $from) {
            throw new RuntimeException(__('The picture could not be read. Use another one.'));
        }
        $turn = $size[2] === IMAGETYPE_JPEG && function_exists('exif_read_data') ? (@exif_read_data($file)['Orientation'] ?? 1) : 1;
        $scale = min(1, $max / max($w, $h));
        $to = imagecreatetruecolor(max(1, (int) round($w * $scale)), max(1, (int) round($h * $scale)));
        imagealphablending($to, false);
        imagesavealpha($to, true);
        imagecopyresampled($to, $from, 0, 0, 0, 0, imagesx($to), imagesy($to), $w, $h);
        $angle = [3 => 180, 6 => -90, 8 => 90][$turn] ?? 0;
        if ($angle) {
            $to = imagerotate($to, $angle, 0);
        }
        ob_start();
        imagewebp($to, null, 82);

        return ob_get_clean();
    }

    public static function image(string $file, int $max = 2000): string
    {
        $path = 'images/'.Str::lower(Str::random(24)).'.webp';
        Storage::disk('public')->put($path, self::webp($file, $max));

        return $path;
    }

    /** width="…" height="…" of a picture, which keep its place until it arrives. */
    public static function size(string $path): string
    {
        $file = Storage::disk('public')->path($path);

        return is_file($file) ? (getimagesize($file) ?: [3 => ''])[3] : '';
    }

    public static function pdf(string $file): string
    {
        if (file_get_contents($file, length: 5) !== '%PDF-') {
            throw new RuntimeException(__('The file is not a PDF.'));
        }
        $path = 'files/'.Str::lower(Str::random(24)).'.pdf';
        Storage::disk('public')->put($path, fopen($file, 'r'));

        return $path;
    }

    /** Deletes a file that is used nowhere any more. Says whether it did. */
    public static function delete(?string $path): bool
    {
        if (! $path || ! preg_match('~^(images|files)/[a-z0-9]+\.(webp|pdf)$~', $path) || Library::isUsed($path)) {
            return false;
        }
        Upload::whereKey($path)->delete();

        return Storage::disk('public')->exists($path) && Storage::disk('public')->delete($path);
    }
}
