<?php

namespace App\Http\Controllers\Staff\Learn;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\Learn\Contact;
use App\Models\Learn\Leave;
use App\Models\Learn\Student;
use App\Support\Panel;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

/** What the office does for one trainee: leaves it approves, calls it makes, and its own notes. */
class CareController extends Controller
{
    public function leave(Request $request, ?Leave $leave = null): View
    {
        $leave ??= new Leave(['student_id' => $request->integer('student') ?: null]);

        return Panel::beside('staff.lms.pane-leave', ['leave' => $leave, 'students' => Student::with('batch')->where('is_active', true)->when($leave->student_id, fn ($q, $id) => $q->orWhere('id', $id))->orderBy('code')->get()],
            $leave->exists ? __('Leave') : __('New leave'), [__('Attendance'), route('staff.lms.attendance')]);
    }

    public function saveLeave(Request $request, ?Leave $leave = null): RedirectResponse
    {
        $data = $request->validate([
            'student_id' => ['required', Rule::exists('learn_students', 'id')], 'from_day' => 'required|date_format:Y-m-d', 'to_day' => 'nullable|date_format:Y-m-d|after_or_equal:from_day', 'why' => 'required|string|max:300',
        ], ['to_day.after_or_equal' => __('The last day comes before the first.')], ['student_id' => __('Trainee'), 'from_day' => __('First day'), 'to_day' => __('Last day'), 'why' => __('Reason')]);
        $data['to_day'] ??= $data['from_day'];
        $new = $leave === null;
        $leave ??= new Leave;
        $leave->fill($data + ['who' => mb_substr(session('staff.name'), 0, 150)])->save();
        Activity::log($new ? 'added' : 'changed', $this->named($leave));

        return back()->with('ok', __('The leave is saved. Being absent on these days no longer counts.'));
    }

    public function deleteLeave(Leave $leave): RedirectResponse
    {
        $leave->delete();
        Activity::log('deleted', $this->named($leave));

        return back()->with('ok', __('The leave is deleted. Being absent on those days counts again.'));
    }

    /** A call that was made, or a note. */
    public function contact(Request $request, Student $student): RedirectResponse
    {
        $data = $request->validate([
            'kind' => ['required', Rule::in(['call', 'note'])], 'spoke' => ['exclude_if:kind,note', 'required', Rule::in(array_keys(Contact::spoke()))],
            'body' => [Rule::requiredIf($request->input('kind') === 'note' || $request->input('spoke') !== 'none'), 'nullable', 'string', 'max:2000'],
            'again_on' => 'exclude_if:kind,note|nullable|date_format:Y-m-d|after_or_equal:today',
        ], ['body.required' => $request->input('kind') === 'note' ? __('Write the note.') : __('Write what was said.'), 'again_on.after_or_equal' => __('The day of the next call has already gone by.')], ['spoke' => __('Who answered'), 'again_on' => __('Call again on')]);
        $student->contacts()->create($data + ['who' => mb_substr(session('staff.name'), 0, 150)]);
        $call = $data['kind'] === 'call';
        Activity::log('added', $call ? __('LMS call: roll :code', ['code' => $student->code]) : __('LMS note: roll :code', ['code' => $student->code]));

        return back()->with('ok', $call ? __('The call is written down.') : __('The note is saved.'));
    }

    public function deleteContact(Contact $contact): RedirectResponse
    {
        $contact->delete();
        $code = ['code' => $contact->student->code];
        Activity::log('deleted', $contact->kind === 'call' ? __('LMS call: roll :code', $code) : __('LMS note: roll :code', $code));

        return back()->with('ok', __('Deleted.'));
    }

    private function named(Leave $leave): string
    {
        return __('LMS leave: roll :code, :days', ['code' => $leave->student->code, 'days' => $leave->days()]);
    }
}
