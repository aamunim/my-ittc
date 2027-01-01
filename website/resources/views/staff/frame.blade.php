{{-- The menus around every page of Staff only but the LMS's. --}}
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
    @include('staff.roles')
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
