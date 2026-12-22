@extends('layout')
@section('title', __('Page not found'))
@section('head')
    <h1>{{ __('Page not found') }}</h1>
    <p>{{ __('Its address may have changed. Please look in the menu above.') }}</p>
@endsection
@section('content')
    <p class="calls"><a class="btn" href="{{ route('home') }}">{{ __('Go to the home page') }}</a></p>
@endsection
