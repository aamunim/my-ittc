{{-- The classes of one day, by the clock; without $date each has its own in "on". $came: [class id => state] of a trainee's roll calls. --}}
@php use App\Models\Learn\{ClassMove, ClassTime}; use App\Support\ClassMoves; $all = $date ?? null; @endphp
<ol class="day">
    @foreach ($classes as $c)
        @php $date = $all ?? $c->on; $moved = $c->move && ! $c->isGone(); $at = $c->stands($date); $state = $came[$c->id] ?? null; @endphp
        <li @class([$c->subject->colour(), 'now' => $at->now, 'cut' => $c->off, 'past' => $at->past])>
            <time>@if ($was = $c->wasAt())<s>{{ $was }}</s>@endif{{ ClassTime::time($c->starts_at) }}<small>{{ ClassTime::time($c->ends_at) }}</small></time>
            <div><b>{{ $c->subject->t('name') }}</b><small>{{ collect([$all ? null : ClassMove::dayName(\Carbon\CarbonImmutable::parse($date)), $c->cameFrom(), $me->isTeacher() ? $c->batch?->label() : $c->takenBy(), $c->place(), $me->isTeacher() ? $c->insteadOf() : null, $c->off?->why, $at->in])->filter()->join(', ') }}</small>@if ($me->isTeacher() && $c->takesLink($date))<a class="online" href="{{ route('learn.class.link', [$c->id, $date]) }}"><x-icon name="link"/>{{ $c->link ? __('Change the class link') : __('Add a class link') }}</a>@endif @if ($me->isTeacher() && $c->hasLive($date))<a class="online" href="{{ route('learn.live', [$c->id, $date]) }}"><x-icon name="people"/>{{ __('Who is in') }}</a>@endif @if ($c->movable)<a class="online" href="{{ route('learn.move', [$c->id, ClassMoves::dayOf($c, $date)]) }}"><x-icon name="clock"/>{{ ClassMoves::verb($c, $date) }}</a>@endif</div>
            @if ($c->isGone())<span class="tag y">{{ $c->move->to_day ? __('Moved') : __('Waits') }}</span>
            @elseif ($c->off)<span class="tag r">{{ __('Cancelled') }}</span>
            @elseif ($at->join)<a class="btn sm blue" href="{{ $at->join }}" target="_blank" rel="noopener noreferrer">{{ __('Join') }}</a>
            @elseif ($at->now)<span class="tag y">{{ __('Now') }}</span>
            @elseif ($state)<span class="tag {{ $state === 'a' ? 'r' : 'g' }}">{{ App\Models\Learn\RollCall::names()[$state] }}</span>
            @elseif ($moved)<span class="tag b">{{ __('Moved') }}</span>@endif
            @if ($me->isTeacher() && ! $c->off && $date <= today()->toDateString())<a class="btn line sm" href="{{ route('learn.call', [$c->id, $date]) }}">{{ __('Attendance') }}</a>@endif
        </li>
    @endforeach
    @php $date = $all; @endphp
</ol>
