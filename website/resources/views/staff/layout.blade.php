<!doctype html>
<html lang="bn">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title') | Staff only</title>
    <link rel="icon" href="{{ asset('img/icon.png') }}">
    @stack('head')
    <link rel="stylesheet" href="{{ asset('css/staff.css') }}?v={{ filemtime(public_path('css/staff.css')) }}">
    <script src="{{ asset('js/staff.js') }}?v={{ filemtime(public_path('js/staff.js')) }}" defer></script>
</head>
<body @if (session('staff')) data-ping="{{ route('staff.ping') }}" @endif>
@if (session('staff'))
    @php
        $menu = [
            'সাইট' => [['শুরু', route('staff.dashboard')], ['ডিজাইন', route('staff.design')], ['হোম পেজ', route('staff.home')], ['নতুন খবর', route('staff.records.index', 'news')], ['হোম পেজের স্লাইড', route('staff.records.index', 'slide')], ['সেটিং', route('staff.settings')], ['পাতার লেখা', route('staff.records.index', 'page')], ['জরুরি মেনু', route('staff.records.index', 'link')]],
            'লেখা ও ফাইল' => collect(config('site.lists'))->map(fn ($l, $k) => [$l['label'], route('staff.records.index', $k)])->values()->all(),
            'মানুষ ও ছবি' => [...collect(config('site.people'))->map(fn ($l, $k) => [$l['label'], route('staff.records.index', $k)])->values()->all(), ['ছবির গ্যালারি', route('staff.records.index', 'album')]],
            'আরও' => [['আসা বার্তা', route('staff.messages')], ['কে কী বদলেছেন', route('staff.activity')]],
        ];
    @endphp
    <header>
        <a class="brand" href="{{ route('staff.dashboard') }}"><img src="{{ asset('img/logo.png') }}" alt="" width="36" height="33"> Staff only</a>
        <button type="button" class="burger" aria-expanded="false" aria-controls="menu">মেনু</button>
    </header>
    <nav id="menu" aria-label="Staff only মেনু">
        @foreach ($menu as $group => $links)
            <h2>{{ $group }}</h2>
            <ul>
                @foreach ($links as [$label, $url])
                    <li><a href="{{ $url }}" @if (url()->current() === $url || ((str_contains($url, '/content/') || $url === route('staff.home')) && str_starts_with(url()->current(), "$url/"))) aria-current="page" @endif>{{ $label }}</a></li>
                @endforeach
            </ul>
        @endforeach
        <div class="me">
            <b>{{ session('staff.name') }}</b>
            <a href="{{ route('home') }}" target="_blank" rel="noopener">সাইট দেখুন</a>
            <form method="post" action="{{ route('staff.logout') }}">@csrf<button class="link">বের হোন</button></form>
        </div>
    </nav>
@endif
<main @class(['alone' => ! session('staff')])>
    @if (session('ok'))<p class="ok" role="status">{{ session('ok') }}</p>@endif
    @if (session('notice'))<p class="note" role="status">{{ session('notice') }}</p>@endif
    @if ($errors->any())
        <div class="bad" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>
    @endif
    @yield('content')
</main>
</body>
</html>
