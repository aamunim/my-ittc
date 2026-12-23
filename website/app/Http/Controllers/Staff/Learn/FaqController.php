<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\Faq;
use App\Models\Learn\Question;
use App\Models\Learn\Subject;
use App\Support\Bin;
use App\Support\Panel;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

/** Common questions: written once, seen by all who learn or teach the subject. */
class FaqController extends Controller
{
    public function index(Request $request): View
    {
        $all = Faq::with('subject')->orderByRaw('subject_id is not null')->orderBy('subject_id')->orderBy('position')->orderBy('id')->get();
        $of = $request->query('subject');

        return view('staff.lms.faqs', ['all' => $all, 'of' => $of, 'faqs' => match (true) {
            $of === 'none' => $all->whereNull('subject_id'), (bool) (int) $of => $all->where('subject_id', (int) $of), default => $all,
        }]);
    }

    /** A new one may come from a trainee's question: "from" is its number. */
    public function edit(Request $request, ?Faq $faq = null): View
    {
        $from = $faq ? null : Question::with('answers')->find($request->integer('from'));
        $answer = $from?->answers->firstWhere('is_best', true) ?? $from?->answers->first(fn ($a) => ! $a->student_id && $a->body) ?? $from?->answers->first(fn ($a) => $a->body);

        return Panel::beside('staff.lms.pane-faq', [
            'faq' => $faq ?? new Faq(['is_published' => true, 'subject_id' => $from?->subject_id, 'title' => Str::limit((string) preg_replace('/\s+/u', ' ', (string) $from?->body), 290), 'body' => $answer?->body]),
            'subjects' => Subject::orderBy('position')->orderBy('id')->get(), 'like' => $from,
        ], $faq ? __('Common question') : __('New common question'), [__('Common questions'), route('staff.lms.faqs')]);
    }

    public function save(Request $request, ?Faq $faq = null): RedirectResponse
    {
        $data = $request->validate([
            'title' => 'required|string|max:300', 'title_en' => 'nullable|string|max:300', 'body' => 'required|string|max:10000', 'body_en' => 'nullable|string|max:10000', 'subject_id' => ['nullable', Rule::exists('learn_subjects', 'id')],
        ], ['title.required' => __('Please write the question.'), 'body.required' => __('Please write the answer.')]);
        $data['subject_id'] ??= null;
        $new = ! $faq;
        $faq ??= new Faq;
        if ($new || $faq->subject_id !== ($data['subject_id'] === null ? null : (int) $data['subject_id'])) {
            $faq->position = 1 + (int) Faq::where('subject_id', $data['subject_id'])->max('position');
        }
        $faq->fill($data + ['is_published' => $request->boolean('is_published')])->save();
        Activity::log($new ? 'added' : 'changed', __('LMS common question: :title', ['title' => Str::limit($faq->t('title'), 80)]));

        return redirect()->route('staff.lms.faqs')->with('ok', __('Saved.'));
    }

    /** One place up or down among those of its subject. */
    public function move(Request $request, Faq $faq): RedirectResponse
    {
        $ids = Faq::where('subject_id', $faq->subject_id)->orderBy('position')->orderBy('id')->pluck('id')->all();
        $at = array_search($faq->id, $ids);
        $to = max(0, min(count($ids) - 1, $at + ($request->input('to') === 'up' ? -1 : 1)));
        [$ids[$at], $ids[$to]] = [$ids[$to], $ids[$at]];
        foreach ($ids as $i => $id) {
            Faq::whereKey($id)->update(['position' => $i + 1]);
        }

        return back();
    }

    public function delete(Faq $faq): RedirectResponse
    {
        Bin::drop($faq, 'faq', $faq->t('title'), $faq->subject?->t('name'));
        Activity::log('deleted', __('LMS common question: :title', ['title' => Str::limit($faq->t('title'), 80)]));

        return redirect()->route('staff.lms.faqs')->with('ok', __('The question is deleted.'));
    }
}
