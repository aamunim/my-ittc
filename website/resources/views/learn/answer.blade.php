@extends('learn.layout')
@section('title', $title)
@php use App\Support\Local; @endphp
@section('content')
    <form class="quiz" method="post" action="{{ route('learn.answers', $attempt->id) }}" data-quiz data-bad="{{ __('Not saved. Please check the internet.') }}" @if ($left !== null) data-left="{{ $left }}" @endif>
        @csrf
        <div class="clockbar"><b class="grow">{{ $title }}</b>@if ($left !== null)<span class="tag y" role="timer" data-clock aria-label="{{ __('Time left') }}">{{ Local::digits(intdiv($left, 60).':'.str_pad($left % 60, 2, '0', STR_PAD_LEFT)) }}</span>@endif</div>
        <p class="bad" data-unsaved hidden role="alert"></p>
        @foreach ($attempt->sheet as $i => $q)
            <fieldset><legend>{{ Local::digits($i + 1) }}. {{ $q['body'] }}</legend>
                @foreach ($q['options'] as $j => $option)<label class="opt"><input type="radio" name="a[{{ $i }}]" value="{{ $j }}" @checked(($attempt->answers[$i] ?? null) === $j)><span>{{ $option }}</span></label>@endforeach
            </fieldset>
        @endforeach
        <button class="btn blue gap" data-end data-ask="{{ __('Some questions have no answer yet. Finish anyway?') }}">{{ __('Finish') }}</button>
    </form>
@endsection
@push('scripts')<script src="{{ asset('js/learn-quiz.js') }}?v={{ filemtime(public_path('js/learn-quiz.js')) }}" type="module"></script>@endpush
