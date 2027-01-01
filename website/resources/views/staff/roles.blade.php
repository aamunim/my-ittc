{{-- For staff who teach too: from one part to the other. --}}
@if (App\Models\Learn\Teacher::ofStaff(session('staff.email')))
<details class="roles">
    <summary aria-label="{{ __('Website. Change the part') }}">{{ __('Website') }}</summary>
    <div>
        <span aria-current="true"><x-icon name="page"/><b>{{ __('Website') }}<small>{{ __('Notices, news, messages, LMS office') }}</small></b></span>
        <form method="post" action="{{ route('staff.teacher') }}">@csrf<button><x-icon name="school"/><b>{{ __('Teacher') }}<small>{{ __('Your classes, papers, quizzes, routine') }}</small></b></button></form>
    </div>
</details>
@endif
