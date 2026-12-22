{{-- The classes of one day. --}}
@php use App\Models\Learn\ClassTime; @endphp
<ul class="ls">
    @foreach ($classes as $c)
        <li @class(['cls', 'now' => $now = $c->isNow() && $date === today()->toDateString(), 'cut' => $c->off])><div>
            <span class="tm">{{ ClassTime::time($c->starts_at) }}</span>
            <span class="grow"><b>{{ $c->subject->t('name') }}</b><small>{{ collect([$me->isTeacher() ? $c->batch?->label() : $c->takenBy(), $c->place(), $c->off?->why])->filter()->join(', ') }}</small></span>
            @if ($c->off)<span class="tag r">{{ __('Cancelled') }}</span>
            @elseif ($c->link && $date === today()->toDateString() && now()->format('H:i') < $c->ends_at)<a class="btn sm blue" href="{{ $c->link }}" target="_blank" rel="noopener noreferrer">{{ __('Join') }}</a>
            @elseif ($now)<span class="tag y">{{ __('Now') }}</span>@endif
            @if ($me->isTeacher() && ! $c->off && $date <= today()->toDateString())<a class="btn line sm" href="{{ route('learn.call', [$c->id, $date]) }}">{{ __('Attendance') }}</a>@endif
        </div></li>
    @endforeach
</ul>
