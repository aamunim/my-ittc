@extends('layout')
@section('title', __('About the college'))
@section('head')
    <h1>{{ __('About the college') }}</h1>
    <p>{{ $site->get('hero_text') }}</p>
@endsection
@section('content')
    <ul class="doors">
        @foreach ($site->menu()['college']['items'] as [$label, $url])
            <li><a href="{{ $url }}">{{ $label }} <x-arrow/></a></li>
        @endforeach
    </ul>
@endsection
