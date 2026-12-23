<!doctype html>
<html lang="{{ app()->getLocale() }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title') | Staff only</title>
    <link rel="icon" href="{{ asset('img/icon.png') }}">
    @if (App\Support\Local::bangla())<script src="{{ asset('js/staff-bn.js') }}?v={{ filemtime(public_path('js/staff-bn.js')) }}" defer></script>@endif
    @stack('head')
    <link rel="stylesheet" href="{{ asset('css/staff.css') }}?v={{ filemtime(public_path('css/staff.css')) }}">
    <script src="{{ asset('js/staff.js') }}?v={{ filemtime(public_path('js/staff.js')) }}" defer></script>
    <script src="{{ asset('js/files.js') }}?v={{ filemtime(public_path('js/files.js')) }}" defer></script>
    <script src="{{ asset('js/learn.js') }}?v={{ filemtime(public_path('js/learn.js')) }}" defer></script>
</head>
<body @if (session('staff')) data-ping="{{ route('staff.ping') }}" data-files="{{ route('staff.files') }}" @endif>
@if (session('staff'))
    @php $waiting = App\Models\Message::whereNull('answered_at')->count(); @endphp
    <nav id="menu" aria-label="{{ __('Staff only menu') }}">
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
                        <a href="{{ $to }}" @if (App\Support\Panel::here($to)) aria-current="page" @endif><x-icon :name="$icon"/>{{ $label }}@if ($icon === 'mail' && $waiting)<em class="count">{{ App\Support\Local::digits($waiting) }}<span class="sr">{{ __('waiting for an answer') }}</span></em>@endif</a>
                    @endif
                </li>
            @endforeach
        </ul>
        <div class="me">
            <b>{{ session('staff.name') }}</b>
            <a href="{{ route('home') }}" target="_blank" rel="noopener">{{ __('View site') }}</a>
            @include('staff.tongue')
            <form method="post" action="{{ route('staff.logout') }}">@csrf<button class="link">{{ __('Sign out') }}</button></form>
        </div>
    </nav>
    <div class="top">
        <a class="seek" href="{{ route('staff.search') }}" data-seek><x-icon name="search"/>{{ __('Search everywhere') }}<kbd>Ctrl K</kbd></a>
        <a class="btn line" href="{{ route('home') }}" target="_blank" rel="noopener">{{ __('View site') }}</a>
        @include('staff.tongue')
        <button type="button" class="btn blue" aria-expanded="false" aria-controls="new"><x-icon name="plus"/>{{ __('New') }}</button>
    </div>
    <div id="new">@include('staff.new')</div>
    <nav class="foot" aria-label="{{ __('Bottom menu') }}">
        <a href="{{ route('staff.dashboard') }}" @if (App\Support\Panel::here(route('staff.dashboard'))) aria-current="page" @endif><x-icon name="home"/>{{ __('Dashboard') }}</a>
        <button type="button" aria-expanded="false" aria-controls="new"><x-icon name="plus"/>{{ __('New') }}</button>
        <a href="{{ route('staff.messages') }}" @if (App\Support\Panel::here(route('staff.messages'))) aria-current="page" @endif><x-icon name="mail"/>{{ __('Messages') }}@if ($waiting)<em class="count">{{ App\Support\Local::digits($waiting) }}</em>@endif</a>
        <button type="button" aria-expanded="false" aria-controls="menu"><x-icon name="menu"/>{{ __('Menu') }}</button>
    </nav>
    <dialog class="search" aria-label="{{ __('Search everywhere') }}">
        <form action="{{ route('staff.search') }}" role="search">
            <input type="search" name="q" placeholder="{{ __('Type a notice, name, page or setting') }}" aria-label="{{ __('Search') }}" autocomplete="off" maxlength="80">
            <button type="button" class="link" data-close>{{ __('Close') }}</button>
        </form>
        <div data-found aria-live="polite"></div>
    </dialog>
@endif
<main @class(['alone' => ! session('staff'), 'inlms' => request()->routeIs('staff.lms.*')])>
    @unless (session('staff'))@include('staff.tongue')@endunless
    @if (session('ok'))
        <div class="ok" role="status">
            <p>{{ session('ok') }}</p>
            @if (session('undo'))
                <form method="post" action="{{ route('staff.trash.restore') }}">
                    @csrf
                    @foreach (session('undo') as $name)<input type="hidden" name="names[]" value="{{ $name }}">@endforeach
                    <button class="link">{{ __('Bring back') }}</button>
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
