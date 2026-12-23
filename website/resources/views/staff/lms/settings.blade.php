@extends('staff.layout')
@section('title', __('LMS settings'))
@section('content')
    <div class="title"><h1>{{ __('LMS settings') }}</h1><p class="saved" data-said role="status"></p></div>
    <div class="sets">
        <nav aria-label="{{ __('LMS settings') }}">@foreach ($pages as $key => $name)<a href="{{ route('staff.lms.settings', $key === 'enter' ? [] : ['page' => $key]) }}" @if ($key === $page) aria-current="page" @endif>{{ $name }}</a>@endforeach</nav>
        @include("staff.lms.set-$page")
    </div>
@endsection
