@extends('staff.layout')
@section('title', __('Who changed what'))
@section('content')
    <h1>{{ __('Who changed what') }}</h1>
    @include('staff.log')
    {{ $activities->links('parts.pages') }}
@endsection
