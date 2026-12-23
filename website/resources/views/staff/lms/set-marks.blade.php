<div>
<form class="lms" method="post" action="{{ route('staff.lms.settings') }}" data-auto>@csrf @method('PUT')
    <h2>{{ __('Parts of the in-course marks') }}</h2>
    @include('staff.lms.parts', ['split' => App\Support\Gradebook::split()])
    <p class="muted">{{ __('For every subject that has no parts of its own. A subject gets its own here:') }} <a href="{{ route('staff.lms.grades') }}">{{ __('Marks and results') }}</a></p>
</form>
@php use App\Support\{Local, Results}; $rules = Results::rules(); @endphp
<section class="box lms after"><h2>{{ __('Grades and pass mark') }}</h2>
    <p>{{ $rules->on ? collect($rules->marks)->map(fn ($mark, $grade) => $grade.' '.Local::digits($mark))->join(', ').'. '.__('Pass mark: :n', ['n' => Local::digits($rules->pass)]) : __('Off now: the sheets and the trainees see no grades, and nobody passes or fails.') }}</p>
    <a class="btn line" href="{{ route('staff.lms.rules') }}" data-pane><x-icon name="tune"/>{{ $rules->on ? __('Change') : __('Set them') }}</a></section>
</div>
