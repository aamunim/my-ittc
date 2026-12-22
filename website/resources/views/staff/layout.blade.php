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
    <script src="{{ asset('js/files.js') }}?v={{ filemtime(public_path('js/files.js')) }}" defer></script>
    <script src="{{ asset('js/learn.js') }}?v={{ filemtime(public_path('js/learn.js')) }}" defer></script>
</head>
<body @if (session('staff')) data-ping="{{ route('staff.ping') }}" data-files="{{ route('staff.files') }}" @endif>
@if (session('staff'))
    @php $waiting = App\Models\Message::whereNull('answered_at')->count(); @endphp
    <nav id="menu" aria-label="Staff only মেনু">
        <a class="brand" href="{{ route('staff.dashboard') }}"><img src="{{ asset('img/logo.png') }}" alt="" width="36" height="33"> Staff only</a>
        <ul>
            @foreach (App\Support\Panel::menu() as $entry)
                @if (! $entry)<li class="line"></li>@continue @endif
                @php [$icon, $label, $to] = $entry; @endphp
                <li>
                    @if (is_array($to))
                        <details @if (collect($to)->contains(fn ($link) => App\Support\Panel::here($link[1]))) open @endif>
                            <summary><x-icon :name="$icon"/>{{ $label }}</summary>
                            <ul>@foreach ($to as [$name, $url])<li><a href="{{ $url }}" @if (App\Support\Panel::here($url)) aria-current="page" @endif>{{ $name }}</a></li>@endforeach</ul>
                        </details>
                    @else
                        <a href="{{ $to }}" @if (App\Support\Panel::here($to)) aria-current="page" @endif><x-icon :name="$icon"/>{{ $label }}@if ($icon === 'mail' && $waiting)<em class="count">{{ App\Support\Local::digits($waiting) }}<span class="sr">টা উত্তর বাকি</span></em>@endif</a>
                    @endif
                </li>
            @endforeach
        </ul>
        <div class="me">
            <b>{{ session('staff.name') }}</b>
            <a href="{{ route('home') }}" target="_blank" rel="noopener">সাইট দেখুন</a>
            <form method="post" action="{{ route('staff.logout') }}">@csrf<button class="link">বের হোন</button></form>
        </div>
    </nav>
    <div class="top">
        <a class="seek" href="{{ route('staff.search') }}" data-seek><x-icon name="search"/>সব জায়গায় খুঁজুন<kbd>Ctrl K</kbd></a>
        <a class="btn line" href="{{ route('home') }}" target="_blank" rel="noopener">সাইট দেখুন</a>
        <button type="button" class="btn blue" aria-expanded="false" aria-controls="new"><x-icon name="plus"/>নতুন</button>
    </div>
    <div id="new">@include('staff.new')</div>
    <nav class="foot" aria-label="নিচের মেনু">
        <a href="{{ route('staff.dashboard') }}" @if (App\Support\Panel::here(route('staff.dashboard'))) aria-current="page" @endif><x-icon name="home"/>শুরু</a>
        <button type="button" aria-expanded="false" aria-controls="new"><x-icon name="plus"/>নতুন</button>
        <a href="{{ route('staff.messages') }}" @if (App\Support\Panel::here(route('staff.messages'))) aria-current="page" @endif><x-icon name="mail"/>বার্তা@if ($waiting)<em class="count">{{ App\Support\Local::digits($waiting) }}</em>@endif</a>
        <button type="button" aria-expanded="false" aria-controls="menu"><x-icon name="menu"/>মেনু</button>
    </nav>
    <dialog class="search" aria-label="সব জায়গায় খুঁজুন">
        <form action="{{ route('staff.search') }}" role="search">
            <input type="search" name="q" placeholder="নোটিশ, নাম, পাতা বা সেটিং লিখুন" aria-label="খুঁজুন" autocomplete="off" maxlength="80">
            <button type="button" class="link" data-close>বন্ধ</button>
        </form>
        <div data-found aria-live="polite"></div>
    </dialog>
@endif
<main @class(['alone' => ! session('staff')])>
    @if (session('ok'))
        <div class="ok" role="status">
            <p>{{ session('ok') }}</p>
            @if (session('undo'))
                <form method="post" action="{{ route('staff.trash.restore') }}">
                    @csrf
                    @foreach (session('undo') as $name)<input type="hidden" name="names[]" value="{{ $name }}">@endforeach
                    <button class="link">ফেরান</button>
                </form>
            @endif
        </div>
    @endif
    @if (session('notice'))<p class="note" role="status">{{ session('notice') }}</p>@endif
    @if ($errors->any())
        <div class="bad" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>
    @endif
    @yield('content')
</main>
</body>
</html>
