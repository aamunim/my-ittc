@extends('staff.layout')
@section('title', __('Dashboard'))
@php use App\Support\Local; @endphp
@section('content')
    <h1>{{ match (true) { now()->hour < 5 => __('Good night'), now()->hour < 12 => __('Good morning'), now()->hour < 16 => __('Good afternoon'), now()->hour < 19 => __('Good afternoon'), default => __('Good evening') } }}, {{ session('staff.name') }}</h1>
    <p class="lead">{{ [__('Sunday'), __('Monday'), __('Tuesday'), __('Wednesday'), __('Thursday'), __('Friday'), __('Saturday')][now()->dayOfWeek] }}, {{ Local::date(now()) }}</p>
    <div class="fast">@include('staff.new')</div>
    <div class="split">
        <section class="box">
            <h2>{{ __('To do today') }}</h2>
            <ul class="todo">
                @forelse ($todo as [$icon, $tone, $title, $note, $button, $url])
                    <li>
                        <span class="mark {{ $tone }}"><x-icon :name="$icon"/></span>
                        <div><b>{{ $title }}</b><small>{{ $note }}</small></div>
                        <a class="btn line small" href="{{ $url }}">{{ $button }}</a>
                    </li>
                @empty
                    <li><span class="mark green"><x-icon name="done"/></span><div><b>{{ __('All done') }}</b><small>{{ __('No message waits for an answer, and nothing needs fixing.') }}</small></div></li>
                @endforelse
            </ul>
        </section>
        <div class="stack">
        <section class="box visits">
            <h2>{{ __('Visitors this week') }}</h2>
            <p class="figure"><b>{{ Local::digits(number_format($visitors->sum())) }}</b> {{ __('people') }} @include('staff.change')</p>
            @include('staff.bars')
            <p><small>@if ($pages->isNotEmpty()){{ __('Most seen: :pages', ['pages' => $pages->pluck(0)->join(', ')]) }}@else {{ __('Counting has only just begun.') }}@endif</small></p>
            <p><a href="{{ route('staff.visits') }}">{{ __('All the figures') }}</a></p>
        </section>
        <section class="box">
            <h2>{{ __('Latest changes') }}</h2>
            @include('staff.log')
            <p><a href="{{ route('staff.activity') }}">{{ __('All changes') }}</a></p>
        </section>
        </div>
    </div>
@endsection
