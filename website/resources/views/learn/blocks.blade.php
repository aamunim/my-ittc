{{-- A page of blocks, which the app draws too (App\Http\Controllers\Learn\MeetController). --}}
@extends('learn.layout')
@section('title', $title)
@if ($again)@push('head')<meta http-equiv="refresh" content="{{ $again }}">@endpush @endif
@section('content')
    @include('learn.parts.back', ['to' => route('learn.today'), 'label' => __('Today')])
    <h1>{{ $title }}</h1>
    @if ($sub)<p class="sub">{{ $sub }}</p>@endif
    <div class="blocks">@each('learn.parts.block', $blocks, 'b')</div>
@endsection
