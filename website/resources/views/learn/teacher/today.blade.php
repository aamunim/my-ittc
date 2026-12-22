@extends('learn.layout')
@section('title', __('Today'))
@section('content')
    @include('learn.hello')
    <p>{{ __('Your subjects and papers will be here soon.') }}</p>
@endsection
