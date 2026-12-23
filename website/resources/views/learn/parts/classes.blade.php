{{-- The classes of one day, by the clock. $came: [class id => state] of a trainee's roll calls. --}}
@php use App\Models\Learn\ClassTime; use App\Support\Local; $isToday = $date === today()->toDateString(); $clock = now()->format('H:i'); @endphp
<ol class="day">
    @foreach ($classes as $c)
        @php
            $now = $isToday && $c->isNow();
            $past = $date < today()->toDateString() || ($isToday && $c->ends_at <= $clock);
            $in = $isToday && ! $c->off && $c->starts_at > $clock ? (int) ceil(now()->diffInMinutes(today()->setTimeFromTimeString($c->starts_at))) : null;
            $state = $came[$c->id] ?? null;
        @endphp
        <li @class([$c->subject->colour(), 'now' => $now, 'cut' => $c->off, 'past' => $past])>
            <time>{{ ClassTime::time($c->starts_at) }}<small>{{ ClassTime::time($c->ends_at) }}</small></time>
            <div><b>{{ $c->subject->t('name') }}</b><small>{{ collect([$me->isTeacher() ? $c->batch?->label() : $c->takenBy(), $c->place(), $c->off?->why, $in !== null && $in <= 60 ? trans_choice('starts in :n minute|starts in :n minutes', $in, ['n' => Local::digits($in)]) : null])->filter()->join(', ') }}</small></div>
            @if ($c->off)<span class="tag r">{{ __('Cancelled') }}</span>
            @elseif ($c->link && $isToday && $clock < $c->ends_at)<a class="btn sm blue" href="{{ $c->link }}" target="_blank" rel="noopener noreferrer">{{ __('Join') }}</a>
            @elseif ($now)<span class="tag y">{{ __('Now') }}</span>
            @elseif ($state)<span class="tag {{ $state === 'a' ? 'r' : 'g' }}">{{ App\Models\Learn\RollCall::states()[$state] }}</span>@endif
            @if ($me->isTeacher() && ! $c->off && $date <= today()->toDateString())<a class="btn line sm" href="{{ route('learn.call', [$c->id, $date]) }}">{{ __('Attendance') }}</a>@endif
        </li>
    @endforeach
</ol>
