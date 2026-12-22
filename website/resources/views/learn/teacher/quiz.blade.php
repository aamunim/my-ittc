@extends('learn.layout')
@section('title', $quiz->t('title'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.quizzes'), 'label' => __('Quizzes')])
    <div class="row"><h1 class="grow">{{ $quiz->t('title') }}</h1><a class="btn line" href="{{ route('learn.quiz.edit', $quiz->id) }}">{{ __('Change') }}</a></div>
    <p class="sub">{{ collect([$quiz->subject->t('name'), $quiz->batch?->label(), $quiz->about()])->filter()->join(', ') }} @if (! $quiz->is_published)<span class="tag">{{ __('Hidden') }}</span>@endif</p>
    @include('learn.parts.quiz-results')
@endsection
