@extends('learn.layout')
@section('title', __('Quizzes'))
@section('content')
    <div class="row"><h1 class="grow">{{ __('Quizzes') }}</h1><a class="btn line" href="{{ route('learn.bank') }}">{{ __('Question bank') }}</a></div>
    @if ($subjects->isEmpty())<p class="none"><x-icon name="quiz"/>{{ __('You have no subject yet. The office gives them.') }}</p>@else
        <form class="find" action="{{ route('learn.quiz.edit') }}"><select name="subject" required aria-label="{{ __('Subject') }}"><option value="">{{ __('Subject') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($subjects->count() === 1)>{{ $s->t('name') }}</option>@endforeach</select><button class="btn blue">{{ __('New quiz') }}</button></form>
    @endif
    <div class="gap">@if ($quizzes->isEmpty())<p class="none"><x-icon name="quiz"/>{{ __('No quizzes yet. First put questions in the bank.') }}</p>@else<ul class="ls">@foreach ($quizzes as $z)@include('learn.parts.quiz')@endforeach</ul>{{ $quizzes->links('parts.pages') }}@endif</div>
@endsection
