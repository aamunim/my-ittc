@php $bangla = App\Support\Local::bangla(); $app = App\Support\Learn::inApp(); @endphp
<!doctype html>
<html lang="{{ app()->getLocale() }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title') | ITTC Learn</title>
    <meta name="theme-color" content="#FFFFFF">
    <link rel="icon" href="{{ asset('img/icon.png') }}">
    @stack('head')
    <link rel="preload" href="{{ asset($bangla ? 'fonts/anek-bangla.woff2' : 'fonts/anek-latin.woff2') }}" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="{{ asset('css/learn.css') }}?v={{ filemtime(public_path('css/learn.css')) }}">
</head>
@php $look = trim($__env->yieldContent('look')); $up = trim($__env->yieldContent('up')); @endphp
<body @class(['app' => $app, 'dock' => $app && isset($me) && ! $me->isTeacher(), 'in' => isset($me), $look => $look !== '']) @if (isset($me) && $me->isTeacher()) data-teacher="{{ $me->id }}" @endif>
<header class="top">
    <a class="brand" href="{{ route('learn.today') }}"><img src="{{ asset('img/logo.png') }}" alt="" width="44" height="41"><span>ITTC Learn<small>{{ isset($me) ? ($me->isTeacher() ? __('For teachers') : __('For trainees')) : $site->get('name') }}</small></span></a>
    @if ($app && isset($me) && $look !== 'home'){!! $up ?: '<a class="back" href="'.route('learn.today').'">'.view('components.icon', ['name' => 'back'])->render().'<span>'.e(__('Today')).'</span></a>' !!}@endif
    @isset($me)
        <nav class="nav" aria-label="{{ __('Menu') }}">
            @foreach (App\Support\Learn::menu() as [$icon, $label, $to])
                <a href="{{ route($to) }}" @if (App\Support\Learn::here($to)) aria-current="page" @endif>{{ $label }}</a>
            @endforeach
        </nav>
    @else
        <span class="grow"></span>
    @endisset
    @isset($me)@include('learn.parts.roles')@endisset
    <a class="lang" href="{{ $site->otherLanguage() }}" lang="{{ $bangla ? 'en' : 'bn' }}">{{ $bangla ? 'English' : 'বাংলা' }}</a>
    @isset($me)
        <a class="bell" href="{{ route('learn.notices') }}" aria-label="{{ __('What is new') }}{{ $unread ? ' ('.App\Support\Local::digits($unread).')' : '' }}"><x-icon name="bell"/>@if ($unread)<b>{{ App\Support\Local::digits(min($unread, 99)) }}</b>@endif</a>
        <details class="who">
            <summary class="av" aria-label="{{ __('Your account') }}">{{ mb_strtoupper(mb_substr($me->called(), 0, 1)) }}</summary>
            <div>
                <b>{{ $me->called() }}</b>
                <small>{{ $me->isTeacher() ? __('Teacher') : __('Roll').' '.$me->code }}</small>
                @unless ($me->isTeacher())<small>{{ $me->batch?->label() }}</small>@endunless
                @if ($me->isTeacher() && ! $app)<a class="lk" href="{{ route('teachers.index') }}">{{ __("Teachers' repository") }}</a>@endif
                @if (App\Support\Google::ready())<a class="lk" href="{{ route('learn.online') }}">{{ __('Google account') }}</a>@endif
                <form method="post" action="{{ route('learn.logout') }}">@csrf<button class="btn line sm">{{ __('Sign out') }}</button></form>
            </div>
        </details>
    @endisset
</header>
@yield('hero')
<main class="pg">
    @if (! $app || ! isset($me)){!! $up !!}@endif
    @if (session('notice'))<p class="say" role="status">{{ session('notice') }}</p>@endif
    @if (session('ok'))<p class="say ok-say" role="status">{{ session('ok') }}</p>@endif
    @if ($errors->any())<div class="bad" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>@endif
    @yield('content')
</main>
@if ($app)<p class="tongue"><a class="lang" href="{{ $site->otherLanguage() }}" lang="{{ $bangla ? 'en' : 'bn' }}">{{ $bangla ? 'English' : 'বাংলা' }}</a></p>@endif
@unless ($app || $look === 'night')@include('parts.bottom')@endunless
<footer class="foot"><a href="{{ route('home') }}">{{ $site->get('name') }}</a>@if ($phone = $site->get('phone'))<a href="tel:+{{ $site::dial($phone) }}">{{ $phone }}</a>@endif</footer>
<script src="{{ asset('js/learn.js') }}?v={{ filemtime(public_path('js/learn.js')) }}" defer></script>
@stack('scripts')
@include('parts.count', ['who' => $me ?? null])
</body>
</html>
