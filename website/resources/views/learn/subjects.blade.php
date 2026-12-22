@extends('learn.layout')
@section('title', __('Subjects'))
@section('content')
    <h1>{{ $done ? __('Subjects') : __('My subjects') }}</h1>
    @if ($done)<p class="sub">{{ $me->batch?->label() }}</p>@include('learn.fee')@endif
    @if ($subjects->isEmpty())
        <p>{{ $done ? __('No subject has been added for your batch yet.') : __('The office has not given you a subject yet.') }}</p>
    @else
        <ul class="ls">
            @foreach ($subjects as $s)
                <li><a href="{{ route('learn.subject', $s->id) }}">
                    <span class="grow"><b class="big">{{ $s->t('name') }}</b><small>{{ collect([$s->taughtBy(), $s->countLessons()])->filter()->join(', ') }}</small></span>
                    @if ($done)<span class="bar"><i style="width:{{ $done[$s->id] }}%"></i></span><b>{{ App\Support\Local::digits($done[$s->id]) }}%</b>@endif
                </a></li>
            @endforeach
        </ul>
    @endif
@endsection
