<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Http\Controllers\Learn\SavesContent;
use App\Models\Activity;
use App\Models\Learn\Batch;
use App\Models\Learn\ClassTime;
use App\Models\Learn\Notice;
use App\Models\Learn\Recording;
use App\Models\Learn\Subject;
use App\Support\Bin;
use App\Support\Panel;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

/** The recordings of the classes: which are there, and which are still to come. */
class RecordingController extends Controller
{
    use SavesContent;

    public function index(Request $request): View
    {
        $of = $request->integer('subject') ?: null;

        return view('staff.lms.recordings', [
            'of' => $of, 'subjects' => Subject::orderBy('position')->orderBy('id')->get(),
            'missing' => Recording::missing(ClassTime::query()->when($of, fn ($q) => $q->where('subject_id', $of))),
            'recordings' => Recording::newest()->when($of, fn ($q) => $q->where('subject_id', $of))->paginate(30)->withQueryString(),
        ]);
    }

    /** One to change, a new one of a class ("class" and "day"), or one of any class. */
    public function edit(Request $request, ?Recording $recording = null): View
    {
        $one = $recording ?? $this->recordingOf($request);

        return Panel::beside('staff.lms.pane-recording', ['one' => $one, 'subjects' => Subject::orderBy('position')->orderBy('id')->get(), 'batches' => Batch::orderBy('course')->orderByDesc('name')->get()],
            $one->subject?->t('name') ?? __('New recording'), [__('Class recordings'), route('staff.lms.recordings')]);
    }

    public function save(Request $request, ?Recording $recording = null): RedirectResponse
    {
        $this->keep($request, $recording ?? $this->recordingOf($request));

        return redirect()->route('staff.lms.recordings')->with('ok', __('Saved.'));
    }

    public function keep(Request $request, Recording $one): Recording
    {
        $new = ! $one->exists;
        $one->who ??= mb_substr((string) session('staff.name'), 0, 150);
        $this->saveRecording($request, $one);
        $one->load('subject');
        Activity::log($new ? 'added' : 'changed', __('LMS class recording: :title', ['title' => $one->subject->t('name').', '.$one->when()]));

        return $one;
    }

    /** The class of that day was not recorded. */
    public function none(Request $request): RedirectResponse
    {
        $one = $this->recordingOf($request);
        abort_unless((bool) $one->class_id, 404);
        Recording::none(ClassTime::find($one->class_id), $one->day, mb_substr((string) session('staff.name'), 0, 150));

        return redirect()->route('staff.lms.recordings')->with('ok', __('It is not asked for any more.'));
    }

    public function delete(Recording $recording): RedirectResponse
    {
        Bin::drop($recording, 'recording', $recording->title(), $recording->subject->t('name').', '.$recording->when());
        Notice::where('once', "recording-$recording->id")->delete();
        Activity::log('deleted', __('LMS class recording: :title', ['title' => $recording->subject->t('name').', '.$recording->when()]));

        return redirect()->route('staff.lms.recordings')->with('ok', __('The recording is deleted. The video itself stays where it is.'));
    }
}
