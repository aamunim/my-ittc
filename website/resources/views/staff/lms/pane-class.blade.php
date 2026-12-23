{{-- A class of today beside the page. --}}
@php use App\Models\Learn\ClassTime; use App\Support\{Local, Overview}; [$label, $colour] = Overview::label($state); @endphp
<header>@include('staff.lms.face', ['colourOf' => $class->subject])<div><h2>{{ $class->subject->t('name') }}</h2><small>{{ ClassTime::time($class->starts_at) }} – {{ ClassTime::time($class->ends_at) }}</small></div></header>
<div class="in">
    <p><span class="tag {{ $colour }}">{{ $label }}</span></p>
    <dl>
        <dt>{{ __('Teacher') }}</dt><dd>{{ $class->takenBy() ?: __('None') }}</dd>
        <dt>{{ __('Batch') }}</dt><dd>{{ $class->batch?->label() ?? __('All batches of the subject') }}</dd>
        @if ($class->place())<dt>{{ __('Place') }}</dt><dd>{{ $class->place() }}</dd>@endif
        @if ($class->off?->why)<dt>{{ __('Reason') }}</dt><dd>{{ $class->off->why }}</dd>@endif
    </dl>
    @if ($call)
        @include('staff.lms.roll')
    @elseif ($state !== 'off')
        <p class="muted">{{ trans_choice(':n trainee is in this class.|:n trainees are in this class.', $count, ['n' => Local::digits($count)]) }} {{ $state === 'later' ? __('The roll can be called once the day has come.') : __('The teacher calls the roll from the LMS or the app.') }}</p>
    @endif
</div>
<footer><a class="btn line" href="{{ route('staff.lms.class', [$class, 'day' => today()->toDateString()]) }}" data-pane><x-icon name="pen"/>{{ __('Change or cancel') }}</a>@if ($class->link)<a class="btn line" href="{{ $class->link }}" target="_blank" rel="noopener noreferrer"><x-icon name="link"/>{{ __('Open the online class') }}</a>@endif</footer>
