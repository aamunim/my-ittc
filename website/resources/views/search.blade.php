@extends('layout')
@section('title', __('Search'))
@push('head')
    <meta name="robots" content="noindex">
@endpush
@section('head')
    <h1>{{ __('Search') }}</h1>
    @include('parts.find')
@endsection
@section('content')
    @if ($search === '')
        @include('parts.gha-menu')
    @elseif ($found->isEmpty())
        <p class="none">{{ __('Nothing was found by that name.') }}</p>
    @else
        <ul class="rows big">
            @foreach ($found as [$kind, $title, $url])<li><time>{{ $kind }}</time><a href="{{ $url }}">{{ $title }}</a></li>@endforeach
        </ul>
    @endif
@endsection
