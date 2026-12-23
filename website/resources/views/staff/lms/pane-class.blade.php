{{-- A class of today beside the page. --}}
@php use App\Models\Learn\{ClassTime, RollCall}; use App\Support\{Local, Overview}; [$label, $colour] = Overview::label($state); $names = RollCall::states(); @endphp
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
        @php $sum = $call->students->countBy('pivot.state'); @endphp
        <p class="split3">@foreach ($names as $state => $name)<span><b>{{ Local::digits($sum[$state] ?? 0) }}</b>{{ $name }}</span>@endforeach</p>
        <p class="muted">{{ __('Called by :who', ['who' => $call->who]) }}</p>
        <ul class="people">@foreach ($call->students as $s)<li>@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])<span><b>{{ $s->name }}</b><small>{{ __('Roll :code', ['code' => Local::digits($s->code)]) }}</small></span><em class="tag {{ ['p' => 'g', 'l' => 'y', 'a' => 'r'][$s->pivot->state] }}">{{ $names[$s->pivot->state] }}</em></li>@endforeach</ul>
    @elseif ($state !== 'off')
        <p class="muted">{{ trans_choice(':n trainee is in this class.|:n trainees are in this class.', $count, ['n' => Local::digits($count)]) }} {{ $state === 'later' ? __('The roll can be called once the day has come.') : __('The teacher calls the roll from the LMS or the app.') }}</p>
    @endif
</div>
<footer><a class="btn line" href="{{ route('staff.lms.class', [$class, 'day' => today()->toDateString()]) }}"><x-icon name="pen"/>{{ __('Change or cancel') }}</a>@if ($class->link)<a class="btn line" href="{{ $class->link }}" target="_blank" rel="noopener noreferrer"><x-icon name="link"/>{{ __('Open the online class') }}</a>@endif</footer>
