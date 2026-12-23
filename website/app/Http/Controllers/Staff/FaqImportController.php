<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Item;
use App\Models\Version;
use App\Support\Faq;
use App\Support\Local;
use App\Support\Panel;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

/** Many questions and answers at once: a text, then what was read from it, then in. */
class FaqImportController extends Controller
{
    private const TEXTS = ['title', 'title_en', 'category', 'category_en', 'body', 'body_en'];

    public function show(): View
    {
        return view('staff.records.faq', ['found' => null, 'text' => '', 'prompt' => Faq::prompt()]);
    }

    public function read(Request $request): View
    {
        $request->validate(['file' => 'nullable|file|max:290', 'text' => 'nullable|string|max:300000|required_without:file'], ['text.required_without' => __('Paste the text, or choose a file.')], ['file' => __('File'), 'text' => __('Text')]);
        $text = $request->hasFile('file') ? (string) file_get_contents($request->file('file')->getRealPath()) : $request->input('text');
        $found = mb_check_encoding($text, 'UTF-8') && ! str_contains($text, "\0") ? Faq::read($text) : null;
        if (! $found) {
            throw ValidationException::withMessages(['text' => $found === null ? __('This file is not a text file. Copy the text and paste it.') : __('No questions with answers were found. Give the text to an AI with the prompt below, then paste what it gives.')]);
        }
        $this->check($found);

        return view('staff.records.faq', ['found' => $found, 'text' => $text, 'here' => Faq::here()]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate(['text' => 'required|string|max:300000', 'pick' => 'required|array|max:'.Faq::MOST, 'pick.*' => 'integer'], ['pick.required' => __('Tick at least one question.')]);
        $found = Faq::read($data['text']);
        $this->check($found);
        $here = Faq::here();
        [$added, $changed] = [0, 0];
        DB::transaction(function () use ($request, $found, $data, $here, &$added, &$changed) {
            foreach (array_intersect_key($found, array_flip($data['pick'])) as $one) {
                $texts = array_filter(['body' => Faq::html($one['body']), 'body_en' => Faq::html($one['body_en'])] + $one);
                if ($item = Faq::same($one, $here)) {
                    // What the text does not have stays as it is here.
                    $before = $item->only(self::TEXTS);
                    $item->update($texts);
                    $labels = ['title' => __('Title'), 'category' => __('Section'), 'body' => __('Answer')];
                    $new = array_intersect(self::TEXTS, array_keys($item->getChanges()));
                    Version::keep("faq-$item->id", $before, collect($new)->mapWithKeys(fn ($f) => [$f => $labels[str_replace('_en', '', $f)].(str_ends_with($f, '_en') ? ' '.__('(English)') : '')])->all());
                    $changed += $new ? 1 : 0;
                } else {
                    Item::create($texts + ['type' => 'faq', 'title' => '', 'published_on' => today(), 'is_published' => $request->boolean('is_published')]);
                    $added++;
                }
            }
        });
        foreach (['added' => $added, 'changed' => $changed] as $did => $n) {
            $n && Activity::log($did, Panel::spec('faq')['one'].': '.trans_choice(':records item|:records items', $n, ['records' => Local::digits($n)]));
        }

        return redirect()->route('staff.records.index', 'faq')->with('ok', __(':added added, :changed changed.', ['added' => Local::digits($added), 'changed' => Local::digits($changed)]));
    }

    /** Everything has its place in the database. */
    private function check(array $found): void
    {
        foreach ($found as $one) {
            $long = match (true) {
                max(mb_strlen((string) $one['title']), mb_strlen((string) $one['title_en'])) > 200 => __('A question may have up to 200 letters: :start', ['start' => mb_strimwidth($one['title'] ?? $one['title_en'], 0, 80, '…')]),
                max(mb_strlen((string) $one['category']), mb_strlen((string) $one['category_en'])) > 80 => __('The name of a section may have up to 80 letters: :start', ['start' => mb_strimwidth($one['category'] ?? $one['category_en'], 0, 80, '…')]),
                default => null,
            };
            if ($long) {
                throw ValidationException::withMessages(['text' => $long]);
            }
        }
        if (count($found) > Faq::MOST) {
            throw ValidationException::withMessages(['text' => __('Up to :n questions at a time.', ['n' => Local::digits(Faq::MOST)])]);
        }
    }
}
