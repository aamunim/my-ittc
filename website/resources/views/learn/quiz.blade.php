@extends('learn.layout')
@section('title', $quiz->t('title'))
@php use App\Support\Local; @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.quizzes'), 'label' => __('Quizzes')])
    <h1>{{ $quiz->t('title') }}</h1>
    <p class="sub">{{ $quiz->subject->t('name') }}, {{ $quiz->about() }}</p>
    @if ($quiz->isOpen())
        <ul class="prose plain">
            @if ($quiz->minutes)<li>{{ __('The time runs from when you press Start, also if you close the page.') }}</li>@endif
            <li>{{ __('Your answers are saved as you choose them.') }}</li>
            <li>{{ __('You can take it once.') }}</li>
            <li>{{ $quiz->tells_now ? __('You see the right answers when you finish.') : __('You see the right answers once the quiz has closed.') }}</li>
            @if ($quiz->counts)<li>{{ __('It counts towards the in-course total.') }}</li>@endif
        </ul>
        <form class="gap" method="post" action="{{ route('learn.quiz.start', $quiz->id) }}">@csrf <button class="btn blue">{{ __('Start') }}</button></form>
    @else
        <p>{{ $quiz->opens_at->isFuture() ? __('It is not open yet.') : __('It has closed, and you did not take it.') }}</p>
    @endif
@endsection
