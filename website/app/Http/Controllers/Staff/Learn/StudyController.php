<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\File;
use App\Models\Learn\Lesson;
use App\Models\Learn\Quiz;
use App\Models\Learn\Subject;
use App\Models\Learn\Task;
use App\Support\Local;
use App\Support\Panel;
use App\Support\Space;
use App\Support\Stops;
use App\Support\SubjectCopy;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

/** A whole subject at once: copied for a new session, its lessons shown or hidden, and where its trainees stop. Also what all files take. */
class StudyController extends Controller
{
    public function copy(Subject $subject): View
    {
        return Panel::beside('staff.lms.pane-copy', [
            'subject' => $subject, 'batches' => Batch::orderBy('course')->orderByDesc('name')->get(), 'first' => SubjectCopy::first($subject),
            'has' => ['lessons' => $subject->lessons()->count(), 'materials' => $subject->materials()->count(), 'tasks' => Task::where('subject_id', $subject->id)->count(), 'bank' => $subject->bank()->count(), 'quizzes' => Quiz::where('subject_id', $subject->id)->count()],
        ], __('Copy for a new session'), [$subject->t('name'), route('staff.lms.subject', $subject)]);
    }

    public function saveCopy(Request $request, Subject $subject): RedirectResponse
    {
        $data = $request->validate([
            'name' => 'required_without:name_en|nullable|string|max:200', 'name_en' => 'nullable|string|max:200', 'batches' => 'array', 'batches.*' => Rule::exists('learn_batches', 'id'),
            'what' => 'array', 'what.*' => Rule::in(['materials', 'tasks', 'bank']), 'begins' => 'nullable|date_format:Y-m-d',
        ], ['name.required_without' => __('Write the name of the subject.')]);
        function_exists('set_time_limit') && set_time_limit(300);
        $new = SubjectCopy::make($subject, ['name' => $data['name'] ?? '', 'name_en' => $data['name_en'] ?? null], $data['batches'] ?? [], $data['what'] ?? [], isset($data['begins']) ? CarbonImmutable::parse($data['begins']) : null);
        Activity::log('added', __('LMS subject: :name', ['name' => $new->t('name')]));

        return redirect()->route('staff.lms.subject', $new)->with('ok', __('The copy is ready. Trainees do not see it until you turn on "Trainees can see it" in About the subject.'));
    }

    public function shown(Subject $subject): View
    {
        return Panel::beside('staff.lms.pane-shown', ['subject' => $subject, 'chapters' => $subject->chapters()->with('lessons')->get()->filter(fn ($c) => $c->lessons->isNotEmpty())], __('Show or hide many'), [$subject->t('name'), route('staff.lms.subject', $subject)]);
    }

    /** Only what was changed in the form: "was" are those that were shown when it was opened. */
    public function saveShown(Request $request, Subject $subject): RedirectResponse
    {
        $data = $request->validate(['was' => 'array', 'was.*' => 'integer', 'on' => 'array', 'on.*' => 'integer']);
        [$was, $on] = [array_map(intval(...), $data['was'] ?? []), array_map(intval(...), $data['on'] ?? [])];
        [$show, $hide] = [array_diff($on, $was), array_diff($was, $on)];
        $lessons = $subject->lessons()->get(['learn_lessons.*']);
        [$ready, $not] = $lessons->whereIn('id', $show)->partition(fn (Lesson $l) => $l->isWhole());
        Lesson::whereKey($ready->pluck('id'))->update(['is_published' => true]);
        $hidden = Lesson::whereKey($lessons->whereIn('id', $hide)->pluck('id'))->update(['is_published' => false]);
        if ($ready->isNotEmpty() || $hidden) {
            Activity::often('changed', __('LMS lessons of :name', ['name' => $subject->t('name')]));
        }
        $back = redirect()->route('staff.lms.subject', $subject);
        $said = __(':shown shown, :hidden hidden.', ['shown' => Local::digits($ready->count()), 'hidden' => Local::digits($hidden)]);

        return $not->isEmpty() ? $back->with('ok', $said) : $back->with('notice', $said.' '.__('Not complete yet, so still hidden: :names', ['names' => $not->map->t('title')->join(', ')]));
    }

    public function progress(Request $request, Subject $subject): View
    {
        $batches = $subject->batches->isEmpty() ? Batch::whereHas('students', fn ($q) => $q->where('is_active', true))->orderBy('course')->orderByDesc('name')->get() : $subject->batches;
        $batch = $batches->firstWhere('id', $request->integer('batch'));

        return view('staff.lms.progress', ['subject' => $subject, 'batches' => $batches, 'batch' => $batch, 'stops' => Stops::of($subject, $batch?->id)]);
    }

    public function space(): View
    {
        return view('staff.lms.space', ['used' => Space::used(), 'total' => (int) File::sum('size'), 'count' => File::count(), 'largest' => Space::largest(25), 'unopened' => Space::unopened()->limit(100)->get()]);
    }
}
