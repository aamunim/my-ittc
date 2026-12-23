@extends('learn.layout')
@section('title', $title)
@section('look', 'night')
@php use App\Support\Local; $count = count($attempt->sheet); @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.quizzes'), 'label' => __('Quizzes')])
    <form class="quiz" method="post" action="{{ route('learn.answers', $attempt->id) }}" data-quiz data-bad="{{ __('Not saved. Please check the internet.') }}" @if ($left !== null) data-left="{{ $left }}" @endif>
        @csrf
        <div class="clockbar"><b class="grow">{{ $title }}</b>@if ($left !== null)<span class="tag y" role="timer" data-clock aria-label="{{ __('Time left') }}">{{ Local::digits(intdiv($left, 60).':'.str_pad($left % 60, 2, '0', STR_PAD_LEFT)) }}</span>@endif</div>
        <div class="seg" data-seg hidden>@foreach ($attempt->sheet as $i => $q)<button type="button" aria-label="{{ __('Question :n of :all', ['n' => Local::digits($i + 1), 'all' => Local::digits($count)]) }}"></button>@endforeach</div>
        <p class="bad" data-unsaved hidden role="alert"></p>
        @foreach ($attempt->sheet as $i => $q)
            <fieldset tabindex="-1"><legend><small>{{ __('Question :n of :all', ['n' => Local::digits($i + 1), 'all' => Local::digits($count)]) }}</small>{{ $q['body'] }}</legend>
                @foreach ($q['options'] as $j => $option)<label class="opt"><span class="grow">{{ $option }}</span><input type="radio" name="a[{{ $i }}]" value="{{ $j }}" @checked(($attempt->answers[$i] ?? null) === $j)></label>@endforeach
            </fieldset>
        @endforeach
        <div class="steps"><button type="button" class="btn line" data-before hidden>{{ __('Before') }}</button><button type="button" class="btn sun" data-next hidden>{{ __('Next question') }}</button><button class="btn sun" data-end data-ask="{{ __('Some questions have no answer yet. Finish anyway?') }}">{{ __('Finish') }}</button></div>
    </form>
@endsection
@push('scripts')<script src="{{ asset('js/learn-quiz.js') }}?v={{ filemtime(public_path('js/learn-quiz.js')) }}" type="module"></script>@endpush
