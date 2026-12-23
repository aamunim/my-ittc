<header><div><small class="subj {{ $subject->colour() }}"><i></i>{{ $subject->t('name') }}</small><h2>{{ __('Parts of the marks') }}</h2><small>{{ $subject->split ? __('This subject has its own.') : __('This subject has the usual ones, from LMS settings.') }}</small></div></header>
<form method="post" action="{{ route('staff.lms.grades.split', $subject) }}" data-send="stay">@csrf @method('PUT')
    <div class="in">@include('staff.lms.parts')</div>
    <footer><button class="btn">{{ __('Save the parts') }}</button>@if ($subject->split)<button class="btn line" name="common" value="1" formnovalidate>{{ __('Back to the usual parts') }}</button>@endif</footer>
</form>
