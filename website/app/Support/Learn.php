<?php

namespace App\Support;

use App\Models\Learn\Student;
use App\Models\Learn\Teacher;
use Carbon\CarbonInterface;
use Illuminate\Support\HtmlString;

/** The LMS's settings, and who is signed in to it. */
class Learn
{
    // What it does when a fee is overdue, and the parts that "limit" can leave open.
    public const ACTS = ['none' => 'কিছুই হবে না', 'remind' => 'শুধু মনে করিয়ে দেবে', 'limit' => 'কিছু অংশ বন্ধ থাকবে', 'lock' => 'পুরো LMS বন্ধ'];

    public const PARTS = ['lesson' => 'পাঠ আর কোর্স ম্যাটেরিয়াল', 'submit' => 'অ্যাসাইনমেন্ট জমা', 'quiz' => 'কুইজ', 'result' => 'নম্বর ও ফল'];

    public const STATES = ['off' => 'বন্ধ', 'test' => 'পরীক্ষা', 'on' => 'সবার জন্য চালু'];

    public const LATE = ['ok' => 'নেওয়া হবে, নম্বর কাটবে না', 'cut' => 'নেওয়া হবে, দিনে ৫% কাটবে', 'no' => 'নেওয়া হবে না'];

    public const CUT = 5; // percent for each day

    // The hosting takes no larger form than 28 MB.
    public const MOST = 24;

    /** off, test (teachers and the listed trainees) or on. */
    public static function state(): string
    {
        $state = self::raw('state');

        return isset(self::STATES[$state]) ? $state : 'off';
    }

    /** May this one come in now? */
    public static function lets(Student|Teacher $who): bool
    {
        return match (self::state()) {
            'on' => true,
            'test' => $who->isTeacher() || in_array(mb_strtoupper($who->code), self::testers()),
            default => false,
        };
    }

    /** The roll numbers that may try it before it opens. */
    public static function testers(): array
    {
        return array_values(array_unique(array_filter(preg_split('/[\s,;]+/u', mb_strtoupper(Local::latin(self::raw('testers')))))));
    }

    /** The rule for overdue fees: act, days, min and the parts left open. */
    public static function fee(): array
    {
        $rule = json_decode((string) self::raw('fee'), true) ?: [];

        return [
            'act' => isset(self::ACTS[$rule['act'] ?? '']) ? $rule['act'] : 'remind',
            'days' => (int) ($rule['days'] ?? 15),
            'min' => (int) ($rule['min'] ?? 1000),
            'open' => array_values(array_intersect(array_keys(self::PARTS), $rule['open'] ?? ['lesson', 'submit'])),
        ];
    }

    /** May teachers add lessons and materials to their own subjects? */
    public static function teachersAdd(): bool
    {
        return self::raw('teachers_add') === '1';
    }

    /** May a trainee hide their name from classmates in a question? */
    public static function anonymous(): bool
    {
        return self::raw('anonymous') !== '0';
    }

    /** What happens to work handed in late: taken as it is, a part of the marks cut for each day, or not taken. */
    public static function late(): string
    {
        $late = self::raw('late');

        return isset(self::LATE[$late]) ? $late : 'cut';
    }

    /** At most so many MB in one submission. */
    public static function cap(): int
    {
        return min(self::MOST, max(1, (int) (self::raw('cap') ?: 10)));
    }

    public static function raw(string $key): ?string
    {
        return app(Site::class)->raw("learn_$key");
    }

    public static function save(string $key, ?string $value): void
    {
        app(Site::class)->save("learn_$key", $value);
    }

    /** What a trainee owes late, in words: without the amount while MY ITTC covers the fee amounts (its Settings → The students' app). */
    public static function lateText(Student $me): string
    {
        $days = ['days' => Local::digits($me->lateDays())];

        return self::raw('hide_fees') === '1' ? __('Your fee is :days days overdue', $days) : __(':amount is :days days overdue', ['amount' => Local::money($me->overdue)] + $days);
    }

    /** Why the LMS is closed to them. */
    public static function lockText(Student $me): string
    {
        return self::raw('hide_fees') === '1' ? __('Your fee is overdue. It opens by itself about a minute after you pay.') : __(':amount is overdue. It opens by itself about a minute after you pay.', ['amount' => Local::money($me->overdue)]);
    }

    public static function payText(Student $me): string
    {
        return self::raw('hide_fees') === '1' ? __('Pay now') : __('Pay :amount', ['amount' => Local::money($me->overdue)]);
    }

    /** The one signed in to the LMS: set by EnsureLearner. */
    public static function me(): Student|Teacher|null
    {
        return request()->attributes->get('learner');
    }

    /** Shown inside the MY ITTC app? Then the app has its own frame around the page. */
    public static function inApp(): bool
    {
        return str_contains((string) request()->userAgent(), 'MyIttcApp/');
    }

    /** The menu: [icon, name, route]. */
    public static function menu(): array
    {
        return self::me()->isTeacher() ? [
            ['home', __('Today'), 'learn.today'],
            ['pen', __('Assignments'), 'learn.work'],
            ['quiz', __('Quizzes'), 'learn.quizzes'],
            ['mark', __('Marks'), 'learn.marks'],
            ['chat', __('Questions'), 'learn.questions'],
            ['book', __('My subjects'), 'learn.subjects'],
            ['school', __('Observe'), 'learn.teaching'],
            ['file', __('Materials'), 'learn.materials'],
        ] : [
            ['home', __('Today'), 'learn.today'],
            ['book', __('Subjects'), 'learn.subjects'],
            ['file', __('Materials'), 'learn.materials'],
            ['pen', __('Assignments'), 'learn.work'],
            ['quiz', __('Quizzes'), 'learn.quizzes'],
            ['chat', __('Q&A'), 'learn.questions'],
            ['mark', __('Marks'), 'learn.marks'],
            ['school', __('Practice Teaching'), 'learn.teaching'],
        ];
    }

    /** Is this the menu's page now, or one below it? */
    public static function here(string $route): bool
    {
        return $route === 'learn.today' ? url()->current() === route($route) : str_starts_with(url()->current().'/', route($route).'/');
    }

    /** Sunday, or রবিবার. */
    public static function day(CarbonInterface|int $day): string
    {
        return __(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][is_int($day) ? $day : $day->dayOfWeek]);
    }

    /** Plain text as it was typed: its paragraphs, lines that begin with a dash as a list, and links. */
    public static function text(?string $text): HtmlString
    {
        $html = '';
        foreach (preg_split('/\R{2,}/u', trim((string) $text)) as $part) {
            $lines = preg_split('/\R/u', $part);
            $list = $lines && collect($lines)->every(fn ($l) => preg_match('/^\s*[-•*]\s+/u', $l));
            $lines = array_map(fn ($l) => preg_replace('~https://[^\s<]+[^\s<.,;:!?)।]~u', '<a href="$0" target="_blank" rel="noopener noreferrer">$0</a>', e($list ? preg_replace('/^\s*[-•*]\s+/u', '', $l) : $l)), $lines);
            $html .= $part === '' ? '' : ($list ? '<ul><li>'.implode('</li><li>', $lines).'</li></ul>' : '<p>'.implode('<br>', $lines).'</p>');
        }

        return new HtmlString($html);
    }
}
