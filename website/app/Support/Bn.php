<?php

namespace App\Support;

use Carbon\CarbonInterface;

/** Bangla numbers and dates. */
class Bn
{
    private const MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

    public static function digits(string|int|float $text): string
    {
        return strtr((string) $text, ['0' => '০', '1' => '১', '2' => '২', '3' => '৩', '4' => '৪', '5' => '৫', '6' => '৬', '7' => '৭', '8' => '৮', '9' => '৯']);
    }

    /** ৳১৫,০০০ and, for lakhs, ৳১,৫০,০০০. */
    public static function money(int $taka): string
    {
        return '৳'.self::digits(preg_replace('/\B(?=(\d\d)*\d{3}$)/', ',', (string) $taka));
    }

    public static function date(?CarbonInterface $date): string
    {
        return $date ? self::digits($date->day).' '.self::MONTHS[$date->month - 1].' '.self::digits($date->year) : '';
    }

    public static function shortDate(CarbonInterface $date): string
    {
        return self::digits($date->day).' '.self::MONTHS[$date->month - 1];
    }
}
