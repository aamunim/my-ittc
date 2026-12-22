@extends('staff.layout')
@section('title', __('Calendar'))
@php use App\Support\Local; $name = fn ($m) => mb_substr(Local::date($m), 2); @endphp
@section('content')
    <div class="title">
        <h1>{{ $name($month) }}</h1>
        <nav class="row" aria-label="{{ __('Change month') }}">
            <a class="btn line small" href="{{ route('staff.calendar', ['month' => $month->subMonth()->format('Y-m')]) }}">{{ __('Previous month') }}</a>
            @if (! $month->isCurrentMonth())<a class="btn line small" href="{{ route('staff.calendar') }}">{{ __('This month') }}</a>@endif
            <a class="btn line small" href="{{ route('staff.calendar', ['month' => $month->addMonth()->format('Y-m')]) }}">{{ __('Next month') }}</a>
        </nav>
    </div>
    <p class="lead">{{ __('What comes on the site each day, and what goes. Press "+" on a day to write a notice for that date: it goes on the site by itself that day.') }}</p>
    <div class="month box">
        <div class="week" aria-hidden="true">@foreach ([__('Sun'), __('Mon'), __('Tue'), __('Wed'), __('Thu'), __('Fri'), __('Sat')] as $d)<b>{{ $d }}</b>@endforeach</div>
        <ol>
            @foreach ($days as $day)
                @php $list = $on[$day->toDateString()] ?? []; @endphp
                <li @class(['other' => ! $day->isSameMonth($month), 'today' => $day->isToday(), 'free' => ! $list])>
                    <div><time datetime="{{ $day->toDateString() }}">{{ Local::digits($day->day) }}<span> {{ mb_substr(Local::shortDate($day), mb_strlen(Local::digits($day->day)) + 1) }}</span></time><a href="{{ route('staff.records.create', ['notice', 'date' => $day->toDateString()]) }}" aria-label="{{ __(':day: new notice', ['day' => Local::shortDate($day)]) }}">+</a></div>
                    @foreach ($list as $e)
                        <a @class(['entry', 'ends' => $e['ends'], 'off' => $e['off']]) href="{{ $e['url'] }}"><small>{{ $e['what'] }}{{ $e['ends'] ? __(', last day') : '' }}{{ $e['off'] ? __(', not on the site') : '' }}</small><span>{{ $e['title'] }}</span></a>
                    @endforeach
                </li>
            @endforeach
        </ol>
    </div>
@endsection
