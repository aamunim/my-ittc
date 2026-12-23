@extends('learn.layout')
@section('title', __('Quizzes'))
@section('content')
    <h1>{{ __('Quizzes') }}</h1>
    @include('learn.fee')
    <section class="gap"><h2>{{ __('Open now') }}</h2>
        @if ($open->isEmpty())<p class="none"><x-icon name="quiz"/>{{ __('No quiz is open now.') }}</p>@else<ul class="ls">@foreach ($open as $z)@include('learn.parts.quiz')@endforeach</ul>@endif
    </section>
    @if ($practice->isNotEmpty())
        <section class="gap"><h2>{{ __('Practice') }}</h2><p>{{ __('As often as you like. It is not counted.') }}</p>
            <ul class="ls">@foreach ($practice as $s)<li class="{{ $s->colour() }}"><div><span class="ico of"><x-icon name="book"/></span><span class="grow"><b>{{ $s->t('name') }}</b><small>{{ trans_choice(':n question|:n questions', $s->bank_count, ['n' => App\Support\Local::digits($s->bank_count)]) }}</small></span><form method="post" action="{{ route('learn.practise', $s->id) }}">@csrf <button class="btn line sm">{{ __('Practise') }}</button></form></div></li>@endforeach</ul></section>
    @endif
    @if ($rest->isNotEmpty())<section class="gap"><h2>{{ __('Before and later') }}</h2><ul class="ls">@foreach ($rest as $z)@include('learn.parts.quiz')@endforeach</ul>{{ $rest->links('parts.pages') }}</section>@endif
@endsection
