<!doctype html>
<html lang="bn" data-release="{{ config('site.release') }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@hasSection('title')@yield('title') | @endif{{ $site->get('name') }}</title>
    <meta name="description" content="@yield('description', $site->get('hero_text'))">
    <meta property="og:title" content="@yield('title', $site->get('name'))">
    <meta property="og:description" content="@yield('description', $site->get('hero_text'))">
    <meta property="og:image" content="@yield('image', $site->image('hero_image') ?? asset('img/icon.png'))">
    <meta name="theme-color" content="{{ ['kho' => '#0F75BD', 'ga' => '#0B2440'][$site->design] ?? '#FFFFFF' }}">
    <link rel="icon" href="{{ asset('img/icon.png') }}">
    <link rel="apple-touch-icon" href="{{ asset('img/icon.png') }}">
    <link rel="preload" href="{{ asset('fonts/anek-bangla.woff2') }}" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="{{ asset('css/site.css') }}?v={{ filemtime(public_path('css/site.css')) }}">
    @if ($site->design === 'ga')<link rel="stylesheet" href="{{ asset('css/ga.css') }}?v={{ filemtime(public_path('css/ga.css')) }}">@endif
    <script src="{{ asset('js/site.js') }}?v={{ filemtime(public_path('js/site.js')) }}" defer></script>
</head>
<body class="{{ $site->design }} @yield('body')">
<a class="skip" href="#main">মূল লেখায় যান</a>
@isset($preview)
    <div class="preview">
        <span>{{ config("site.designs.$preview.name") }}: শুধু আপনি দেখছেন।</span>
        <a href="{{ route('staff.design') }}">ডিজাইনের পাতায় ফিরুন</a>
    </div>
@endisset
@foreach ($site->links(urgent: true) as $link)
    <a class="urgent" href="{{ $link->href() }}">{{ $link->label }} <x-arrow/></a>
@endforeach
<header class="top">
    <div class="wrap bar">
        <a class="brand" href="{{ route('home') }}">
            <img src="{{ asset('img/logo.png') }}" alt="" width="50" height="50">
            <span>{{ $site->get('name') }}<small lang="en">{{ $site->get('name_en') }}</small>@if ($site->design === 'ga')<i>EIIN {{ $site->get('eiin') }} | জাতীয় বিশ্ববিদ্যালয় কোড {{ $site->get('nu_code') }}</i>@endif</span>
        </a>
        @if ($site->design === 'ga')
            <div class="ask">
                @if ($phone = $site->get('phone'))<a href="tel:+{{ $site::dial($phone) }}"><small>ভর্তির খোঁজ</small>{{ $phone }}</a>@endif
                <a class="btn" href="{{ route('page', 'admission') }}">ভর্তির তথ্য <x-arrow/></a>
            </div>
        @endif
        <button class="burger" type="button" aria-expanded="false" aria-controls="nav" aria-label="মেনু">
            @if ($site->design === 'ga')<b>মেনু</b>@endif
            <svg class="i" viewBox="0 0 24 24"><path d="M3 7h18M3 13h18M3 19h12"/></svg>
        </button>
        <nav id="nav" aria-label="মূল মেনু">
            @if ($site->design === 'ga')<a href="{{ route('home') }}" @if (url()->current() === route('home')) aria-current="page" @endif>হোম</a>@endif
            @foreach ($site->menu() as $key => $group)
                <details name="nav">
                    <summary>{{ $group['label'] }}</summary>
                    <ul>
                        @foreach ($group['items'] as [$label, $url])
                            <li><a href="{{ $url }}" @if (url()->current() === $url) aria-current="page" @endif>{{ $label }}</a></li>
                        @endforeach
                    </ul>
                </details>
            @endforeach
            <a href="{{ route('contact') }}">যোগাযোগ</a>
            @foreach ($site->links(urgent: false) as $link)
                <a href="{{ $link->href() }}">{{ $link->label }}</a>
            @endforeach
            @if ($site->design === 'ga')<a class="staff" href="{{ route('staff.login') }}" rel="nofollow">Staff only</a>@endif
            <a class="cta" href="{{ route('page', 'admission') }}">ভর্তির তথ্য</a>
        </nav>
    </div>
</header>
<main id="main">
@hasSection('head')
    <div class="head"><div class="wrap">@yield('head')</div></div>
    <div class="body"><div class="wrap">@yield('content')</div></div>
@else
    @yield('content')
@endif
</main>
<footer>
    <div class="wrap cols">
        <div>
            <a class="brand" href="{{ route('home') }}">
                <img src="{{ asset('img/logo.png') }}" alt="" width="50" height="50">
                <span>{{ $site->get('name') }}<small>{{ $site->get('address') }}</small></span>
            </a>
            <p class="codes">জাতীয় বিশ্ববিদ্যালয় কোড {{ $site->get('nu_code') }}<br>EIIN {{ $site->get('eiin') }}</p>
        </div>
        <div>
            <h2>কলেজ</h2>
            <ul>
                <li><a href="{{ route('about') }}">কলেজ সম্পর্কে</a></li>
                <li><a href="{{ route('people', 'trainees') }}">প্রশিক্ষণার্থী</a></li>
                <li><a href="{{ route('gallery') }}">গ্যালারি</a></li>
                <li><a href="{{ route('list', 'blog') }}">ব্লগ</a></li>
            </ul>
        </div>
        <div>
            <h2>একাডেমিক</h2>
            <ul>
                <li><a href="{{ route('page', 'admission') }}">ভর্তি ও ফি</a></li>
                <li><a href="{{ route('list', 'question-bank') }}">প্রশ্ন ব্যাংক</a></li>
                <li><a href="{{ route('list', 'lesson-plans') }}">পাঠ পরিকল্পনা</a></li>
                <li><a href="{{ route('list', 'notices') }}">নোটিশ</a></li>
            </ul>
        </div>
        <div>
            <h2>যোগাযোগ</h2>
            <ul>
                @if ($phone = $site->get('phone'))<li><a href="tel:+{{ $site::dial($phone) }}">{{ $phone }}</a></li>@endif
                @if ($url = $site->get('facebook'))<li><a href="{{ $url }}">Facebook</a></li>@endif
                @if ($url = $site->get('youtube'))<li><a href="{{ $url }}">YouTube</a></li>@endif
                <li><a href="{{ route('staff.login') }}" rel="nofollow">Staff only</a></li>
            </ul>
        </div>
    </div>
</footer>
</body>
</html>
