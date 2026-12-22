@extends('learn.layout')
@section('title', $lesson->exists ? __('Change the lesson') : __('Add a lesson'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.subject', $subject->id), 'label' => $subject->t('name')])
    <h1>{{ $lesson->exists ? __('Change the lesson') : __('Add a lesson') }}</h1>
    <form class="form" method="post" action="{{ route('learn.lesson.edit', array_filter([$subject->id, $lesson->id])) }}" enctype="multipart/form-data">
        @csrf
        @include('learn.parts.lesson-form')
        <button class="btn blue">{{ __('Save') }}</button>
    </form>
@endsection
