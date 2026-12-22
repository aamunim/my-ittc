@extends('staff.layout')
@section('title', '2FA কোড')
@section('content')
    <img src="{{ asset('img/logo.png') }}" alt="" width="64" height="59">
    <h1>2FA কোড</h1>
    <p>আপনার authenticator অ্যাপে MY ITTC-র ৬ সংখ্যার কোডটা দিন।</p>
    <form method="post" action="{{ route('staff.code') }}">
        @csrf
        <label>কোড<input class="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required autofocus></label>
        <button class="btn">ঢুকুন</button>
    </form>
    <p><a href="{{ route('staff.login') }}">অন্য অ্যাকাউন্ট দিয়ে ঢুকুন</a></p>
@endsection
