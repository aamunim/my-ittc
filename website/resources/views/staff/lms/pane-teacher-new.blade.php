<header><div><h2>{{ __('New teacher') }}</h2></div></header>
<form method="post" action="{{ route('staff.lms.teachers') }}" data-send>
    @csrf
    <div class="in"><p class="muted">{{ __('The teacher signs in to the LMS with this number and a first password, which you get next.') }}</p>@include('staff.lms.teacher-form')</div>
    <footer><button class="btn">{{ __('Add and make a password') }}</button></footer>
</form>
