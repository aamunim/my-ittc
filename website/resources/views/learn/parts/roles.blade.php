{{-- A teacher who is in Staff only too: back to it. --}}
@if (session('staff') && $me->isTeacher() && App\Models\Learn\Teacher::ofStaff(session('staff.email'))?->is($me))
<details class="roles">
    <summary aria-label="{{ __('Teacher. Change the part') }}">{{ __('Teacher') }}</summary>
    <div>
        <a href="{{ route('staff.dashboard') }}"><x-icon name="page"/><b>{{ __('Website') }}<small>{{ __('Notices, news, messages, LMS office') }}</small></b></a>
        <span aria-current="true"><x-icon name="school"/><b>{{ __('Teacher') }}<small>{{ __('Your classes, papers, quizzes, routine') }}</small></b></span>
    </div>
</details>
@endif
