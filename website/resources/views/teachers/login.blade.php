@extends('teachers.layout')
@section('title', __("Teachers' repository"))
@section('content')
    <div class="door"><div class="cover c0"><div><b>{{ __("Teachers' repository") }}</b><p>{{ __('Slides, notes and handouts of every subject, class by class. Only the teachers of the college see them.') }}</p></div>@include('learn.parts.pil', ['parts' => [100, 100, 60, 20, 0, 0]])</div>
    <div class="lg">
        <h1>{{ __('Sign in') }}</h1>
        @if ($open)
            <p>{{ __('Your mobile number and password, the same as in the LMS.') }}</p>
            <form class="lg" style="margin:0" method="post" action="{{ route('teachers.login') }}">@csrf
                <label class="fld"><span>{{ __('Mobile number, or staff email') }}</span><input name="who" value="{{ old('who') }}" autocomplete="username" autocapitalize="none" required maxlength="200" autofocus></label>
                <label class="fld"><span>{{ __('Password') }}</span><input type="password" name="password" autocomplete="current-password" required maxlength="200"></label>
                <button class="btn blue">{{ __('Sign in') }}</button>
            </form>
            <small>{{ __('Forgot the password? The office can give you a new one.') }}</small>
        @else
            <p>{{ __('Signing in is not possible now. Please ask the office.') }}</p>
        @endif
    </div></div>
@endsection
