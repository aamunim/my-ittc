{{-- The LMS's own frame: the rest of Staff only as a narrow rail, and beside it the LMS's menu. --}}
@php
    use App\Support\{Local, Panel};
    $waiting = App\Models\Message::whereNull('answered_at')->count();
    $counts = ['tasks' => App\Models\Learn\Paper::where('state', 'sent')->count(), 'questions' => App\Models\Learn\Question::doesntHave('answers')->count()];
    $said = ['tasks' => __('papers to mark'), 'questions' => __('questions to answer')];
    $first = fn ($to) => is_array($to) ? $to[0][1] : $to;
@endphp
<nav id="rail" aria-label="{{ __('Staff only menu') }}">
    <a class="logo" href="{{ route('staff.dashboard') }}" aria-label="Staff only"><img src="{{ asset('img/logo.png') }}" alt="" width="36" height="33"></a>
    @foreach (array_filter(Panel::menu()) as [$icon, $label, $to])
        <a href="{{ $first($to) }}" data-name="{{ $label }}" aria-label="{{ $label }}" @if ($label === 'LMS') aria-current="true" @endif><x-icon :name="$icon"/>@if ($icon === 'mail' && $waiting)<i><span class="sr">{{ __('waiting for an answer') }}</span></i>@endif</a>
    @endforeach
</nav>
<nav id="menu" aria-label="LMS">
    <h2>LMS</h2>
    <a class="out" href="{{ route('staff.dashboard') }}"><x-icon name="back"/>Staff only</a>
    @foreach (Panel::lms() as $page)
        @if ($page['group'])<p>{{ $page['group'] }}</p>@endif
        <a href="{{ $page['url'] }}" @if (request()->routeIs($page['on'])) aria-current="page" @endif><x-icon :name="$page['icon']"/><span>{{ $page['name'] }}</span>@if ($n = $counts[$page['route']] ?? 0)<em class="count">{{ Local::digits($n) }}<span class="sr">{{ $said[$page['route']] }}</span></em>@endif</a>
    @endforeach
</nav>
<div class="top">
    <button type="button" class="ib lines" aria-expanded="false" aria-controls="menu" aria-label="{{ __('LMS menu') }}"><x-icon name="menu"/></button>
    <a class="seek" href="{{ route('staff.lms.search') }}" data-seek><x-icon name="search"/>{{ __('Search the LMS') }}<kbd>Ctrl K</kbd></a>
    <button type="button" class="ib" data-theme-flip aria-pressed="false" aria-label="{{ __('Dark colours') }}"><x-icon name="moon"/></button>
    @include('staff.roles')
    @include('staff.tongue')
    <button type="button" class="btn blue" aria-expanded="false" aria-controls="new"><x-icon name="plus"/>{{ __('New') }}</button>
    <button type="button" class="who" aria-expanded="false" aria-controls="me" aria-label="{{ __('Your account') }}"><span class="face-of">{{ mb_strtoupper(mb_substr(session('staff.name'), 0, 1)) }}</span></button>
</div>
<div id="new" class="drop-menu">@foreach (Panel::lmsNew() as $new)@php [$icon, $label, $url] = $new; @endphp<a href="{{ $url }}" @isset($new[3]) data-pane @endisset><x-icon :name="$icon"/>{{ $label }}</a>@endforeach</div>
<div id="me" class="drop-menu"><b>{{ session('staff.name') }}</b><a href="{{ route('home') }}" target="_blank" rel="noopener"><x-icon name="eye"/>{{ __('View site') }}</a>
    <form method="post" action="{{ route('staff.logout') }}">@csrf<button><x-icon name="lock"/>{{ __('Sign out') }}</button></form></div>
<nav class="foot" aria-label="{{ __('Bottom menu') }}">
    @foreach (['home' => __('Overview'), 'tasks' => __('Assignments')] as $route => $label)
        @php $page = collect(Panel::lms())->firstWhere('route', $route); @endphp
        <a href="{{ $page['url'] }}" @if (request()->routeIs($page['on'])) aria-current="page" @endif><x-icon :name="$page['icon']"/>{{ $label }}@if ($n = $counts[$route] ?? 0)<em class="count">{{ Local::digits($n) }}</em>@endif</a>
    @endforeach
    <button type="button" aria-expanded="false" aria-controls="new"><x-icon name="plus"/>{{ __('New') }}</button>
    <button type="button" aria-expanded="false" aria-controls="menu"><x-icon name="menu"/>{{ __('Menu') }}</button>
</nav>
<aside id="pane" role="dialog" aria-label="{{ __('Details') }}" hidden><button type="button" class="ib" data-shut aria-label="{{ __('Close') }}"><x-icon name="close"/></button><div data-in tabindex="-1"></div></aside>
