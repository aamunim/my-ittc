@extends('learn.layout')
@section('title', __('Which class was it?'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.today'), 'label' => __('Today')])
    <h1>{{ __('Which class was it?') }}</h1>
    @include('learn.parts.found', ['f' => $find, 'choices' => $choices])
@endsection
