<?php

namespace App\Support;

use App\Models\Item;
use Illuminate\Support\Collection;

/** Questions and answers: read many at once from a pasted text, and put in sections for the page. */
class Faq
{
    public const MOST = 200;

    private const TAGS = ['বিভাগ' => 'category', 'প্রশ্ন' => 'title', 'উত্তর' => 'body', 'section' => 'category_en', 'question' => 'title_en', 'answer' => 'body_en'];

    /**
     * Those in a text, in their order, each with title, body and category and the same in English; null is what it does not have.
     * Either marked as prompt() asks for, or as people write it: a name of a section, "1. A question?", the answer below it.
     *
     * @return array<int, array<string, ?string>>
     */
    public static function read(string $text): array
    {
        $lines = preg_split('/\R/u', trim(str_replace(["\u{FEFF}", "\u{00A0}"], ['', ' '], $text))) ?: [];
        $names = implode('|', array_keys(self::TAGS));
        $marked = "~^[\s#*>_-]*\[\s*($names)\s*\][\s*_:]*(.*)$~iu";
        if (! preg_grep($marked, $lines)) {
            $marked = "~^[\s#*>_-]*($names)\s*[0-9০-৯]*[\s*_]*[:：][\s*_]*(.*)$~iu";
        }
        // One such line may be a part of a plain text.
        $all = count(preg_grep($marked, $lines)) > 1 ? self::marked($lines, $marked) : self::plain($lines);

        $found = [];
        foreach ($all as $one) {
            $one = array_map(fn ($t) => trim($t) === '' ? null : trim($t), $one);
            foreach (['title', 'title_en', 'category', 'category_en'] as $line) {
                $one[$line] = isset($one[$line]) ? trim(preg_replace('/\s+/u', ' ', str_replace('**', '', $one[$line]))) : null;
            }
            $one += ['body' => null, 'body_en' => null];
            if (($one['title'] || $one['title_en']) && ($one['body'] || $one['body_en'])) {
                $found[self::key($one['title'] ?? $one['title_en'])] ??= $one;
            }
        }

        return array_values($found);
    }

    private static function marked(array $lines, string $marked): array
    {
        $all = [];
        $one = $section = [];
        $at = null;
        foreach ($lines as $line) {
            if (! preg_match($marked, $line, $m)) {
                if (str_starts_with(trim($line), '```')) {
                    continue;
                }
                if ($at && str_starts_with($at, 'category')) {
                    $section[$at] = trim($section[$at]) === '' ? $line : $section[$at];
                } elseif ($at) {
                    $one[$at] .= "\n$line";
                }

                continue;
            }
            $before = $at;
            $at = self::TAGS[mb_strtolower($m[1])];
            if (str_starts_with($at, 'category')) {
                $one && $all[] = $one + $section;
                $one = [];
                // The same section's name in the other language comes right after it.
                $section = $before && $before !== $at && str_starts_with($before, 'category') ? $section : [];
                $section[$at] = $m[2];

                continue;
            }
            // A question in the same language begins the next one.
            if (isset($one[$at])) {
                $all[] = $one + $section;
                $one = [];
            }
            $one[$at] = $m[2];
        }
        $one && $all[] = $one + $section;

        return $all;
    }

    private static function plain(array $lines): array
    {
        $numbered = '~^[\s#*>]*[0-9০-৯]{1,3}\s*[.)।]\s*(.+?)[\s*]*$~u';
        $asks = fn ($line) => (bool) preg_match('~\?[\s*]*$~u', $line);
        $questions = preg_grep($numbered, $lines);
        // Steps in an answer have numbers too: when any question has its mark, only those with one count.
        $questions = array_filter($questions, fn ($line) => str_contains($line, '?')) ?: $questions ?: array_filter($lines, fn ($line) => $asks($line) && mb_strlen($line) <= 200);

        $all = [];
        $section = $one = null;
        $filled = array_keys(array_filter($lines, fn ($line) => trim($line) !== ''));
        foreach ($filled as $i => $n) {
            $line = $lines[$n];
            if (isset($questions[$n])) {
                $one && $all[] = $one;
                $one = ['title' => preg_replace($numbered, '$1', trim($line, " \t#*>")), 'body' => '', 'category' => $section];
            } elseif (isset($filled[$i + 1], $questions[$filled[$i + 1]]) && (! $one || $one['body'] !== '') && mb_strlen(trim($line)) <= 80 && ! preg_match('~[.।?!:;,][\s*]*$~u', $line)) {
                $section = trim($line, " \t#*>:");
            } elseif ($one) {
                $one['body'] .= (trim($lines[$n - 1]) === '' && $one['body'] !== '' ? "\n" : '')."\n$line";
            }
        }
        $one && $all[] = $one;

        // In English alone, it is the English that is given.
        return array_map(fn ($q) => preg_match('/\p{Bengali}/u', $q['title'].$q['body']) ? $q : ['title_en' => $q['title'], 'body_en' => $q['body'], 'category_en' => $q['category']], $all);
    }

    /** An answer as the site keeps it: paragraphs, lists, bold words, and links on addresses and phone numbers. */
    public static function html(?string $text): ?string
    {
        $html = '';
        foreach (preg_split('/\n\s*\n/', trim(str_replace("\r", '', (string) $text))) as $part) {
            foreach (self::runs(explode("\n", $part)) as [$list, $lines]) {
                $lines = array_map(self::inline(...), $lines);
                $html .= $list ? '<ul><li>'.implode('</li><li>', $lines).'</li></ul>' : '<p>'.implode('<br>', $lines).'</p>';
            }
        }

        return Html::clean($html);
    }

    /** Lines of a list and other lines, apart: [is it a list, lines]. */
    private static function runs(array $lines): array
    {
        $runs = [];
        foreach (array_filter(array_map(trim(...), $lines), fn ($l) => $l !== '') as $line) {
            $item = preg_replace('/^[-•*]\s+/u', '', $line);
            $list = $item !== $line;
            if (! $runs || $runs[count($runs) - 1][0] !== $list) {
                $runs[] = [$list, []];
            }
            $runs[count($runs) - 1][1][] = $item;
        }

        return $runs;
    }

    private static function inline(string $line): string
    {
        $line = preg_replace('/\*\*(.+?)\*\*/u', '<strong>$1</strong>', e($line));

        return preg_replace_callback('~(?<url>https://[^\s<]*[^\s<.,;:!?)।])|(?<mail>[\w.+-]+@[\w-]+(?:\.[\w-]+)+)|(?<![0-9০-৯])(?<phone>[0০][1১](?:[ -]?[0-9০-৯]){9})(?![0-9০-৯])~u', fn ($m) => match (true) {
            $m['url'] !== '' => "<a href=\"$m[0]\">$m[0]</a>",
            $m['mail'] !== '' => "<a href=\"mailto:$m[0]\">$m[0]</a>",
            default => '<a href="tel:+'.Site::dial($m[0])."\">$m[0]</a>",
        }, $line);
    }

    /** Two questions are the same when only their spaces, marks or spelling of ড়, ঢ় and য় are not. */
    public static function key(?string $title): string
    {
        return mb_strtolower(preg_replace('/[\s\p{P}]+/u', '', Panel::spellings((string) $title)[0]));
    }

    /** Those already here, by their keys in both languages. */
    public static function here(): Collection
    {
        return Item::where('type', 'faq')->orderByDesc('id')->get()
            ->flatMap(fn ($item) => collect([$item->title, $item->title_en])->filter()->mapWithKeys(fn ($title) => [self::key($title) => $item])->all());
    }

    /** One of here() that is this question. */
    public static function same(array $one, Collection $here): ?Item
    {
        return $here[self::key($one['title'])] ?? $here[self::key($one['title_en'])] ?? null;
    }

    /** For the page: [name or null, questions], the sections in the order of their first question. */
    public static function sections(Collection $faqs): Collection
    {
        return $faqs->groupBy(fn ($faq) => (string) $faq->categoryKey())->sortBy(fn ($of, $key) => $key === '' ? 1 : 0)
            ->map(fn ($of) => [$of[0]->categoryKey() ? $of->map(fn ($f) => $f->t('category'))->first() : null, $of])->values();
    }

    /** What search engines read, so that they can show the answers themselves. */
    public static function schema(Collection $faqs): string
    {
        return json_encode(['@context' => 'https://schema.org', '@type' => 'FAQPage', 'mainEntity' => $faqs->map(fn ($faq) => [
            '@type' => 'Question', 'name' => $faq->t('title'), 'acceptedAnswer' => ['@type' => 'Answer', 'text' => Html::excerpt($faq->t('body'), 5000)],
        ])->values()->all()], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP);
    }

    /** What to tell any AI, so that its answer can be pasted as it is. */
    public static function prompt(): string
    {
        $sections = Item::where('type', 'faq')->whereNotNull('category')->orderBy('id')->get(['category', 'category_en'])->unique('category')
            ->map(fn ($s) => $s->category.($s->category_en ? " | $s->category_en" : ''))->join("\n- ");
        if (Local::bangla()) {
            return <<<'P'
            নিচে একটি শিক্ষক প্রশিক্ষণ কলেজের কিছু প্রশ্ন ও উত্তর আছে। এগুলো কলেজের ওয়েবসাইটের FAQ পাতার জন্য সাজিয়ে দাও।

            নিয়ম:
            - টাকা, তারিখ, ফোন নম্বর, শর্ত বা অন্য কোনো তথ্য বদলাবে না, নতুন তথ্যও যোগ করবে না। কিছু অস্পষ্ট হলে যেমন আছে তেমনই রাখবে।
            - প্রশ্ন ছোট ও সরাসরি হবে, পাঠক যেভাবে জিজ্ঞাসা করেন সেভাবে।
            - উত্তরের প্রথম বাক্যেই মূল কথা থাকবে। সালাম, ধন্যবাদ বা প্রচারের কথা বাদ দেবে। কয়েকটি জিনিসের তালিকা হলে প্রতি লাইনের আগে "- " দেবে।
            - প্রশ্নগুলো ২ থেকে ৬টি বিভাগে সাজাবে।
            - প্রতিটির বাংলা ও ইংরেজি দুটোই দেবে।
            - নিচের ছকের বাইরে একটি কথাও লিখবে না।

            ছক (বিভাগের নাম শুধু বিভাগ শুরু হলে লিখবে):
            [বিভাগ] ফি ও কিস্তি
            [Section] Fees and instalments
            [প্রশ্ন] কিস্তিতে টাকা দেওয়া যায়?
            [উত্তর] জি, যায়।
            [Question] Can I pay in instalments?
            [Answer] Yes, you can.
            P.($sections ? "\n\nওয়েবসাইটে এই বিভাগগুলো আছে, মিললে হুবহু এই নাম দেবে:\n- $sections" : '')."\n\nপ্রশ্ন ও উত্তর:\n";
        }

        return <<<'P'
        Below are questions and answers of a teachers' training college. Arrange them for the FAQ page of the college's website.

        Rules:
        - Do not change any amount, date, phone number, condition or other fact, and do not add new ones. Leave what is unclear as it is.
        - Keep each question short and direct, as a reader would ask it.
        - Give the main point in the first sentence of the answer. Leave out greetings, thanks and advertising. For a list, begin each line with "- ".
        - Put the questions in 2 to 6 sections.
        - Give each one in both Bangla and English.
        - Write nothing outside the form below.

        The form (name a section only where it begins):
        [বিভাগ] ফি ও কিস্তি
        [Section] Fees and instalments
        [প্রশ্ন] কিস্তিতে টাকা দেওয়া যায়?
        [উত্তর] জি, যায়।
        [Question] Can I pay in instalments?
        [Answer] Yes, you can.
        P.($sections ? "\n\nThe website has these sections. Use the same names where they fit:\n- $sections" : '')."\n\nQuestions and answers:\n";
    }
}
