@extends('staff.layout')
@section('title', __('LMS: teachers'))
@php use App\Support\Local; @endphp
@section('content')
    <h1>{{ __('Teachers') }}</h1>
    @if ($login = session('login'))
        @php $text = implode("\n", [__('Sign in to ITTC Learn at: :learn', ['learn' => route('learn.login')]), __('Mobile number: :n', ['n' => $login[1]]), __('First password: :password', ['password' => $login[2]]), __('Please set your own password when you sign in.')]); @endphp
        <div class="ok" role="status">
            <div>
                <p>{{ __(':login: first password', ['login' => $login[0]]) }} <b class="pass">{{ $login[2] }}</b></p>
                <p>{{ __('It is not shown again, so tell the teacher now. The teacher sets their own password at the first sign-in.') }}</p>
                <p><a class="btn wa" href="https://wa.me/88{{ $login[1] }}?text={{ rawurlencode($text) }}" target="_blank" rel="noopener">{{ __('Send by WhatsApp') }}</a></p>
            </div>
        </div>
    @endif
    <section class="box lms">
        <h2>{{ __('New teacher') }}</h2>
        <p>{{ __('The teacher signs in to the LMS with this number and password. They do not see Staff only or any fees.') }}</p>
        <form class="line-form" method="post" action="{{ route('staff.lms.teachers') }}">
            @csrf
            <label>{{ __('Name') }}<input name="name" value="{{ old('name') }}" required maxlength="200"></label>
            <label>{{ __('Name (English)') }}<input name="name_en" value="{{ old('name_en') }}" maxlength="200"></label>
            <label>{{ __('Mobile number') }}<input name="phone" value="{{ old('phone') }}" inputmode="tel" required maxlength="20"></label>
            <button class="btn blue">{{ __('Add') }}</button>
        </form>
    </section>
    @if ($teachers->isNotEmpty())
        <ul class="records box">
            @foreach ($teachers as $t)
                <li>@include('staff.lms.face', ['name' => $t->name, 'id' => $t->id])
                    <details class="grow person">
                        <summary><b>{{ $t->name }}</b>@unless ($t->is_active) <em>{{ __('Cannot enter') }}</em>@endunless
                            <small>{{ $t->phone }}, {{ $t->seen_at ? __('Last here :seenat', ['seenat' => Local::date($t->seen_at)]) : __('Never here yet') }}</small></summary>
                        <form class="line-form" method="post" action="{{ route('staff.lms.teachers.save', $t) }}">
                            @csrf @method('PUT')
                            <label>{{ __('Name') }}<input name="name" value="{{ $t->name }}" required maxlength="200"></label>
                            <label>{{ __('Name (English)') }}<input name="name_en" value="{{ $t->name_en }}" maxlength="200"></label>
                            <label>{{ __('Mobile number') }}<input name="phone" value="{{ $t->phone }}" inputmode="tel" required maxlength="20"></label>
                            <label class="check"><input type="checkbox" name="is_active" value="1" @checked($t->is_active)> {{ __('Can enter') }}</label>
                            <button class="btn">{{ __('Save') }}</button>
                        </form>
                        <form method="post" action="{{ route('staff.lms.teachers.password', $t) }}" data-ask="{{ __(':name: give a new password? The present one stops working.', ['name' => $t->name]) }}">@csrf<button class="link">{{ __('Password forgotten? Give a new one') }}</button></form>
                    </details>
                </li>
            @endforeach
        </ul>
    @endif
@endsection
