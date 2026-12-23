@extends('learn.layout')
@section('title', __('Assignments'))
@section('content')
    <div class="row"><h1 class="grow">{{ __('Assignments') }}</h1><a class="btn blue" href="{{ route('learn.task.edit') }}">{{ __('New assignment') }}</a></div>
    <div class="gap">@if ($tasks->isEmpty())<p class="none"><x-icon name="pen"/>{{ __('No assignments yet.') }}</p>@else<ul class="ls">@foreach ($tasks as $t)@include('learn.parts.task')@endforeach</ul>{{ $tasks->links('parts.pages') }}@endif</div>
@endsection
