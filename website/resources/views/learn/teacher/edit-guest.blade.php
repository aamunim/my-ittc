@extends('learn.layout')
@section('title', __('Who is this?'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.call', [$class->id, $day->toDateString()]), 'label' => __('Attendance')])
    <h1>{{ __('Who is “:name”?', ['name' => $guest->name ?: __('No name')]) }}</h1>
    <p class="sub">{{ $about }}</p>
    <form class="form" method="post" action="{{ route('learn.guest', $guest->id) }}">@csrf
        <label class="fld"><span>{{ __('This is') }}</span><select name="is" required><option value="">{{ __('Choose') }}</option>@foreach ($choices as [$key, $name])<option value="{{ $key }}" @selected(old('is', $is) === $key)>{{ $name }}</option>@endforeach</select></label>
        <button class="btn blue">{{ __('Save') }}</button>
    </form>
@endsection
