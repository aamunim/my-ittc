@extends('learn.layout')
@section('title', __('Attendance'))
@php use App\Models\Learn\{ClassTime, RollCall}; use App\Support\Local; @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.routine', ['from' => $day->toDateString()]), 'label' => __('Class routine')])
    <h1>{{ __('Attendance') }}</h1>
    <p class="sub">{{ collect([$class->subject->t('name'), $class->batch?->label(), Local::date($day), ClassTime::time($class->starts_at)])->filter()->join(', ') }}</p>
    @if ($students->isEmpty())<p>{{ __('Nobody is in it yet.') }}</p>@else
        <p>{{ __('Everyone is marked here. Change those who are not.') }}@if ($call) {{ __('Saved by :name.', ['name' => $call->who]) }}@endif</p>
        <form method="post" action="{{ route('learn.call', [$class->id, $day->toDateString()]) }}">@csrf
            <ul class="ls roll">@foreach ($students as $s) @php $now = old("state.$s->id", $was[$s->id] ?? 'p'); @endphp<li><fieldset><legend><b>{{ $s->name }}</b> <small>{{ Local::digits($s->code) }}</small></legend><div class="pts">@foreach (RollCall::states() as $state => $name)<label class="st-{{ $state }}"><input type="radio" name="state[{{ $s->id }}]" value="{{ $state }}" @checked($now === $state)><span>{{ $name }}</span></label>@endforeach</div></fieldset></li>@endforeach</ul>
            <button class="btn blue gap">{{ __('Save') }}</button>
        </form>
    @endif
@endsection
