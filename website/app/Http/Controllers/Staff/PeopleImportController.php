<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Person;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Sheet;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;
use RuntimeException;

/** Trainees and alumni from an Excel sheet: the file, then what each column is, then in. */
class PeopleImportController extends Controller
{
    private const FIELDS = ['name' => 'নাম (বাংলা)', 'name_en' => 'নাম (ইংরেজি)', 'session' => 'সেশন'];

    public function show(string $kind): View
    {
        return view('staff.records.import', ['kind' => $kind, 'spec' => Panel::spec($kind), 'rows' => null]);
    }

    public function read(Request $request, string $kind): View
    {
        $request->validate(['file' => 'nullable|file|max:10240', 'text' => 'nullable|string|max:500000|required_without:file'], ['text.required_without' => __('Give a file, or copy from Excel and paste.')], ['file' => __('File'), 'text' => __('Text')]);
        try {
            $rows = $request->hasFile('file') ? Sheet::file($request->file('file')->getRealPath()) : Sheet::text($request->input('text'));
        } catch (RuntimeException $e) {
            throw ValidationException::withMessages(['file' => $e->getMessage()]);
        }
        [$columns, $header] = $this->guess($rows, $kind);

        return view('staff.records.import', [
            'kind' => $kind, 'spec' => Panel::spec($kind), 'rows' => $rows, 'columns' => $columns, 'header' => $header, 'fields' => $this->fields($kind),
        ]);
    }

    public function store(Request $request, string $kind): RedirectResponse
    {
        $fields = $this->fields($kind);
        $data = $request->validate(['rows' => 'required|json|max:5000000', 'columns' => 'required|array|max:20', 'columns.*' => 'nullable|string|max:20', 'session' => 'nullable|string|max:40'], [], ['session' => __('Session')]);
        $columns = array_filter($data['columns'], fn ($field) => isset($fields[$field]));
        if (! array_intersect(['name', 'name_en'], $columns)) {
            throw ValidationException::withMessages(['columns' => __('Choose which column has the name, then give the file again.')]);
        }
        $rows = array_filter((array) json_decode($data['rows'], true), is_array(...));
        if ($request->boolean('header')) {
            array_shift($rows);
        }
        $rows = array_slice($rows, 0, Sheet::MOST + 1);

        $people = Person::where('kind', $kind)->get(['name', 'name_en', 'session']);
        // 2026 and ২০২৬ are one session: written as it already is here.
        $sessions = $people->pluck('session')->filter()->mapWithKeys(fn ($s) => [Local::latin($s) => $s])->all();
        $there = $people->flatMap(fn ($p) => self::marks($p->name, $p->name_en, $p->session))->flip()->all();
        $new = [];
        $known = $nameless = 0;
        foreach ($rows as $row) {
            $person = ['name' => '', 'name_en' => null, 'session' => null];
            foreach ($columns as $at => $field) {
                $cell = is_string($row[$at] ?? null) ? mb_substr(trim($row[$at]), 0, ['session' => 40, 'note' => 2000][$field] ?? 200) : '';
                $person[$field] = $cell !== '' ? $cell : ($person[$field] ?? null);
            }
            $person['session'] = $person['session'] ?: ($data['session'] ?? null);
            if ($person['session']) {
                $person['session'] = $sessions[Local::latin($person['session'])] ??= Local::digits($person['session']);
            }
            if ((string) $person['name'] === '' && ! $person['name_en']) {
                $nameless++;

                continue;
            }
            $marks = self::marks($person['name'], $person['name_en'], $person['session']);
            if (array_intersect_key(array_flip($marks), $there)) {
                $known++;

                continue;
            }
            $new[] = $person + ['kind' => $kind, 'is_published' => $request->boolean('is_published')];
        }
        // The first row is to be the first in the panel's list too.
        DB::transaction(fn () => array_map(Person::create(...), array_reverse($new)));

        $n = fn (int $count) => trans_choice(':count name|:count names', $count, ['count' => Local::digits($count)]);
        if ($new) {
            Activity::log('added from Excel', Panel::spec($kind)['one'].': '.$n(count($new)));
        }

        return redirect()->route('staff.records.index', $kind)->with($new ? 'ok' : 'notice', implode(' ', array_filter([
            $new ? __(':new added.', ['new' => $n(count($new))]) : __('No new names were added.'),
            $known ? __(':known already here, so left out.', ['known' => $n($known)]) : '',
            $nameless ? __(':nameless without a name, so left out.', ['nameless' => $n($nameless)]) : '',
        ])));
    }

    private function fields(string $kind): array
    {
        return array_map(__(...), self::FIELDS) + (in_array('note', Panel::spec($kind)['fields']) ? ['note' => __('Text (Bangla)')] : []);
    }

    /** The same name in the same session is taken for the same person, but not within one file. */
    private static function marks(?string $name, ?string $english, ?string $session): array
    {
        return array_map(fn ($name) => mb_strtolower(Panel::spellings($name)[0]).'|'.Local::latin($session), array_values(array_filter([$name, $english])));
    }

    /** What each column seems to be, and whether the first row names them: [[field or ''], bool] */
    private function guess(array $rows, string $kind): array
    {
        $named = array_map(function ($cell) {
            $cell = mb_strtolower($cell);

            return match (true) {
                // Not the trainee's own.
                (bool) preg_match('/father|mother|guardian|পিতা|মাতা|বাবা|মায়ের|মা\'র|অভিভাবক|college|school|কলেজ|স্কুল/u', $cell) => 'other',
                (bool) preg_match('/^(session|batch|year|সেশন|ব্যাচ|শিক্ষাবর্ষ|বর্ষ)/u', $cell) => 'session',
                (bool) preg_match('/^(note|comment|মন্তব্য|লেখা)/u', $cell) => 'note',
                (bool) preg_match('/নাম|\bname\b/u', $cell) && mb_strlen($cell) < 40 => preg_match('/english|ইংরেজি/u', $cell) ? 'name_en' : (preg_match('/bangla|bengali|বাংলা/u', $cell) ? 'name' : 'named'),
                default => '',
            };
        }, $rows[0]);
        $header = (bool) array_filter($named);
        $sample = array_slice($rows, $header ? 1 : 0, 20);
        $columns = [];
        foreach ($rows[0] as $at => $cell) {
            $cells = array_filter(array_column($sample, $at), fn ($c) => $c !== '');
            $most = fn (string $pattern) => $cells && count(preg_grep($pattern, $cells)) > count($cells) / 2;
            $script = $most('/\p{Bengali}{2}/u') && ! $most('/^[০-৯\s-]+$/u') ? 'name' : ($most('/^[a-z][a-z .\'-]{3,}$/i') ? 'name_en' : '');
            $field = $named[$at];
            if ($field === 'named' || (! $header && $script)) {
                $field = $script ?: 'name';
            } elseif (! $header && $most('/^[0-9০-৯]{4}(\s*[-–]\s*[0-9০-৯]{2,4})?$/u')) {
                $field = 'session';
            }
            $columns[$at] = isset($this->fields($kind)[$field]) && ! in_array($field, $columns) ? $field : '';
        }

        return [$columns, $header];
    }
}
