<?php

namespace App\Support;

use App\Models\Album;
use App\Models\Item;
use App\Models\Link;
use App\Models\Page;
use App\Models\Person;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/** What the Staff only panel is made of: the kinds of records and the menu. */
class Panel
{
    // An address on this site or any https one.
    public const PLACE = ['nullable', 'max:500', 'regex:~^(https://\S+|/(?!/)\S*)$~'];

    private const ICONS = ['review' => 'star', 'trainee' => 'people', 'alumni' => 'people', 'album' => 'picture', 'slide' => 'picture', 'news' => 'calendar', 'video' => 'play', 'demo' => 'play'];

    /** Every kind of record staff keep. */
    public static function kinds(): array
    {
        return [...array_keys(config('site.lists')), ...array_keys(config('site.people')), 'album', 'page', 'slide', 'news', 'link'];
    }

    public static function icon(string $kind): string
    {
        return self::ICONS[$kind] ?? 'text';
    }

    /** What a kind of record is: its model, names and fields. */
    public static function spec(string $kind): array
    {
        if ($list = config("site.lists.$kind")) {
            return ['model' => Item::class, 'column' => 'type', 'title' => 'title', 'label' => $list['label'], 'one' => $list['one'],
                'fields' => ['title', ...$list['fields'], 'published_on', 'is_published']];
        }
        if ($people = config("site.people.$kind")) {
            return ['model' => Person::class, 'column' => 'kind', 'title' => 'name', 'label' => $people['label'], 'one' => $people['one'],
                'fields' => ['name', ...$people['fields'], 'is_published']];
        }

        return match ($kind) {
            'album' => ['model' => Album::class, 'column' => null, 'title' => 'title', 'label' => 'ছবির গ্যালারি', 'one' => 'অ্যালবাম', 'fields' => ['title', 'held_on', 'is_published']],
            'page' => ['model' => Page::class, 'column' => null, 'title' => 'title', 'label' => 'পাতার লেখা', 'one' => 'পাতা', 'fields' => ['title', 'slug', 'menu', 'body', 'is_published']],
            'slide' => ['model' => Item::class, 'column' => 'type', 'title' => 'title', 'label' => 'হোম পেজের স্লাইড', 'one' => 'স্লাইড', 'fields' => ['title', 'category', 'image', 'link', 'is_pinned', 'published_on', 'is_published'],
                'own' => ['category' => ['ওপরের ছোট লেখা (যেমন ভর্তি)', 'text', 'nullable|string|max:40'], 'image' => ['বড় ছবি (চওড়া, অন্তত ১৬০০ পিক্সেল)', 'image', 'nullable|file|max:20480'], 'link' => ['কোথায় যাবে (https://… বা এই সাইটের /notices)', 'text', self::PLACE]]],
            'news' => ['model' => Item::class, 'column' => 'type', 'title' => 'title', 'label' => 'নতুন খবর', 'one' => 'খবর', 'fields' => ['title', 'link', 'position', 'published_on', 'ends_on', 'is_published'],
                'own' => ['title' => ['খবর (এক লাইনে)', 'text', 'required|string|max:200'], 'link' => ['কোথায় যাবে (https://… বা এই সাইটের /notices, না দিলেও চলে)', 'text', self::PLACE], 'ends_on' => ['কত তারিখ পর্যন্ত দেখাবে (ফাঁকা রাখলে সব সময়)', 'date', 'nullable|date_format:Y-m-d|after_or_equal:published_on']]],
            'link' => ['model' => Link::class, 'column' => null, 'title' => 'label', 'label' => 'জরুরি মেনু', 'one' => 'মেনু', 'fields' => ['label', 'url', 'ends_on', 'is_urgent', 'is_published']],
            default => abort(404),
        };
    }

    public static function query(string $kind): Builder
    {
        $spec = self::spec($kind);

        return $spec['model']::query()->when($spec['column'], fn ($q, $column) => $q->where($column, $kind));
    }

    /** Those with a Bangla text that has no English beside it: the site opens in English. */
    public static function withoutEnglish(Builder $query, array $spec): Builder
    {
        return $query->where(function ($q) use ($spec) {
            foreach (self::texts($spec) as $text) {
                $q->orWhere(fn ($q) => $q->where($text, '!=', '')->where(fn ($q) => $q->whereNull("{$text}_en")->orWhere("{$text}_en", '')));
            }
        });
    }

    public static function lacksEnglish(Model $record, array $spec): bool
    {
        return collect(self::texts($spec))->contains(fn ($text) => (string) $record->$text !== '' && (string) $record->{"{$text}_en"} === '');
    }

    private static function texts(array $spec): array
    {
        return array_values(array_intersect([$spec['title'], 'body', 'note'], $spec['fields']));
    }

    /** Those with the words in one of the columns. */
    public static function like(Builder $query, array $columns, string $words): Builder
    {
        return $query->where(function ($q) use ($columns, $words) {
            foreach (self::spellings($words) as $words) {
                $q->orWhereAny($columns, 'like', '%'.addcslashes($words, '%_\\').'%');
            }
        });
    }

    /** ড়, ঢ় and য় are one letter on some keyboards and two on others, and look the same. */
    public static function spellings(string $words): array
    {
        $two = ["\u{09A1}\u{09BC}", "\u{09A2}\u{09BC}", "\u{09AF}\u{09BC}"];
        $one = ["\u{09DC}", "\u{09DD}", "\u{09DF}"];

        return array_unique([str_replace($one, $two, $words), str_replace($two, $one, $words)]);
    }

    /** The menu: [icon, name, address, or the links under it]; null is a line between them. */
    public static function menu(): array
    {
        $list = fn (string $kind) => [self::spec($kind)['label'], route('staff.records.index', $kind)];

        return [
            ['home', 'শুরু', route('staff.dashboard')],
            ['mail', 'আসা বার্তা', route('staff.messages')],
            null,
            ['layout', 'হোম পেজ ও ডিজাইন', [['হোম পেজ সাজান', route('staff.home')], $list('slide'), $list('news'), ['ডিজাইন', route('staff.design')]]],
            ['text', ...$list('notice')],
            ['book', 'লেখা ও ফাইল', array_map($list, ['page', ...array_diff(array_keys(config('site.lists')), ['notice'])])],
            ['star', 'রিভিউ', route('staff.records.index', 'review')],
            ['people', 'প্রশিক্ষণার্থী', array_map($list, array_diff(array_keys(config('site.people')), ['review']))],
            ['picture', ...$list('album')],
            null,
            ['school', 'LMS', [
                ['সারকথা', route('staff.lms.home')],
                ['বিষয় ও পাঠ', route('staff.lms.subjects')],
                ['কোর্স ম্যাটেরিয়াল', route('staff.lms.materials')],
                ['প্রশিক্ষণার্থী', route('staff.lms.students')],
                ['শিক্ষক', route('staff.lms.teachers')],
                ['অ্যাসাইনমেন্ট', route('staff.lms.tasks')],
                ['কুইজ ও প্রশ্নব্যাংক', route('staff.lms.quizzes')],
                ['নম্বর ও ফল', route('staff.lms.grades')],
                ['প্রশ্নোত্তর', route('staff.lms.questions')],
                ['উপস্থিতি', route('staff.lms.attendance')],
                ['Practice Teaching', route('staff.lms.schools')],
                ['রুটিন', route('staff.lms.routine')],
                ['LMS সেটিং', route('staff.lms.settings')],
            ]],
            null,
            ['folder', 'ফাইলের লাইব্রেরি', route('staff.files')],
            null,
            ['calendar', 'ক্যালেন্ডার', route('staff.calendar')],
            ['eye', 'ভিজিটর', route('staff.visits')],
            ['pulse', 'সাইটের স্বাস্থ্য', route('staff.health')],
            ['tune', 'সেটিং', [['সাইটের সেটিং', route('staff.settings')], $list('link')]],
            ['clock', 'কে কী বদলেছেন', route('staff.activity')],
            ['bin', 'ট্র্যাশ', route('staff.trash')],
        ];
    }

    /** Is this the page an address of the menu opens, or one below it? */
    public static function here(string $url): bool
    {
        $now = url()->current();

        return $now === $url || (! in_array($url, [route('staff.dashboard'), route('staff.lms.home')]) && str_starts_with($now, "$url/"))
            || ($url === route('staff.records.index', 'review') && $now === route('staff.reviews.import'));
    }
}
