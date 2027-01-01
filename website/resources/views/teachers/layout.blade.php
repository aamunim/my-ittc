@php $bangla = App\Support\Local::bangla(); $v = fn ($file) => asset($file).'?v='.filemtime(public_path($file)); @endphp
<!doctype html>
<html lang="{{ app()->getLocale() }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title') | ITTC</title>
    <meta name="theme-color" content="#FFFFFF">
    <link rel="icon" href="{{ asset('img/icon.png') }}">
    <link rel="preload" href="{{ asset($bangla ? 'fonts/anek-bangla.woff2' : 'fonts/anek-latin.woff2') }}" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="{{ $v('css/learn.css') }}">
    <link rel="stylesheet" href="{{ $v('css/repo.css') }}">
    <link rel="stylesheet" href="{{ $v('css/teachers.css') }}">
</head>
<body class="repo">
<header class="top">
    <a class="brand" href="{{ route('teachers.index') }}"><img src="{{ asset('img/logo.png') }}" alt="" width="44" height="41"><span>{{ __("Teachers' repository") }}<small>{{ $site->get('name') }}</small></span></a>
    <span class="grow"></span>
    @isset($me)@include('learn.parts.roles')@endisset
    <a class="lang" href="{{ $site->otherLanguage() }}" lang="{{ $bangla ? 'en' : 'bn' }}">{{ $bangla ? 'English' : 'বাংলা' }}</a>
    @isset($me)
        @if ($lms ?? false)<a class="bell" href="{{ route('learn.notices') }}" aria-label="{{ __('What is new') }}{{ $unread ? ' ('.App\Support\Local::digits($unread).')' : '' }}"><x-icon name="bell"/>@if ($unread)<b>{{ App\Support\Local::digits(min($unread, 99)) }}</b>@endif</a>@endif
        <details class="who">
            <summary class="av" aria-label="{{ __('Your account') }}">{{ mb_strtoupper(mb_substr($me->called(), 0, 1)) }}</summary>
            <div>
                <b>{{ $me->called() }}</b><small>{{ __('Teacher') }}</small>
                @if ($lms ?? false)<a class="lk" href="{{ route('learn.today') }}">{{ __('Go to the LMS') }}</a>@endif
                <form method="post" action="{{ route('teachers.logout') }}">@csrf<button class="btn line sm">{{ __('Sign out') }}</button></form>
            </div>
        </details>
    @endisset
</header>
@yield('hero')
<main class="pg">
    @if (session('notice'))<p class="say" role="status">{{ session('notice') }}</p>@endif
    @if (session('ok'))<p class="say ok-say" role="status">{{ session('ok') }}</p>@endif
    @if ($errors->any())<div class="bad" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>@endif
    @yield('content')
</main>
@include('parts.bottom')
<footer class="foot"><a href="{{ route('home') }}">{{ $site->get('name') }}</a>@if ($phone = $site->get('phone'))<a href="tel:+{{ $site::dial($phone) }}">{{ $phone }}</a>@endif</footer>
@if ($bangla)<script src="{{ $v('js/staff-bn.js') }}" defer></script>@endif
@foreach (['learn', 'send', 'repo'] as $script)<script src="{{ $v("js/$script.js") }}" defer></script>@endforeach
@include('parts.count', ['who' => $me ?? null])
</body>
</html>
