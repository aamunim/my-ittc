@extends('learn.layout')
@section('title', __('Attendance'))
@php use App\Models\Learn\{ClassTime, MeetDay, RollCall}; use App\Support\Local; @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.routine', ['from' => $day->toDateString()]), 'label' => __('Class routine')])
    <h1>{{ __('Attendance') }}</h1>
    <p class="sub">{{ collect([$class->subject->t('name'), $class->batch?->label(), Local::date($day), ClassTime::time($class->starts_at)])->filter()->join(', ') }}</p>
    @if ($unknown->isNotEmpty())<div class="say warn-say"><p><b>{{ trans_choice(':n person in the class is not known|:n people in the class are not known', $unknown->count(), ['n' => Local::digits($unknown->count())]) }}</b></p></div><ul class="ls gap-b">@foreach ($unknown as $g)<li><a href="{{ route('learn.guest', $g->id) }}"><span class="grow"><b>“{{ $g->name ?: __('No name') }}”</b><small>{{ MeetDay::about($g->within()) }}</small></span><span class="tag y">{{ __('Who is this?') }}</span></a></li>@endforeach</ul>@endif
    @if ($students->isEmpty())<p>{{ __('Nobody is in it yet.') }}</p>@else
        <p>{{ $filled ? __('Filled in from Google Meet. Change what is not right.') : __('Everyone is marked here. Change those who are not.') }}@if ($call) {{ __('Saved by :name.', ['name' => $call->who]) }}@endif</p>
        <form method="post" action="{{ route('learn.call', [$class->id, $day->toDateString()]) }}">@csrf
            <ul class="ls roll" data-roll>@foreach ($students as $s) @php $now = old("state.$s->id", $was[$s->id] ?? 'p'); @endphp<li><fieldset><legend><span class="av a{{ $s->id % 5 }}" aria-hidden="true">{{ mb_strtoupper(mb_substr($s->name, 0, 1)) }}</span><b>{{ $s->name }}</b> <small>{{ Local::digits($s->code) }}@if ($leaves->contains($s->id)), {{ __('On leave') }}@endif @if ($held), {{ MeetDay::about($held->partsOf($s->id)) }}@endif</small></legend><div class="pts">@foreach (RollCall::states() as $state => $name)<label class="st-{{ $state }}"><input type="radio" name="state[{{ $s->id }}]" value="{{ $state }}" @checked($now === $state)><span>{{ $name }}</span></label>@endforeach</div></fieldset></li>@endforeach</ul>
            <div class="steps stay"><p role="status" data-count data-words="{{ __(':here here, :late late, :absent absent', ['here' => '%p', 'late' => '%l', 'absent' => '%a']) }}"></p><button class="btn blue">{{ __('Save') }}</button></div>
        </form>
    @endif
@endsection
