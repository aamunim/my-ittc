<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Sections staff make themselves, and the lists of the home page as lists of any length. */
return new class extends Migration
{
    // What the settings said until now, where staff had not changed them: key => [Bangla, English].
    private const WERE = [
        'stat_1' => ['২০০২', '2002'], 'stat_1_text' => ['প্রতিষ্ঠার সাল', 'Year founded'],
        'resource_1' => ['আদর্শ পাঠ পরিকল্পনা', 'Model lesson plans'], 'resource_1_url' => ['/lesson-plans'], 'resource_1_note' => ['বিষয় ধরে সাজানো', 'Arranged by subject'],
        'resource_2' => ['শিক্ষা উপকরণ', 'Teaching aids'], 'resource_2_url' => ['/teaching-aids'], 'resource_2_note' => ['ছবি আর বানানোর নিয়ম', 'Pictures and how to make them'],
        'resource_3' => ['পাঠদানের ভিডিও', 'Practice teaching videos'], 'resource_3_url' => ['/practice-demos'], 'resource_3_note' => ['প্রশিক্ষণার্থীদের ডেমো ক্লাস', 'Demo classes by trainees'],
        'resource_4' => ['প্রশ্ন ব্যাংক', 'Question bank'], 'resource_4_url' => ['/question-bank'], 'resource_4_note' => ['বি.এড-এর আগের বছরের প্রশ্ন', 'B.Ed. questions of past years'],
        'fee_admission' => ['5000'], 'fee_semester' => ['15000'],
    ];

    public function up(): void
    {
        Schema::table('items', function (Blueprint $table) {
            foreach (['layout', 'ground', 'gap', 'place'] as $look) {
                $table->string($look, 10)->nullable();
            }
            $table->text('cards')->nullable();
        });

        // The old settings stay as they are; only where staff had changed one is there something to carry over.
        $saved = DB::table('settings')->pluck('value', 'key')->all();
        $changed = fn (string $start) => collect($saved)->keys()->contains(fn ($key) => preg_match("/^{$start}_/", $key));
        $own = fn (string $key) => array_key_exists($key, $saved) ? $saved[$key] : (self::WERE[$key][0] ?? null);
        $both = function (string $from, string $to) use ($saved, $own) {
            $same = $own($from) === (self::WERE[$from][0] ?? null);

            return [$to => $own($from), "{$to}_en" => array_key_exists("{$from}_en", $saved) ? $saved["{$from}_en"] : ($same ? self::WERE[$from][1] ?? null : null)];
        };
        $lists = [];
        if ($changed('stat')) {
            $lists['stats_rows'] = collect([1 => '', 2 => 'batch', 3 => 'fee', 4 => 'rating'])->map(function ($from, $n) use ($both) {
                $number = $both("stat_$n", 'number');

                // A text of its own counted only beside a number of its own.
                return filled($number['number']) || filled($number['number_en']) ? $number + $both("stat_{$n}_text", 'text') : ($from ? ['from' => $from] : []);
            });
        }
        if ($changed('resource')) {
            $lists['resources_rows'] = collect(['page', 'stack', 'film', 'open'])->map(fn ($icon, $i) => $both('resource_'.($i + 1), 'text') + $both('resource_'.($i + 1).'_note', 'note') + ['url' => $own('resource_'.($i + 1).'_url'), 'icon' => $icon])
                ->filter(fn ($row) => (filled($row['text']) || filled($row['text_en'])) && filled($row['url']));
        }
        if (array_intersect(['fee_admission', 'fee_semester'], array_keys($saved))) {
            $lists['fees_rows'] = collect([['text' => 'ভর্তি', 'text_en' => 'Admission', 'amount' => $own('fee_admission')], ['text' => '১ম সেমিস্টার', 'text_en' => '1st semester', 'amount' => $own('fee_semester')], ['text' => '২য় সেমিস্টার', 'text_en' => '2nd semester', 'amount' => $own('fee_semester')]])
                ->map(fn ($row) => ['amount' => (string) (int) $row['amount']] + $row);
        }
        foreach ($lists as $key => $rows) {
            $rows = $rows->map(fn ($row) => array_filter($row, filled(...)))->filter()->values();
            DB::table('settings')->insertOrIgnore(['key' => $key, 'value' => $rows->toJson(JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        }
    }

    public function down(): void
    {
        Schema::table('items', fn (Blueprint $table) => $table->dropColumn(['layout', 'ground', 'gap', 'place', 'cards']));
        DB::table('settings')->whereIn('key', ['stats_rows', 'resources_rows', 'fees_rows'])->delete();
    }
};
