<?php

namespace App\Support;

use Closure;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

/**
 * Lists staff make as long as they like (numbers, links, fees, cards), kept as JSON in one text.
 * What a row holds is said by $of: name => [label, type]. Types: pair and long (written as "name" and
 * "name_en"), place, amount, phone, whatsapp, icon, image, choice (its answers in "of").
 */
class Rows
{
    public const MOST = 24;

    /** What can stand before a row: the names of x-icon. */
    public const ICONS = ['page', 'stack', 'film', 'open', 'book', 'college', 'school', 'home', 'people', 'person', 'star', 'done', 'calendar', 'clock', 'bell', 'flag', 'shield', 'card', 'phone', 'mail', 'chat', 'picture', 'cam', 'mic', 'pen', 'link', 'down', 'search'];

    /** @return list<array<string, string>> */
    public static function read(?string $json): array
    {
        $rows = json_decode((string) $json, true);

        return is_array($rows) ? array_values(array_map(fn ($row) => array_map(strval(...), array_filter($row, is_scalar(...))), array_filter($rows, is_array(...)))) : [];
    }

    /** The names of a row's values: a text in two languages has two. */
    public static function names(array $of): array
    {
        return collect($of)->flatMap(fn ($f, $name) => self::isPair($f) ? [$name => $f, "{$name}_en" => $f] : [$name => $f])->all();
    }

    public static function isPair(array $field): bool
    {
        return in_array($field[1], ['pair', 'long']);
    }

    /** As it is saved: only what a row holds, without empty values and empty rows. */
    public static function clean(array $of, ?string $json): string
    {
        $rows = [];
        foreach (self::read($json) as $row) {
            $kept = [];
            $says = false;
            foreach (self::names($of) as $name => [, $type]) {
                $value = trim($row[$name] ?? '');
                if ($value !== '') {
                    $kept[$name] = $type === 'amount' ? Local::latin($value) : $value;
                    $says = $says || $type !== 'icon';
                }
            }
            if ($says) {
                $rows[] = $kept;
            }
        }

        return json_encode($rows, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    /** The check of a form: says which row is wrong and how. */
    public static function rule(array $of): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail) use ($of) {
            $clean = self::clean($of, is_string($value) ? $value : '');
            $rows = self::read($clean);
            // The column holds 65,535 bytes; a Bangla letter takes three.
            if (strlen($clean) > 60000) {
                $fail(__('The list is too long. Shorten some texts.'));
            }
            if (count($rows) > self::MOST) {
                $fail(__('At most :n in a list.', ['n' => Local::digits(self::MOST)]));
            }
            foreach ($rows as $i => $row) {
                $names = self::names($of);
                $wrong = Validator::make($row, array_map(fn ($f) => match ($f[1]) {
                    'long' => 'nullable|string|max:1000',
                    'place' => Panel::PLACE,
                    'amount' => 'required|integer|min:0|max:10000000',
                    'phone' => ['required', Panel::PHONE],
                    'whatsapp' => ['nullable', Panel::PHONE],
                    'icon' => ['nullable', Rule::in(self::ICONS)],
                    'image' => ['nullable', 'regex:~^images/[a-z0-9]+\.webp$~'],
                    'choice' => ['nullable', Rule::in(array_keys($f['of']))],
                    default => 'nullable|string|max:200',
                }, $names), collect($names)->filter(fn ($f) => $f[1] === 'place')->mapWithKeys(fn ($f, $name) => ["$name.regex" => __('Begin with https://, or with / for a page of this site.')])->all(), array_map(fn ($f) => __($f[0]), $names))->errors()->first();
                if ($wrong) {
                    $fail(__('Number :n of the list: :wrong', ['n' => Local::digits($i + 1), 'wrong' => $wrong]));

                    return;
                }
            }
        };
    }

    /** For a page: texts in its language, addresses as links. */
    public static function show(array $of, ?string $json): array
    {
        return array_map(fn ($row) => collect($of)->map(fn ($f, $name) => match (true) {
            self::isPair($f) => Local::pick($row["{$name}_en"] ?? null, $row[$name] ?? null),
            $f[1] === 'place' => Site::place($row[$name] ?? null),
            default => $row[$name] ?? null,
        })->all(), self::read($json));
    }

    /** An earlier version of a text or of a list, to be read. */
    public static function said(?string $text): string
    {
        $rows = str_starts_with((string) $text, '[') ? json_decode($text, true) : null;
        if (! is_array($rows) || array_filter($rows, is_array(...)) !== $rows) {
            return (string) $text;
        }

        return collect(self::read($text))->map(fn ($row) => implode(', ', array_diff_key($row, ['icon' => 0, 'image' => 0, 'from' => 0])))->filter()->join('; ');
    }
}
