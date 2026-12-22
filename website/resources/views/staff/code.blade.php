@extends('staff.layout')
@section('title', __('2FA code'))
@section('content')
    <img src="{{ asset('img/logo.png') }}" alt="" width="64" height="59">
    <h1>{{ __('2FA code') }}</h1>
    <p>{{ __('Enter the 6-digit MY ITTC code from your authenticator app.') }}</p>
    <form method="post" action="{{ route('staff.code') }}">
        @csrf
        <label>{{ __('Code') }}<input class="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required autofocus></label>
        <button class="btn">{{ __('Sign in') }}</button>
    </form>
    <p><a href="{{ route('staff.login') }}">{{ __('Sign in with another account') }}</a></p>
@endsection
