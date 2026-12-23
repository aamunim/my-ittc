<form class="lms" method="post" action="{{ route('staff.lms.settings') }}" data-auto>@csrf @method('PUT')
    <h2>{{ __('Parts of the in-course marks') }}</h2>
    @include('staff.lms.parts', ['split' => App\Support\Gradebook::split()])
    <p class="muted">{{ __('For every subject that has no parts of its own. A subject gets its own here:') }} <a href="{{ route('staff.lms.grades') }}">{{ __('Marks and results') }}</a></p>
</form>
