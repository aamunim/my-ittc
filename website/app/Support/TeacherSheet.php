<?php

namespace App\Support;

use App\Http\Controllers\Learn\LoginController;
use App\Models\Learn\Subject;
use App\Models\Learn\Teacher;
use RuntimeException;

/** Teachers from an Excel sheet. Nothing is saved here. */
class TeacherSheet
{
    public const MOST = 50;

    private const HEADS = ['name_en' => 'name.*(english|en\b)|english|নাম.*ইংরেজি|ইংরেজি', 'name' => 'name|teacher|নাম|শিক্ষক', 'phone' => 'mobile|phone|contact|মোবাইল|ফোন', 'subjects' => 'subject|বিষয়|বিষয়'];

    /**
     * "new": name, name_en, phone, subjects (ids) and teaches (their names); "twice", how many are here already; "wrong", why a row is left out; "lost", names of subjects there are none of.
     *
     * @param  list<list<string>>  $sheet
     */
    public static function read(array $sheet): object
    {
        $at = [];
        foreach (array_shift($sheet) as $i => $head) {
            foreach (self::HEADS as $name => $words) {
                if (! isset($at[$name]) && preg_match("/^($words)/iu", trim($head))) {
                    $at[$name] = $i;
                    break;
                }
            }
        }
        if (! isset($at['phone']) || (! isset($at['name']) && ! isset($at['name_en']))) {
            throw new RuntimeException(__('The first row must have the headings: Name and Mobile number. Use the empty file as a pattern.'));
        }
        $plain = fn (?string $text) => mb_strtolower(preg_replace('/\s+/u', ' ', trim(Panel::spellings((string) $text)[0])));
        $subjects = Subject::all()->flatMap(fn ($s) => [$plain($s->name) => $s, $plain($s->name_en) => $s])->forget('');
        $seen = Teacher::pluck('id', 'phone')->all();
        $new = $wrong = $lost = [];
        $twice = 0;
        foreach ($sheet as $row) {
            $cell = fn (string $name) => isset($at[$name]) ? $row[$at[$name]] : '';
            $name = $cell('name') ?: $cell('name_en');
            // Excel drops the first zero of a number.
            $phone = LoginController::phone(preg_replace('/^1(?=\d{9}$)/', '01', Local::latin($cell('phone'))));
            if ($name === '' || ! $phone || mb_strlen($name) > 200 || mb_strlen($cell('name_en')) > 200) {
                $wrong[] = ($name === '' ? __('A row without a name') : mb_strimwidth($name, 0, 60, '…')).($name !== '' && ! $phone ? ': '.__('the mobile number is not right') : '');

                continue;
            }
            if (isset($seen[$phone])) {
                $twice++;

                continue;
            }
            $seen[$phone] = true;
            $teaches = [];
            foreach (preg_split('/[,;\n]+/u', $cell('subjects'), flags: PREG_SPLIT_NO_EMPTY) as $one) {
                $found = $subjects->get($plain($one));
                $found ? $teaches[$found->id] = $found->t('name') : ($plain($one) !== '' && $lost[trim($one)] = true);
            }
            $new[] = ['name' => $name, 'name_en' => $cell('name_en') ?: null, 'phone' => $phone, 'subjects' => array_keys($teaches), 'teaches' => array_values($teaches)];
        }
        if (count($new) > self::MOST) {
            throw new RuntimeException(__('Up to :x rows at a time. Give the rest next time.', ['x' => Local::digits(self::MOST)]));
        }
        if (! $new && ! $wrong && ! $twice) {
            throw new RuntimeException(__('No teachers were found under the headings.'));
        }

        return (object) ['new' => $new, 'twice' => $twice, 'wrong' => $wrong, 'lost' => array_keys($lost)];
    }
}
