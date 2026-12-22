@extends('staff.layout')
@section('title', 'লগইন')
@section('content')
    <img src="{{ asset('img/logo.png') }}" alt="" width="64" height="59">
    <h1>Staff only</h1>
    @if (! $ready)
        <p class="note">লগইন এখনো চালু হয়নি: সার্ভারের .env-এ SUPABASE_URL আর SUPABASE_ANON_KEY বসাতে হবে।</p>
    @else
        <p>MY ITTC অ্যাডমিন প্যানেলের ইমেইল আর পাসওয়ার্ড দিয়ে ঢুকুন।</p>
        <form method="post" action="{{ route('staff.login') }}">
            @csrf
            <label>ইমেইল<input type="email" name="email" value="{{ old('email') }}" autocomplete="username" required autofocus></label>
            <label>পাসওয়ার্ড<input type="password" name="password" autocomplete="current-password" required></label>
            <button class="btn">এগিয়ে যান</button>
        </form>
    @endif
    <p><a href="{{ route('home') }}">সাইটে ফিরুন</a></p>
@endsection
