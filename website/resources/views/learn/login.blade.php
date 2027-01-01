@extends('learn.layout')
@section('title', __('Sign in'))
@section('content')
    <div class="door"><div class="cover c0"><div><b>ITTC Learn</b><p>{{ __('Lessons, assignments, quizzes and marks, all in one place.') }}</p></div>@include('learn.parts.pil', ['parts' => [100, 100, 60, 20, 0, 0]])</div>
    <div class="lg">
        <h1>{{ __('Sign in') }}</h1>
        @if (! $open)
            <p>{{ __('ITTC Learn is not open yet. The college will tell you when it opens.') }}</p>
            <p><a href="{{ route('home') }}">{{ __('Go to the home page') }}</a></p>
        @else
            <p>{{ __('Trainees: the same roll number and password as in the MY ITTC app. Teachers: your mobile number and password.') }} {{ __('Staff who teach: your staff email and password open it too.') }}</p>
            <form class="lg" style="margin:0" method="post" action="{{ route('learn.login') }}">
                @csrf
                <label class="fld"><span>{{ __('Roll or mobile number') }}</span><input name="who" value="{{ old('who') }}" autocomplete="username" autocapitalize="characters" required maxlength="200" autofocus></label>
                <label class="fld"><span>{{ __('Password') }}</span><input type="password" name="password" autocomplete="current-password" required maxlength="200"></label>
                <button class="btn blue">{{ __('Sign in') }}</button>
            </form>
            @if ($codes)
                <details @if ($errors->has('phone')) open @endif>
                    <summary>{{ __('Trainee: sign in with a code by SMS') }}</summary>
                    <form method="post" action="{{ route('learn.code.send') }}">
                        @csrf
                        <label class="fld"><span>{{ __('Mobile number given to the office') }}</span><input name="phone" value="{{ old('phone') }}" inputmode="tel" autocomplete="tel" required maxlength="20"></label>
                        <button class="btn line">{{ __('Send the code') }}</button>
                    </form>
                </details>
            @endif
            @if (App\Support\Learn::inApp())<p><a href="myittc://signin">{{ __('A trainee? Go to the app\'s own sign-in page') }}</a></p>@endif
            <small>{{ __('Forgot the password? The office can give you a new one.') }}</small>
        @endif
        @unless (App\Support\Learn::inApp())<p><a href="{{ route('teachers.index') }}">{{ __("Teachers' repository") }}</a></p>@endunless
    </div></div>
@endsection
