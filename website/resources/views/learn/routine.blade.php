@extends('learn.layout')
@section('title', __('Class routine'))
@php use App\Support\{Learn, Local}; @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.today'), 'label' => __('Today')])
    <h1>{{ __('Class routine') }}</h1>
    <p class="sub">{{ __(':from to :to', ['from' => Local::shortDate($from), 'to' => Local::shortDate($from->addDays(6))]) }}</p>
    <div class="row acts top0"><a class="btn line sm" href="{{ route('learn.routine', ['from' => $from->subWeek()->toDateString()]) }}">{{ __('Previous week') }}</a><a class="btn line sm" href="{{ route('learn.routine', ['from' => $from->addWeek()->toDateString()]) }}">{{ __('Next week') }}</a></div>
    @if ($days->flatten(1)->isEmpty())<p class="none"><x-icon name="calendar"/>{{ __('No classes in this week.') }}</p>@endif
    <div class="half wide">
        @foreach ($days as $date => $classes)
            @if ($classes->isNotEmpty())
                @php $day = \Carbon\CarbonImmutable::parse($date); @endphp
                <section class="dayof"><h2>{{ Learn::day($day) }} <small>{{ Local::shortDate($day) }}</small>@if ($day->isToday()) <span class="tag b">{{ __('Today') }}</span>@endif</h2>@include('learn.parts.classes')</section>
            @endif
        @endforeach
    </div>
    @if ($holidays->isNotEmpty())<section><h2>{{ __('Holidays ahead') }}</h2><ul class="ls">@foreach ($holidays as $h)<li><div><span class="grow"><b>{{ $h->t('name') }}</b><small>{{ $h->days() }}</small></span></div></li>@endforeach</ul></section>@endif
@endsection
