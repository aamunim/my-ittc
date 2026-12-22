@extends('staff.layout')
@section('title', $quiz->exists ? $quiz->t('title') : __('New quiz'))
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.quizzes') }}">{{ __('Quizzes') }}</a></p>
    <h1>{{ $quiz->exists ? $quiz->t('title') : __('New quiz') }}</h1>
    <p>{{ $subject->t('name') }}: <a href="{{ route('staff.lms.bank', ['subject' => $subject->id]) }}">{{ __('Question bank of this subject') }}</a></p>
    @if ($quiz->exists)<section class="box lms"><h2>{{ __('Results') }}</h2>@include('learn.parts.quiz-results')</section>@endif
    <form method="post" action="{{ $quiz->exists ? route('staff.lms.quiz', $quiz) : route('staff.lms.quiz', ['subject' => $subject->id]) }}" data-guard>@csrf<div class="box lms">@include('learn.parts.quiz-form')</div><div class="save"><button class="btn">{{ __('Save') }}</button></div></form>
    @if ($quiz->exists)<form method="post" action="{{ route('staff.lms.quiz.delete', $quiz) }}" data-ask="{{ __('Delete the quiz?') }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the quiz') }}</button></form>@endif
@endsection
