@extends('staff.layout')
@section('title', __('LMS: overview'))
@php
    use App\Models\Learn\ClassTime; use App\Support\{Learn, Local, Overview}; use Carbon\CarbonImmutable;
    $state = Learn::state(); $missed = $today->where('state', 'missed')->count();
    $top = Overview::top(max($days->max(), $before->max()));
    $x = fn ($i) => round(100 * $i / 6, 2); $y = fn ($n) => round(100 - 100 * $n / $top, 2);
    $line = fn ($of) => collect($of)->values()->map(fn ($n, $i) => $x($i).','.$y($n))->join(' ');
@endphp
@section('content')
    <div class="title"><div><h1>{{ __('Overview') }}</h1><p>{{ Learn::day(today()) }}, {{ Local::date(today()) }}. {{ $today->isEmpty() ? __('No classes today.') : trans_choice(':n class today.|:n classes today.', $today->count(), ['n' => Local::digits($today->count())]) }}@if ($missed) {{ trans_choice(':n has no roll call yet.|:n have no roll call yet.', $missed, ['n' => Local::digits($missed)]) }}@endif</p></div><a class="btn line aside" href="{{ route('staff.lms.settings') }}"><x-icon name="tune"/>{{ __('Settings') }}</a></div>
    @if ($steps)
        @php $next = collect($steps)->first(fn ($s) => ! $s[1]); $ready = collect($steps)->where(1, true)->count(); @endphp
        <section class="ready6">
            <div><h2>{{ __(':n of :all steps done before you open it', ['n' => Local::digits($ready), 'all' => Local::digits(count($steps))]) }}</h2><p>{{ $state === 'off' ? __('The LMS is off: neither trainees nor teachers can enter.') : __('The LMS is on trial: only teachers and the rolls written in the settings can enter.') }}</p><p>{{ __('Next: :what', ['what' => $next[2]]) }}</p></div>
            <a class="btn" href="{{ $next[3] }}">{{ $next[4] }}</a>
            <ol>@foreach ($steps as $i => $step)<li @class(['did' => $step[1], 'nx' => $step === $next])><a href="{{ $step[3] }}"><i aria-hidden="true">@if ($step[1])<x-icon name="done"/>@else{{ Local::digits($i + 1) }}@endif</i>{{ $step[0] }}@if ($step[1])<span class="sr">{{ __('Done') }}</span>@endif</a></li>@endforeach</ol>
        </section>
    @endif
    <div class="kpis">
        @foreach ($figures as [$name, $figure, $note, $way, $points, $to])
            <a class="box" href="{{ $to }}"><span>{{ $name }}</span><b>{{ $figure }}</b>
                @if (count($points) > 1)
                    @php $low = min($points); $high = max($points); $at = fn ($n) => $high > $low ? round(36 - 30 * ($n - $low) / ($high - $low), 1) : 21; $step = 84 / (count($points) - 1); @endphp
                    <svg viewBox="0 0 92 42" @class(['down' => $way < 0]) aria-hidden="true"><polyline points="{{ collect($points)->map(fn ($n, $i) => round(4 + $i * $step, 1).','.$at($n))->join(' ') }}"/><circle cx="88" cy="{{ $at(end($points)) }}" r="3.6"/></svg>
                @endif
                <small @class(['up' => $way > 0, 'down' => $way < 0])>{{ $note }}</small></a>
        @endforeach
    </div>
    <div class="two">
        <section class="box lms">
            <div class="cap"><h2>{{ __('Trainees in the LMS') }}</h2>@if ($before->sum())<span class="key"><i></i>{{ __('Last 7 days') }}</span><span class="key was"><i></i>{{ __('The 7 before') }}</span>@endif</div>
            <div class="plot">
                @foreach ([4, 3, 2, 1, 0] as $q)<i class="rule" style="top:{{ 100 - 25 * $q }}%"><span>{{ Local::digits($top / 4 * $q) }}</span></i>@endforeach
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,100 {{ $line($days) }} 100,100"/>@if ($before->sum())<polyline class="was" points="{{ $line($before) }}"/>@endif<polyline points="{{ $line($days) }}"/></svg>
                @foreach ($days as $day => $n)
                    @php $date = CarbonImmutable::parse($day); $i = $loop->index; @endphp
                    <span class="spot" style="left:{{ $x($i) }}%;--y:{{ $y($n) }}%" tabindex="0" data-tip="{{ Local::shortDate($date) }}: {{ Local::digits($n) }}@if ($before->sum()) ({{ __('the week before: :n', ['n' => Local::digits($before[$i])]) }})@endif"><i></i><small>{{ $date->isToday() ? __('Today') : __(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][$date->dayOfWeek]) }}</small></span>
                @endforeach
            </div>
            <p>{{ __(':n of :all trainees came this week.', ['n' => Local::digits($week), 'all' => Local::digits($count)]) }}@if (! $days->sum()) {{ __('Counting has only just begun.') }}@endif</p>
        </section>
        <section class="box lms" id="today">
            <div class="cap"><h2>{{ __('Classes today') }}</h2><a class="btn line small" href="{{ route('staff.lms.routine') }}">{{ __('Routine') }}</a></div>
            @if ($today->isEmpty())<p>{{ __('No classes today.') }}</p>@endif
            <ul class="slots">
                @php $clock = now()->format('H:i'); $drawn = false; @endphp
                @foreach ($today as $c)
                    @if (! $drawn && $c->starts_at > $clock)@php $drawn = true; @endphp<li class="nowline">{{ __('Now, :time', ['time' => ClassTime::time($clock)]) }}</li>@endif
                    @php [$label, $colour] = Overview::label($c->state); @endphp
                    <li><a href="{{ route('staff.lms.today', $c) }}" data-pane><time>{{ ClassTime::time($c->starts_at) }}</time><i class="{{ $c->subject->colour() }}"></i><span><b>{{ $c->subject->t('name') }}</b><small>{{ collect([$c->batch?->label(), $c->place(), $c->takenBy()])->filter()->join(', ') }}</small></span><em class="tag {{ $colour }}">{{ $label }}</em></a></li>
                @endforeach
            </ul>
        </section>
    </div>
    <div class="two">
        <section class="box lms">
            <div class="cap"><h2>{{ __('Who has what to do') }}</h2><a class="btn line small" href="{{ route('staff.lms.teachers') }}">{{ __('Teachers') }}</a></div>
            @if ($owing->isEmpty())<p>{{ __('No teacher has papers or questions waiting.') }}</p>@else
                @php $most = max(1, $owing->max('papers')); @endphp
                <div class="over"><table class="tbl"><thead><tr><th>{{ __('Teachers') }}</th><th>{{ __('Papers to mark') }}</th><th class="n">{{ __('Oldest') }}</th><th class="n">{{ __('Questions to answer') }}</th></tr></thead><tbody>
                    @foreach ($owing as $t)@php $old = $t->oldest; @endphp<tr><td class="faced">@include('staff.lms.face', ['name' => $t->t('name'), 'id' => $t->id])<a href="{{ route('staff.lms.teacher', $t) }}" data-pane><b>{{ $t->t('name') }}</b></a></td><td data-l="{{ __('Papers to mark') }}"><span class="load"><b>{{ Local::digits($t->papers) }}</b><i><u @class(['late' => $old > 7]) style="width:{{ round(100 * $t->papers / $most) }}%"></u></i></span></td><td class="n" data-l="{{ __('Oldest') }}">@if (! $t->papers) {{ __('None') }} @elseif ($old > 7)<span class="tag r">{{ trans_choice(':old day|:old days', $old, ['old' => Local::digits($old)]) }}</span>@else{{ trans_choice(':old day|:old days', $old, ['old' => Local::digits($old)]) }} @endif</td><td class="n" data-l="{{ __('Questions to answer') }}">{{ Local::digits($t->questions) }}</td></tr>@endforeach
                </tbody></table></div>
            @endif
        </section>
        <section class="box lms"><h2>{{ __('Needs you today') }}</h2>
            @if (! $needs)<p>{{ __('All done') }}. {{ __('Nothing is waiting. Well done.') }}</p>@endif
            <ul class="todo2">@foreach ($needs as [$n, $icon, $colour, $what, $note, $to])<li><a href="{{ $to }}"><span class="tag {{ $colour }}"><x-icon :name="$icon"/></span><span><b>{{ Local::digits($n) }} {{ $what }}</b>@if ($note)<small>{{ $note }}</small>@endif</span></a></li>@endforeach</ul>
        </section>
    </div>
    @if ($away->isNotEmpty())
        <section class="box lms">
            <div class="cap"><h2>{{ __('Worth a call:away', ['away' => ' ('.Local::digits($away->count()).')']) }}</h2>@if ($away->count() > 5)<a class="btn line small" href="{{ route('staff.lms.students', ['show' => 'call']) }}">{{ __('See all') }}</a>@endif</div>
            <p>{{ __('They stay away from the LMS, do not hand in work, or often miss classes.') }}</p>
            <ul class="records">@foreach ($away->take(5) as $s)@include('staff.lms.risk-one')@endforeach</ul>
        </section>
    @endif
@endsection
