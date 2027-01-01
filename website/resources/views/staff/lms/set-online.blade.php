@php use App\Support\{Local, MeetRoll}; $n = $noStudents->count() + $noTeachers->count(); @endphp
<div>
<form class="lms" method="post" action="{{ route('staff.lms.settings') }}" data-auto>@csrf @method('PUT')
    <h2>{{ __('Attendance from Google Meet') }}</h2>
    <label class="fld"><span>{{ __('Here: in the class for at least so many per cent') }}</span><input type="number" name="meet_need" min="1" max="100" value="{{ MeetRoll::need() }}" required></label>
    <label class="fld"><span>{{ __('Late: joined more than so many minutes after it began') }}</span><input type="number" name="meet_late" min="0" max="120" value="{{ MeetRoll::late() }}" required></label>
    <p class="muted">{{ __('For all classes on Google Meet from now on. Attendance that is already filled in does not change.') }}</p>
</form>
<section class="box lms after"><h2>{{ __('Google account') }}</h2>
    <p>{{ __('Trainees: :a. Teachers: :b', ['a' => __(':n of :all connected', ['n' => Local::digits($students->count() - $noStudents->count()), 'all' => Local::digits($students->count())]), 'b' => __(':n of :all connected', ['n' => Local::digits($teachers->count() - $noTeachers->count()), 'all' => Local::digits($teachers->count())])]) }}</p>
    @if ($n)
        <form method="post" action="{{ route('staff.lms.meet.remind') }}">@csrf<button class="btn line" style="max-width:100%;white-space:normal"><x-icon name="bell"/>{{ __('Remind those who have not connected') }}</button></form>
        <p class="muted">{{ __('Everyone who has not connected Google gets a notice in the app and the LMS. It costs nothing.') }}</p>
        <details><summary>{{ __('Who has not connected') }} ({{ Local::digits($n) }})</summary><ul>@foreach ($noTeachers as $t)<li>{{ $t->t('name') }}, {{ __('Teacher') }}</li>@endforeach @foreach ($noStudents as $s)<li>{{ $s->name }}, {{ Local::digits($s->code) }}</li>@endforeach</ul></details>
    @endif
</section>
</div>
