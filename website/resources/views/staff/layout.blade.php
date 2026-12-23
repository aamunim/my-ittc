@php $lms = session('staff') && request()->routeIs('staff.lms.*'); @endphp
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
    @if ($lms)
        <link rel="stylesheet" href="{{ asset('css/lms.css') }}?v={{ filemtime(public_path('css/lms.css')) }}">
        {{-- Not deferred: the colours are chosen before anything is drawn. --}}
        <script src="{{ asset('js/lms-theme.js') }}?v={{ filemtime(public_path('js/lms-theme.js')) }}"></script>
        <script src="{{ asset('js/lms.js') }}?v={{ filemtime(public_path('js/lms.js')) }}" defer></script>
    @endif
    <script src="{{ asset('js/send.js') }}?v={{ filemtime(public_path('js/send.js')) }}" defer></script>
    <script src="{{ asset('js/staff.js') }}?v={{ filemtime(public_path('js/staff.js')) }}" defer></script>
    <script src="{{ asset('js/files.js') }}?v={{ filemtime(public_path('js/files.js')) }}" defer></script>
    <script src="{{ asset('js/learn.js') }}?v={{ filemtime(public_path('js/learn.js')) }}" defer></script>
    @stack('after')
</head>
<body @class(['lmsframe' => $lms]) @if (session('staff')) data-ping="{{ route('staff.ping') }}" data-files="{{ route('staff.files') }}" @endif>
@if (session('staff'))
    @include($lms ? 'staff.lms.frame' : 'staff.frame')
    <dialog class="search" aria-label="{{ __('Search everywhere') }}">
        <form action="{{ route($lms ? 'staff.lms.search' : 'staff.search') }}" role="search">
            <input type="search" name="q" placeholder="{{ $lms ? __('Go to a page, find a trainee, or start something') : __('Type a notice, name, page or setting') }}" aria-label="{{ __('Search') }}" autocomplete="off" maxlength="80">
            <button type="button" class="link" data-close>{{ __('Close') }}</button>
        </form>
        <div data-found aria-live="polite"></div>
    </dialog>
@endif
<main @class(['alone' => ! session('staff'), 'inlms' => $lms])>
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
