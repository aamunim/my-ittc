@extends('learn.layout')
@section('title', __('Assignments'))
@section('content')
    <h1>{{ __('Assignments') }}</h1>
    <p class="sub">{{ __('What is due comes first.') }}</p>
    @include('learn.fee')
    @if ($waiting->isEmpty())<p class="none"><x-icon name="pen"/>{{ __('Nothing is waiting. Well done.') }}</p>@else<ul class="ls">@foreach ($waiting as $t)@include('learn.parts.task')@endforeach</ul>@endif
    @if ($rest->isNotEmpty())<section class="gap"><h2>{{ __('Before') }}</h2><ul class="ls">@foreach ($rest as $t)@include('learn.parts.task')@endforeach</ul>{{ $rest->links('parts.pages') }}</section>@endif
@endsection
