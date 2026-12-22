@extends('staff.layout')
@section('title', __('Sign in'))
@section('content')
    <img src="{{ asset('img/logo.png') }}" alt="" width="64" height="59">
    <h1>Staff only</h1>
    @if (! $ready)
        <p class="note">{{ __('Sign-in is not set up yet: SUPABASE_URL and SUPABASE_ANON_KEY are needed in the server\'s .env.') }}</p>
    @else
        <p>{{ __('Use the email and password of the MY ITTC admin panel.') }}</p>
        <form method="post" action="{{ route('staff.login') }}">
            @csrf
            <label>{{ __('Email') }}<input type="email" name="email" value="{{ old('email') }}" autocomplete="username" required autofocus></label>
            <label>{{ __('Password') }}<input type="password" name="password" autocomplete="current-password" required></label>
            <button class="btn">{{ __('Continue') }}</button>
        </form>
    @endif
    <p><a href="{{ route('home') }}">{{ __('Back to the site') }}</a></p>
@endsection
