@extends('learn.layout')
@section('title', __('Code by SMS'))
@section('content')
    <form class="lg" method="post" action="{{ route('learn.code') }}">
        @csrf
        <h1>{{ __('Code by SMS') }}</h1>
        <p>{{ __('We sent a code to :phone.', ['phone' => App\Support\Local::digits($phone)]) }}</p>
        <label class="fld"><span>{{ __('Code') }}</span><input name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="12" autofocus></label>
        <button class="btn blue">{{ __('Sign in') }}</button>
        <a class="lk" href="{{ route('learn.login') }}">{{ __('Back') }}</a>
    </form>
@endsection
