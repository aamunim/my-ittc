@extends('learn.layout')
@section('title', $task->exists ? __('Change the assignment') : __('New assignment'))
@section('content')
    @include('learn.parts.back', ['to' => $task->exists ? route('learn.task', $task->id) : route('learn.work'), 'label' => $task->exists ? $task->t('title') : __('Assignments')])
    <h1>{{ $task->exists ? __('Change the assignment') : __('New assignment') }}</h1>
    @if ($subjects->isEmpty())<p>{{ __('You have no subject yet. The office gives them.') }}</p>@else
        <form class="form" method="post" action="{{ route('learn.task.edit', array_filter([$task->id])) }}" enctype="multipart/form-data">@csrf @include('learn.parts.task-form')<button class="btn blue">{{ $task->exists ? __('Save') : __('Give to the class') }}</button></form>
        @if ($task->exists)<form class="form" method="post" action="{{ route('learn.task.delete', $task->id) }}">@csrf @method('DELETE')<button class="lk">{{ __('Delete the assignment') }}</button></form>@endif
    @endif
@endsection
