@extends('layout')
@section('title', __('Contact'))
@section('head')
    <h1>{{ __('Contact') }}</h1>
@endsection
@section('content')
    <div class="contact">
        <dl>
            <dt>{{ __('Address') }}</dt>
            <dd>{{ $site->get('address') }}<br><a href="https://www.google.com/maps/search/?api=1&query={{ urlencode($site->get('name').', '.$site->get('address')) }}">{{ __('See on the map') }}</a></dd>
            @if ($phone = $site->get('phone'))<dt>{{ __('Phone') }}</dt><dd><a href="tel:+{{ $site::dial($phone) }}">{{ $phone }}</a></dd>@endif
            @if ($wa = $site->get('whatsapp'))<dt>WhatsApp</dt><dd><a href="https://wa.me/{{ $site::dial($wa) }}">{{ $wa }}</a></dd>@endif
            @if ($email = $site->get('email'))<dt>{{ __('Email') }}</dt><dd><a href="mailto:{{ $email }}">{{ $email }}</a></dd>@endif
        </dl>
        @if (session('sent'))
            <div class="sent" role="status"><h2>{{ __('Message received') }}</h2><p>{{ __('The college will get in touch with you.') }}</p></div>
        @else
            <form method="post" action="{{ route('contact') }}">
                @csrf
                <h2>{{ __('Send a message') }}</h2>
                @foreach ($errors->all() as $error)<p class="error" role="alert">{{ $error }}</p>@endforeach
                <label>{{ __('Name') }}<input name="name" value="{{ old('name') }}" autocomplete="name" required maxlength="120"></label>
                <label>{{ __('Phone or email') }}<input name="contact" value="{{ old('contact') }}" autocomplete="tel" required maxlength="160"></label>
                <label>{{ __('Message') }}<textarea name="body" rows="6" required maxlength="4000">{{ old('body') }}</textarea></label>
                <label class="trap" aria-hidden="true">{{ __('Leave this empty') }}<input name="website" tabindex="-1" autocomplete="off"></label>
                <button class="btn">{{ __('Send a message') }}</button>
            </form>
        @endif
    </div>
@endsection
