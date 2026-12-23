<?php

namespace App\Support;

use App\Models\Learn\BankQuestion;
use App\Models\Learn\Subject;
use Illuminate\Support\Collection;
use RuntimeException;

/** Questions of the bank to and from an Excel sheet. Nothing is saved here. */
class BankSheet
{
    // The heading of each column begins with one of these.
    private const HEADS = [
        'chapter' => 'chapter|অধ্যায়|অধ্যায়', 'body' => 'question|প্রশ্ন', 'right' => 'right|correct|answer$|ans$|সঠিক|উত্তর$', 'other' => 'other|wrong|অন্য|ভুল',
        'choice' => 'option|choice|বিকল্প|[a-f]$|[কখগঘঙচ]$|answer [a-f1-6]$', 'why' => 'why|explanation|reason|কেন|ব্যাখ্যা', 'practice' => 'practice|অনুশীলন',
    ];

    /** The questions as rows of a sheet, headings first. */
    public static function rows(Collection $questions): array
    {
        $rows = [[__('Chapter'), __('Question'), __('Right answer'), ...array_map(fn ($i) => __('Other answer').' '.Local::digits($i), range(1, BankQuestion::MOST - 1)), __('Why it is right'), __('Practice')]];
        foreach ($questions as $q) {
            $rows[] = [(string) $q->chapter?->t('title'), $q->body, ...array_pad(array_map(strval(...), $q->options), BankQuestion::MOST, ''), (string) $q->why, $q->in_practice ? __('Yes') : ''];
        }

        return $rows;
    }

    /**
     * What a sheet has: "new", each as it would be saved with "chapter" for its name, "twice", how many are in the bank or came before, "wrong", why a row is left out, and "lost", names of chapters the subject does not have.
     *
     * @param  list<list<string>>  $sheet
     */
    public static function read(array $sheet, Subject $subject, ?int $chapter, bool $practice): object
    {
        $at = self::columns(array_shift($sheet));
        $chapters = $subject->chapters->flatMap(fn ($c) => [self::plain((string) $c->title) => $c, self::plain((string) $c->title_en) => $c])->forget('');
        $seen = BankQuestion::keys($subject->id)->flip()->all();
        $new = $wrong = $lost = [];
        $twice = 0;
        foreach ($sheet as $row) {
            $cell = fn (string $name) => isset($at[$name]) ? $row[$at[$name][0]] : '';
            $all = array_values(array_filter(array_map(fn ($i) => $row[$i], [...$at['choice'] ?? [], ...$at['other'] ?? []]), fn ($o) => $o !== ''));
            $right = self::right($cell('right'), isset($at['choice']) ? array_map(fn ($i) => $row[$i], $at['choice']) : []);
            $one = ['body' => $cell('body'), 'options' => [$right, ...array_values(array_filter($all, fn ($o) => $o !== $right))], 'why' => $cell('why') ?: null];
            if ($why = self::fault($one, $all)) {
                $wrong[] = ($one['body'] === '' ? __('A row without a question') : '"'.mb_strimwidth($one['body'], 0, 60, '…').'"').': '.$why;

                continue;
            }
            $key = BankQuestion::key($one['body'], $right);
            if (isset($seen[$key])) {
                $twice++;

                continue;
            }
            $seen[$key] = true;
            $name = $cell('chapter');
            $found = $name === '' ? null : $chapters->get(self::plain($name));
            if ($name !== '' && ! $found) {
                $lost[$name] = true;
            }
            $yes = $cell('practice');
            $new[] = $one + ['chapter_id' => $found->id ?? $chapter, 'chapter' => ($found ?? $subject->chapters->find($chapter))?->t('title'), 'in_practice' => $yes === '' ? $practice : (bool) preg_match('/^(y|1|true|হ্যাঁ|হ্যাঁ|হা)/iu', $yes)];
        }
        if (! $new && ! $wrong && ! $twice) {
            throw new RuntimeException(__('No questions were found under the headings.'));
        }

        return (object) ['new' => $new, 'twice' => $twice, 'wrong' => $wrong, 'lost' => array_keys($lost)];
    }

    /** Why this one cannot be kept, or null. */
    public static function fault(array $one, array $given = []): ?string
    {
        [$body, $options] = [$one['body'], $one['options']];

        return match (true) {
            $body === '' => __('nothing to ask'),
            mb_strlen($body) > 2000 || mb_strlen((string) $one['why']) > 2000 => __('it is too long'),
            $options[0] === '' => __('its right answer is not given'),
            count($options) > BankQuestion::MOST => __('it has more than :n answers', ['n' => Local::digits(BankQuestion::MOST)]),
            count(array_unique($options)) < count($options) || count(array_unique($given)) < count($given) => __('the same answer is there twice'),
            count($options) < 2 => __('it needs another answer besides the right one'),
            max(array_map(mb_strlen(...), $options)) > 300 => __('an answer is too long'),
            default => null,
        };
    }

    /** @return array<string, list<int>> the places of the columns by what they hold */
    private static function columns(array $heads): array
    {
        $at = [];
        foreach ($heads as $i => $head) {
            foreach (self::HEADS as $name => $words) {
                if (preg_match("/^($words)/iu", trim($head))) {
                    $at[$name][] = $i;
                    break;
                }
            }
        }
        if (! isset($at['body'], $at['right']) || (! isset($at['other']) && ! isset($at['choice']))) {
            throw new RuntimeException(__('The first row must have the headings: Question, Right answer and Other answer. Use the empty file as a pattern.'));
        }

        return $at;
    }

    /** The text of the right answer. Beside columns A to D it may be given as a letter or a number. */
    private static function right(string $given, array $choices): string
    {
        if (! $choices || in_array($given, $choices, true)) {
            return $given;
        }
        $letter = mb_strtolower(trim(Local::latin($given), ' ().'));
        foreach (['abcdef', 'কখগঘঙচ', '123456'] as $letters) {
            if (mb_strlen($letter) === 1 && ($i = mb_strpos($letters, $letter)) !== false) {
                return $choices[$i] ?? '';
            }
        }

        return '';
    }

    private static function plain(string $text): string
    {
        return mb_strtolower(preg_replace('/\s+/u', ' ', trim($text)));
    }
}
