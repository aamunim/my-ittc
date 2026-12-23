@extends('learn.layout')
@section('title', __('Class recording'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.subject', [$subject->id, 'show' => 'recordings']), 'label' => $subject->t('name')])
    <h1>{{ __('Class recording') }}</h1>
    @if ($one->class_id)<p class="sub">{{ collect([$one->when(), $one->batch?->label()])->filter()->join(', ') }}</p>@endif
    <form class="form" method="post" action="{{ route('learn.recording.edit', array_filter([$subject->id, $one->id])) }}">@csrf
        @if (! $one->class_id)
            <label class="fld"><span>{{ __('Batch') }}</span><select name="batch_id"><option value="">{{ __('All who learn the subject') }}</option>@foreach ($batches as $b)<option value="{{ $b->id }}" @selected((int) old('batch_id', $one->batch_id) === $b->id)>{{ $b->label() }}</option>@endforeach</select></label>
            <label class="fld"><span>{{ __('Day of the class') }}</span><input type="date" name="day" value="{{ old('day', $one->day->toDateString()) }}" max="{{ today()->toDateString() }}" required></label>
        @elseif (! $one->exists)<input type="hidden" name="class" value="{{ $one->class_id }}"><input type="hidden" name="day" value="{{ $one->day->toDateString() }}">@endif
        @include('learn.parts.recording-form')
        <button class="btn blue">{{ __('Save') }}</button>
    </form>
    @if ($one->class_id && ! $one->exists)<form class="gap" method="post" action="{{ route('learn.recording.none', [$subject->id, 'class' => $one->class_id, 'day' => $one->day->toDateString()]) }}">@csrf @method('DELETE')<button class="btn line">{{ __('It was not recorded') }}</button></form>@endif
@endsection
