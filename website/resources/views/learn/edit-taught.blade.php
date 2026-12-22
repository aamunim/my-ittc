@extends('learn.layout')
@section('title', $one->exists ? __('Change the class') : __('Add a class'))
@php use App\Models\Learn\Taught; @endphp
@section('content')
    @include('learn.parts.back', ['to' => $one->exists ? route('learn.taught', $one->id) : route('learn.teaching'), 'label' => $one->exists ? $one->topic : 'Practice Teaching'])
    <h1>{{ $one->exists ? __('Change the class') : __('Add a class') }}</h1>
    <p class="sub">{{ __('Fill this in and the lesson plan becomes a neat PDF.') }}</p>
    <form class="form" method="post" action="{{ route('learn.taught.edit', array_filter([$one->id])) }}">@csrf
        @if ($one->observed_at)<p><b>{{ $one->topic }}, {{ $one->class }}, {{ App\Support\Local::date($one->day) }}.</b> {{ __('It was observed, so these stay as they are.') }}</p>@else @include('learn.parts.taught-what')@endif
        @foreach (Taught::plan() as $part => $label)<label class="fld"><span>{{ $label }}</span><textarea name="{{ $part }}" rows="{{ $part === 'steps' ? 6 : 3 }}" maxlength="5000">{{ old($part, $one->$part) }}</textarea></label>@endforeach
        <button class="btn blue">{{ __('Save') }}</button>
    </form>
@endsection
