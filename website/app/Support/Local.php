<?php

namespace App\Support;

use Carbon\CarbonInterface;

/** Texts, numbers and dates in the page's language: English, or Bangla under /bn and for the staff. */
class Local
{
    private const LATIN = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

    private const BANGLA = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

    private const MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

    public static function bangla(): bool
    {
        return app()->isLocale('bn');
    }

    public static function pick(?string $english, ?string $bangla): ?string
    {
        [$first, $second] = self::bangla() ? [$bangla, $english] : [$english, $bangla];

        return filled($first) ? $first : $second;
    }

    public static function digits(string|int|float|null $text): string
    {
        return self::bangla() ? str_replace(self::LATIN, self::BANGLA, (string) $text) : self::latin($text);
    }

    public static function latin(string|int|float|null $text): string
    {
        return str_replace(self::BANGLA, self::LATIN, (string) $text);
    }

    /** ৳15,000 and, for lakhs, ৳1,50,000. */
    public static function money(int|float $taka): string
    {
        $paisa = is_float($taka) && $taka != (int) $taka ? substr(sprintf('%.2f', $taka), -3) : '';

        return '৳'.self::digits(preg_replace('/\B(?=(\d\d)*\d{3}$)/', ',', (string) (int) $taka).$paisa);
    }

    public static function date(?CarbonInterface $date): string
    {
        return $date ? self::shortDate($date).' '.self::digits($date->year) : '';
    }

    /** A file's size: ১.২ MB */
    public static function size(int $bytes): string
    {
        return match (true) {
            $bytes < 1_048_576 => self::digits((int) ceil($bytes / 1024)).' KB',
            $bytes < 1_073_741_824 => self::digits(number_format($bytes / 1_048_576, 1)).' MB',
            default => self::digits(number_format($bytes / 1_073_741_824, 1)).' GB',
        };
    }

    /** A length of time: "45 s", "4 min 10 s", "2 h 5 min". */
    public static function span(int $seconds): string
    {
        [$h, $m, $s] = [intdiv($seconds, 3600), intdiv($seconds, 60) % 60, $seconds % 60];
        $parts = $h ? [':n h' => $h, ':n min' => $m] : [':n min' => $m, ':n s' => $m >= 10 ? 0 : $s];

        return collect($parts)->filter()->map(fn ($n, $of) => __($of, ['n' => self::digits($n)]))->join(' ') ?: __(':n s', ['n' => self::digits($s)]);
    }

    /** "Sun" */
    public static function weekday(CarbonInterface $day): string
    {
        $name = Learn::day($day);

        return self::bangla() ? str_replace('বার', '', $name) : mb_substr($name, 0, 3);
    }

    public static function shortDate(CarbonInterface $date): string
    {
        return self::digits($date->day).' '.(self::bangla() ? self::MONTHS[$date->month - 1] : $date->format('F'));
    }
}
