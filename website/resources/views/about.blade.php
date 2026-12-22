@extends('layout')
@section('title', 'কলেজ সম্পর্কে')
@section('head')
    <h1>কলেজ সম্পর্কে</h1>
    <p>{{ $site->get('hero_text') }}</p>
@endsection
@section('content')
    <ul class="doors">
        @foreach ($site->menu()['college']['items'] as [$label, $url])
            <li><a href="{{ $url }}">{{ $label }} <x-arrow/></a></li>
        @endforeach
    </ul>
@endsection
