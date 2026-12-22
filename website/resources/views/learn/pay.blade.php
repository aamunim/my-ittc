@extends('learn.layout')
@section('title', __('Payment'))
{{-- A form may not lead to another site (Content-Security-Policy), so this page does. --}}
@push('head')<meta http-equiv="refresh" content="1;url={{ $url }}">@endpush
@section('content')
    <div class="lock">
        <x-icon name="card"/>
        <h1>{{ __('Opening the payment page') }}</h1>
        <p>{{ __('You are paying :amount. Come back here when it is done.', ['amount' => $amount]) }}</p>
        <a class="btn blue" href="{{ $url }}">{{ __('Continue') }}</a>
        <a class="lk" href="{{ route('learn.today') }}">{{ __('Back') }}</a>
    </div>
@endsection
