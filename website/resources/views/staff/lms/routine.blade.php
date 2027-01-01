@extends('staff.layout')
@section('title', __('LMS: routine'))
@php
    use App\Support\{Calendar, Learn, Local}; use App\Models\Learn\ClassTime; use Carbon\CarbonImmutable;
    $here = fn (array $with = []) => route('staff.lms.routine', array_filter($with + ['of' => $of, 'from' => $from->toDateString(), 'day' => $day?->toDateString()]));
    [$first, $last] = $hours; $step = $day ? 1 : 7; $at = $day ?? $from; $now = now()->hour * 60 + now()->minute;
    $to = fn ($d) => $here($day ? ['day' => $d->toDateString(), 'from' => null] : ['from' => $d->toDateString()]);
@endphp
@section('content')
    <div class="title"><div><h1>{{ __('Routine') }}</h1><p>{{ $day ? Learn::day($day).', '.Local::date($day) : __(':from to :fromb', ['from' => Local::shortDate($from), 'fromb' => Local::date($from->addDays(6))]) }}</p></div>@if ($subjects)<a class="btn line" href="{{ route('staff.lms.holiday', array_filter(['day' => $day?->toDateString()])) }}" data-pane>{{ __('Holidays') }}</a><a class="btn line" href="{{ route('staff.lms.moves', ['month' => $at->format('Y-m')]) }}">{{ __('Moved classes') }}</a><a class="btn line" href="{{ route('staff.lms.routine.print', array_filter(['of' => $of])) }}"><x-icon name="file"/>{{ __('Print') }}</a><a class="btn" href="{{ route('staff.lms.class', array_filter(['batch' => $batch])) }}" data-pane><x-icon name="plus"/>{{ __('Add a class') }}</a>@endif</div>
    @if (! $subjects)<p>{{ __('First add a subject:') }} <a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a></p>@else
        <div class="tools">
            @if ($batches->count() <= 5)<nav class="chips" aria-label="{{ __('Batch') }}"><a href="{{ $here(['of' => null]) }}" @if ($of === '') aria-current="true" @endif>{{ __('All batches') }}</a>@foreach ($batches as $b)<a href="{{ $here(['of' => "b$b->id"]) }}" @if ($batch === $b->id) aria-current="true" @endif>{{ $b->label() }}</a>@endforeach</nav>@endif
            <form class="find slim"><input type="hidden" name="from" value="{{ $from->toDateString() }}">@if ($day)<input type="hidden" name="day" value="{{ $day->toDateString() }}">@endif<select name="of" aria-label="{{ __('Whose routine') }}" data-go>@include('staff.lms.routine-whose', ['few' => $batches->count() <= 5])</select></form>
            <nav class="hop" aria-label="{{ __('When') }}"><a class="ib" href="{{ $to($at->subDays($step)) }}" aria-label="{{ $day ? __('Previous day') : __('Previous week') }}"><x-icon name="back"/></a><a href="{{ $to(today()) }}">{{ __('Today') }}</a><a class="ib fwd" href="{{ $to($at->addDays($step)) }}" aria-label="{{ $day ? __('Next day') : __('Next week') }}"><x-icon name="back"/></a></nav>
            <nav class="seg" aria-label="{{ __('View') }}"><a href="{{ $here(['day' => null]) }}" @if (! $day) aria-current="true" @endif>{{ __('Week') }}</a><a href="{{ $here(['day' => ($day ?? (today()->betweenIncluded($from, $from->addDays(6)) ? today() : $from))->toDateString()]) }}" @if ($day) aria-current="true" @endif>{{ __('One day') }}</a></nav>
        </div>
        @if ($day)<nav class="chips" aria-label="{{ __('Day of the week') }}">@foreach ($week as $d)@php $d = CarbonImmutable::parse($d); @endphp<a href="{{ $here(['day' => $d->toDateString()]) }}" @if ($d->isSameDay($day)) aria-current="true" @endif>{{ Learn::day($d) }} <small>{{ Local::digits($d->day) }}</small></a>@endforeach</nav>@endif
        <div id="calendar" data-fresh>
            @if ($clashes)<div class="strip r" role="alert"><span><b>{{ __('Two classes at one time.') }}</b>@foreach (array_slice($clashes, 0, 3) as $x)<span>{{ __(':day at :time: :one and :two both need :what.', ['day' => Learn::day(CarbonImmutable::parse($x->day)), 'time' => ClassTime::time(max($x->one->starts_at, $x->two->starts_at)), 'one' => $x->one->subject->t('name'), 'two' => $x->two->subject->t('name'), 'what' => $x->what]) }}</span>@endforeach @if (count($clashes) > 3)<span>{{ __('And :n more.', ['n' => Local::digits(count($clashes) - 3)]) }}</span>@endif</span></div>@endif
            @foreach ($holidays as $h)<p class="strip y"><span><b>{{ $h->t('name') }}</b> <span>{{ $h->days() }}. {{ __('No weekly class is held.') }}</span></span></p>@endforeach
            @if ($days->flatten(1)->isEmpty())<p>{{ __('No class in this time.') }}</p>@endif
            <div class="box over"><div class="cal" style="--len:{{ $last - $first }};--days:{{ $days->count() }}" data-first="{{ $first }}" data-new="{{ route('staff.lms.class', array_filter(['batch' => $batch])) }}">
                <div class="hrs" aria-hidden="true">@for ($h = $first + 60; $h < $last; $h += 60)<span style="--s:{{ $h - $first }}">{{ ClassTime::time(sprintf('%02d:00', intdiv($h, 60))) }}</span>@endfor</div>
                @foreach ($days as $date => $classes)@php $d = CarbonImmutable::parse($date); @endphp
                    <section @class(['today' => $d->isToday(), 'free' => $classes->isEmpty()])><h2>{{ Learn::day($d) }}<b>{{ Local::digits($d->day) }}</b></h2><div class="dayin" data-day="{{ $date }}">
                        @if ($d->isToday() && $now > $first && $now < $last)<i class="nowline" style="--s:{{ $now - $first }}"></i>@endif
                        @foreach ($classes as $c)@php $s = Calendar::minutes($c->starts_at); $m = Calendar::minutes($c->ends_at) - $s; @endphp
                            <a @class(['slot', $c->subject->colour(), 'off' => $c->off, 'bad' => $c->clash]) href="{{ route('staff.lms.class', [$c, 'day' => $date]) }}" data-pane @unless ($c->move) draggable="true" data-move="{{ route('staff.lms.class.move', $c) }}" @endunless data-at="{{ $c->starts_at }}" style="--s:{{ $s - $first }};--m:{{ $m }};--l:{{ $c->lane }};--n:{{ $c->lanes }}"><b>{{ $c->subject->t('name') }}</b><small>{{ ClassTime::time($c->starts_at) }}{{ $c->place() ? ', '.$c->place() : '' }}</small><small>{{ collect([$c->batch?->label(), $c->takenBy()])->filter()->join(', ') }}</small>@if (! $c->off && $c->cover)<small class="stand">{{ $c->insteadOf() ?? __('This day only') }}</small>@endif @if ($c->isGone())<small class="gone">{{ $c->move->words() }}</small>@elseif ($c->off)<small class="gone">{{ __('Cancelled:why', ['why' => $c->off->why ? ': '.$c->off->why : '']) }}</small>@elseif ($c->move)<small class="stand">{{ $c->move->from($c) }}</small>@elseif ($c->on_day)<small>{{ __('This day only') }}</small>@endif</a>
                        @endforeach</div></section>
                @endforeach
            </div></div>
        </div>
        <p class="muted hint">{{ __('Press a class to change it, or to cancel it for that day.') }} <span class="mouse">{{ __('Drag it to another time or day, or press an empty place to add one there.') }}</span></p>
    @endif
@endsection
