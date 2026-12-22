@extends('learn.layout')
@section('title', $material->exists ? __('Change the material') : __('Add a material'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.subject', [$subject->id, 'show' => 'materials']), 'label' => $subject->t('name')])
    <h1>{{ $material->exists ? __('Change the material') : __('Add a material') }}</h1>
    <form class="form" method="post" action="{{ route('learn.material.edit', array_filter([$subject->id, $material->id])) }}" enctype="multipart/form-data">
        @csrf
        <label class="fld"><span>{{ __('For which lesson') }}</span>
            <select name="lesson"><option value="">{{ __('The whole subject') }}</option>@foreach ($subject->lessons as $l)<option value="{{ $l->id }}" @selected((int) old('lesson', $material->lesson_id) === $l->id)>{{ $l->t('title') }}</option>@endforeach</select></label>
        @include('learn.parts.material-form')
        <button class="btn blue">{{ __('Save') }}</button>
    </form>
@endsection
