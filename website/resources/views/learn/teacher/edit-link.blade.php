@extends('learn.layout')
@section('title', __('Link of the online class'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.routine', ['from' => $day->toDateString()]), 'label' => __('Class routine')])
    <h1>{{ __('Link of the online class') }}</h1>
    <p class="sub">{{ $about }}</p>
    <form class="form" method="post" action="{{ route('learn.class.link', [$class->id, $day->toDateString()]) }}">@csrf
        <label class="fld"><span>{{ __('Link') }}</span><input name="link" value="{{ old('link', $class->link) }}" placeholder="https://meet.google.com/…" maxlength="2000" inputmode="url" autocomplete="off"><small>{{ __('From Google Meet, Zoom or another. Empty: the class is not online.') }}</small></label>
        @if ($choices)<label class="fld"><span>{{ __('For which days') }}</span><select name="for">@foreach ($choices as [$key, $name])<option value="{{ $key }}" @selected(old('for', $for) === $key)>{{ $name }}</option>@endforeach</select></label>@endif
        @if ($note)<p>{{ $note }}</p>@endif
        <button class="btn blue">{{ __('Save') }}</button>
    </form>
@endsection
