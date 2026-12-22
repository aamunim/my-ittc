@extends('layout')
@section('title', 'যোগাযোগ')
@section('head')
    <h1>যোগাযোগ</h1>
@endsection
@section('content')
    <div class="contact">
        <dl>
            <dt>ঠিকানা</dt>
            <dd>{{ $site->get('address') }}<br><a href="https://www.google.com/maps/search/?api=1&query={{ urlencode($site->get('name_en').', '.$site->get('address')) }}">ম্যাপে দেখুন</a></dd>
            @if ($phone = $site->get('phone'))<dt>ফোন</dt><dd><a href="tel:+{{ $site::dial($phone) }}">{{ $phone }}</a></dd>@endif
            @if ($wa = $site->get('whatsapp'))<dt>WhatsApp</dt><dd><a href="https://wa.me/{{ $site::dial($wa) }}">{{ $wa }}</a></dd>@endif
            @if ($email = $site->get('email'))<dt>ইমেইল</dt><dd><a href="mailto:{{ $email }}">{{ $email }}</a></dd>@endif
        </dl>
        @if (session('sent'))
            <div class="sent" role="status"><h2>বার্তা পৌঁছেছে</h2><p>কলেজ থেকে আপনার সাথে যোগাযোগ করা হবে।</p></div>
        @else
            <form method="post" action="{{ route('contact') }}">
                @csrf
                <h2>বার্তা পাঠান</h2>
                @foreach ($errors->all() as $error)<p class="error" role="alert">{{ $error }}</p>@endforeach
                <label>নাম<input name="name" value="{{ old('name') }}" autocomplete="name" required maxlength="120"></label>
                <label>ফোন বা ইমেইল<input name="contact" value="{{ old('contact') }}" autocomplete="tel" required maxlength="160"></label>
                <label>বার্তা<textarea name="body" rows="6" required maxlength="4000">{{ old('body') }}</textarea></label>
                <label class="trap" aria-hidden="true">এটা ফাঁকা রাখুন<input name="website" tabindex="-1" autocomplete="off"></label>
                <button class="btn">বার্তা পাঠান</button>
            </form>
        @endif
    </div>
@endsection
