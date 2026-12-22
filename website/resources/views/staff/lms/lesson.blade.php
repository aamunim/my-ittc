@extends('staff.layout')
@section('title', $lesson->exists ? $lesson->t('title') : __('New lesson'))
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a> › <a href="{{ route('staff.lms.subject', $subject) }}">{{ $subject->t('name') }}</a></p>
    <h1>{{ $lesson->exists ? $lesson->t('title') : __('New lesson') }}</h1>
    <form method="post" action="{{ route('staff.lms.lesson', array_filter([$subject->id, $lesson->id])) }}" enctype="multipart/form-data" data-guard>
        @csrf
        <fieldset>
            @include('learn.parts.lesson-form')
            <label class="check"><input type="checkbox" name="is_published" value="1" @checked(old('kind') ? old('is_published') : $lesson->is_published)> {{ __('Trainees can see it') }}</label>
        </fieldset>
        <div class="save"><button class="btn">{{ __('Save') }}</button>@if ($lesson->file)<a href="{{ route('staff.lms.file', $lesson->file) }}" target="_blank" rel="noopener">{{ __('See the PDF now in use') }}</a>@endif</div>
    </form>
    @if ($lesson->exists)<form method="post" action="{{ route('staff.lms.lesson.delete', $lesson) }}" data-ask="{{ __('Delete the lesson? Who has finished it and the trainees\' notes go too. To only take it away, untick "Trainees can see it".') }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the lesson') }}</button></form>@endif
@endsection
