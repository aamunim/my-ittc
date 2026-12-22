@extends('staff.layout')
@section('title', __('LMS: routine'))
@php use App\Support\{Learn, Local}; use App\Models\Learn\ClassTime; @endphp
@section('content')
    <div class="title"><h1>{{ __('Routine') }}</h1>@if ($subjects)<a class="btn blue" href="{{ route('staff.lms.class', array_filter(['batch' => $batch])) }}"><x-icon name="plus"/>{{ __('Add a class') }}</a>@endif</div>
    @if (! $subjects)<p>{{ __('First add a subject:') }} <a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a></p>@else
        <form class="find lmsfind" role="search"><input type="hidden" name="from" value="{{ $from->toDateString() }}">
            <select name="batch" aria-label="{{ __('Batch') }}" data-go><option value="">{{ __('All batches') }}</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected($batch === $b->id)>{{ $b->label() }}</option>@endforeach</select></form>
        <p class="weeks"><a href="{{ route('staff.lms.routine', array_filter(['batch' => $batch, 'from' => $from->subWeek()->toDateString()])) }}">{{ __('Previous week') }}</a> <b>{{ __(':from to :fromb', ['from' => Local::shortDate($from), 'fromb' => Local::shortDate($from->addDays(6))]) }}</b> <a href="{{ route('staff.lms.routine', array_filter(['batch' => $batch, 'from' => $from->addWeek()->toDateString()])) }}">{{ __('Next week') }}</a></p>
        <p class="hint">{{ __('Press a class to change it, or to cancel it for that day.') }}</p>
        <div class="box over"><div class="wk">
            @foreach ($days as $date => $classes)
                @php $day = \Carbon\CarbonImmutable::parse($date); @endphp
                <div @class(['today' => $day->isToday()])><h3>{{ Learn::day($day) }}<small>{{ Local::shortDate($day) }}</small></h3>
                    @foreach ($classes as $c)
                        <a @class(['hol' => $c->off]) href="{{ route('staff.lms.class', [$c, 'day' => $date]) }}"><small>{{ ClassTime::time($c->starts_at) }}{{ $c->place() ? ', '.$c->place() : '' }}</small><b>{{ $c->subject->t('name') }}</b><small>{{ collect([$c->batch?->label(), $c->takenBy()])->filter()->join(', ') }}</small>@if ($c->off)<em class="tag r">{{ __('Cancelled:why', ['why' => $c->off->why ? ': '.$c->off->why : '']) }}</em>@elseif ($c->on_day)<em class="tag b">{{ __('This day only') }}</em>@endif</a>
                    @endforeach
                </div>
            @endforeach
        </div></div>
        <section class="box lms gap"><h2>{{ __('Holiday') }}</h2><p>{{ __('All classes of that day are cancelled together.') }}</p>
            <form class="line-form" method="post" action="{{ route('staff.lms.holiday') }}" data-ask="{{ __('Cancel all classes of that day?') }}">@csrf<label>{{ __('Day') }}<input type="date" name="day" value="{{ old('day') }}" required></label><label>{{ __('Reason') }}<input name="why" maxlength="200" placeholder="{{ __('For example: Victory Day') }}"></label><button class="btn">{{ __('Cancel all classes') }}</button></form></section>
    @endif
@endsection
