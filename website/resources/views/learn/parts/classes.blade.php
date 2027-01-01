{{-- The classes of one day, by the clock. $came: [class id => state] of a trainee's roll calls. --}}
@php use App\Models\Learn\ClassTime; @endphp
<ol class="day">
    @foreach ($classes as $c)
        @php $at = $c->stands($date); $state = $came[$c->id] ?? null; @endphp
        <li @class([$c->subject->colour(), 'now' => $at->now, 'cut' => $c->off, 'past' => $at->past])>
            <time>{{ ClassTime::time($c->starts_at) }}<small>{{ ClassTime::time($c->ends_at) }}</small></time>
            <div><b>{{ $c->subject->t('name') }}</b><small>{{ collect([$me->isTeacher() ? $c->batch?->label() : $c->takenBy(), $c->place(), $me->isTeacher() ? $c->insteadOf() : null, $c->off?->why, $at->in])->filter()->join(', ') }}</small>@if ($me->isTeacher() && $c->takesLink($date))<a class="online" href="{{ route('learn.class.link', [$c->id, $date]) }}"><x-icon name="link"/>{{ $c->link ? __('Change the class link') : __('Add a class link') }}</a>@endif @if ($me->isTeacher() && $c->hasLive($date))<a class="online" href="{{ route('learn.live', [$c->id, $date]) }}"><x-icon name="people"/>{{ __('Who is in') }}</a>@endif</div>
            @if ($c->off)<span class="tag r">{{ __('Cancelled') }}</span>
            @elseif ($at->join)<a class="btn sm blue" href="{{ $at->join }}" target="_blank" rel="noopener noreferrer">{{ __('Join') }}</a>
            @elseif ($at->now)<span class="tag y">{{ __('Now') }}</span>
            @elseif ($state)<span class="tag {{ $state === 'a' ? 'r' : 'g' }}">{{ App\Models\Learn\RollCall::names()[$state] }}</span>@endif
            @if ($me->isTeacher() && ! $c->off && $date <= today()->toDateString())<a class="btn line sm" href="{{ route('learn.call', [$c->id, $date]) }}">{{ __('Attendance') }}</a>@endif
        </li>
    @endforeach
</ol>
