@extends('learn.layout')
@section('title', __('Today'))
@section('content')
    @include('learn.hello')
    @if ($me->feeAct() === 'lock')
        @include('learn.locked')
    @else
        @include('learn.fee')
        <p>{{ __('Your subjects and lessons will be here soon.') }}</p>
    @endif
@endsection
