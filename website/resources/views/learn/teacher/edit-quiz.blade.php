@extends('learn.layout')
@section('title', $quiz->exists ? __('Change the quiz') : __('New quiz'))
@section('content')
    @include('learn.parts.back', ['to' => $quiz->exists ? route('learn.quiz', $quiz->id) : route('learn.quizzes'), 'label' => $quiz->exists ? $quiz->t('title') : __('Quizzes')])
    <h1>{{ $quiz->exists ? __('Change the quiz') : __('New quiz') }}</h1>
    <p class="sub">{{ $subject->t('name') }}. <a href="{{ route('learn.bank', ['subject' => $subject->id]) }}">{{ __('Question bank') }}</a></p>
    <form class="form" method="post" action="{{ $quiz->exists ? route('learn.quiz.edit', $quiz->id) : route('learn.quiz.edit', ['subject' => $subject->id]) }}">@csrf @include('learn.parts.quiz-form')<button class="btn blue gap">{{ $quiz->exists ? __('Save') : __('Give to the class') }}</button></form>
    @if ($quiz->exists)<form class="form" method="post" action="{{ route('learn.quiz.delete', $quiz->id) }}">@csrf @method('DELETE')<button class="lk">{{ __('Delete the quiz') }}</button></form>@endif
@endsection
