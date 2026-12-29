@php $bangla = App\Support\Local::bangla(); @endphp
<!doctype html>
<html lang="{{ app()->getLocale() }}" data-release="{{ config('site.release') }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@hasSection('title')@yield('title') | @endif{{ $site->get('name') }}</title>
    <meta name="description" content="@yield('description', $site->get('hero_text'))">
    <meta property="og:title" content="@yield('title', $site->get('name'))">
    <meta property="og:description" content="@yield('description', $site->get('hero_text'))">
    <meta property="og:image" content="@yield('image', $site->image('hero_image') ?? asset('img/icon.png'))">
    <meta name="theme-color" content="{{ ['kho' => '#0F75BD', 'ga' => '#0B2440', 'gha' => '#0E0E0E'][$site->design] ?? '#FFFFFF' }}">
    <link rel="icon" href="{{ asset('img/icon.png') }}">
    <link rel="apple-touch-icon" href="{{ asset('img/icon.png') }}">
    @unless (isset($preview) || isset($exception))
        <link rel="alternate" hreflang="{{ $bangla ? 'bn' : 'en' }}" href="{{ url()->full() }}">
        <link rel="alternate" hreflang="{{ $bangla ? 'en' : 'bn' }}" href="{{ $site->otherLanguage() }}">
    @endunless
    <link rel="preload" href="{{ asset($bangla ? 'fonts/anek-bangla.woff2' : 'fonts/anek-latin.woff2') }}" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="{{ asset('css/site.css') }}?v={{ filemtime(public_path('css/site.css')) }}">
    @if ($site->design === 'ga')<link rel="stylesheet" href="{{ asset('css/ga.css') }}?v={{ filemtime(public_path('css/ga.css')) }}">
    <script src="{{ asset('js/first.js') }}?v={{ filemtime(public_path('js/first.js')) }}"></script>@elseif ($site->design === 'gha')<link rel="stylesheet" href="{{ asset('css/gha.css') }}?v={{ filemtime(public_path('css/gha.css')) }}">@endif
    <script src="{{ asset('js/site.js') }}?v={{ filemtime(public_path('js/site.js')) }}" defer></script>
    @stack('head')
</head>
<body class="{{ $site->design }} @yield('body')">
<a class="skip" href="#main">{{ __('Skip to the text') }}</a>
@isset($preview)
    <div class="preview">
        <span>{{ config("site.designs.$preview.name") }}: শুধু আপনি দেখছেন।</span>
        @if (request()->isMethod('GET'))<a href="{{ route('staff.design') }}">ডিজাইনের পাতায় ফিরুন</a>@else<span>সেভ হয়নি। দেখা হলে এই ট্যাব বন্ধ করুন।</span>@endif
    </div>
@endisset
@foreach ($site->links(urgent: true) as $link)
    <a class="urgent" href="{{ $link->href() }}">{{ $link->t('label') }} <x-arrow/></a>
@endforeach
@if ($site->design === 'ga')
@include('parts.ga-top')
@elseif ($site->design === 'gha')
@include('parts.gha-top')
@else
<header class="top">
    <div class="wrap bar">
        <a class="brand" href="{{ route('home') }}">
            <img src="{{ asset('img/logo.png') }}" alt="" width="50" height="50">
            <span>{{ $site->get('name') }}<small lang="{{ $bangla ? 'en' : 'bn' }}">{{ $site->otherName() }}</small></span>
        </a>
        <x-lang/>
        <button class="burger" type="button" aria-expanded="false" aria-controls="nav" aria-label="{{ __('Menu') }}">
            <svg class="i" viewBox="0 0 24 24"><path d="M3 7h18M3 13h18M3 19h12"/></svg>
        </button>
        @include('parts.nav')
    </div>
</header>
@endif
<main id="main" data-from="{{ $site->get('name') }}">
@hasSection('head')
    <div class="head"><div class="wrap">@yield('head')</div></div>
    <div class="body"><div class="wrap">@yield('content')</div></div>
@else
    @yield('content')
@endif
</main>
@include('parts.bottom')
<footer>
    <div class="wrap cols">
        <div>
            <a class="brand" href="{{ route('home') }}">
                <img src="{{ asset('img/logo.png') }}" alt="" width="50" height="50">
                <span>{{ $site->get('name') }}<small>{{ $site->get('address') }}</small></span>
            </a>
            <p class="codes">{{ __('National University code') }} {{ App\Support\Local::digits($site->get('nu_code')) }}<br>EIIN {{ App\Support\Local::digits($site->get('eiin')) }}</p>
        </div>
        <div>
            <h2>{{ __('College') }}</h2>
            <ul>
                <li><a href="{{ route('about') }}">{{ __('About the college') }}</a></li>
                <li><a href="{{ route('people', 'trainees') }}">{{ __('Trainees') }}</a></li>
                <li><a href="{{ route('gallery') }}">{{ __('Gallery') }}</a></li>
                <li><a href="{{ route('list', 'blog') }}">{{ __('Blog') }}</a></li>
            </ul>
        </div>
        <div>
            <h2>{{ __('Academic') }}</h2>
            <ul>
                <li><a href="{{ route('page', 'admission') }}">{{ __('Admission and fees') }}</a></li>
                @if ($site->hasFaq())<li><a href="{{ route('list', 'faq') }}">{{ $site::label(config('site.lists.faq')) }}</a></li>@endif
                <li><a href="{{ route('list', 'question-bank') }}">{{ __('Question bank') }}</a></li>
                <li><a href="{{ route('list', 'lesson-plans') }}">{{ __('Lesson plans') }}</a></li>
                <li><a href="{{ route('list', 'notices') }}">{{ __('Notices') }}</a></li>
            </ul>
        </div>
        <div>
            <h2>{{ __('Contact') }}</h2>
            <ul>
                @if ($phone = $site->get('phone'))<li><a href="tel:+{{ $site::dial($phone) }}">{{ $phone }}</a></li>@endif
                @if ($url = $site->get('facebook'))<li><a href="{{ $url }}">Facebook</a></li>@endif
                @if ($url = $site->get('youtube'))<li><a href="{{ $url }}">YouTube</a></li>@endif
                @foreach ($site->legal() as $slug => $title)<li><a href="{{ route('page', $slug) }}">{{ $title }}</a></li>@endforeach
                <li><a href="{{ route('staff.login') }}" rel="nofollow">Staff only</a></li>
            </ul>
        </div>
    </div>
</footer>
@stack('scripts')
@unless (isset($preview) || isset($exception))@include('parts.count', ['ga' => $site->get('ga_id')])@endunless
</body>
</html>
