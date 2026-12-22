@extends('learn.layout')
@section('title', __('Question'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.questions'), 'label' => $me->isTeacher() ? __('Questions') : __('Questions and answers')])
    <ul class="one">@include('learn.parts.question', ['q' => $question, 'whole' => true])</ul>
    <form class="form gap" method="post" action="{{ route('learn.answer', $question->id) }}" enctype="multipart/form-data">@csrf
        <label class="fld"><span>{{ $question->student_id === ($me->isTeacher() ? null : $me->id) ? __('Add to your question') : __('Your answer') }}</span><textarea name="body" rows="5" maxlength="5000" required data-or-voice>{{ old('body') }}</textarea></label>
        @if ($me->isTeacher())@include('learn.parts.voice')@endif
        <button class="btn blue gap">{{ __('Send') }}</button>
    </form>
@endsection
