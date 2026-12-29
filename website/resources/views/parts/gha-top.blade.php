{{-- The Black design's top: the logo, one line of news, and Search and Menu, which open the same page over everything. Without scripts both lead to /search, which has the menu too. --}}
@php
    use App\Models\Item;
    $first = Item::shown('news')->inOrder()->first() ?? Item::shown('notice')->where('in_news', true)->newest()->first();
    [$line, $to] = $first ? [$first->t('title'), $first->href()] : [$site->get('admission_title'), route('page', 'admission')];
@endphp
<header class="lid">
    <a class="brand" href="{{ route('home') }}"><img src="{{ asset('img/logo.png') }}" alt="" width="50" height="50"><span>{{ $site->get('name') }}</span></a>
    @if (filled($line))<{!! $to ? 'a href="'.e($to).'"' : 'span' !!} class="new1">{{ $line }}</{{ $to ? 'a' : 'span' }}>@endif
    <div>
        <x-lang/>
        <a href="{{ route('search') }}" data-all="find" rel="nofollow"><x-icon name="search"/><span>{{ __('Search') }}</span></a>
        <a href="{{ route('search') }}" data-all rel="nofollow"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 8h20M2 16h20"/></svg><span>{{ __('Menu') }}</span></a>
    </div>
</header>
<dialog id="all" aria-label="{{ __('Menu') }}">
    <form method="dialog"><button>{{ __('Close') }}<x-icon name="close"/></button></form>
    <div class="wrap">
        @include('parts.find')
        @include('parts.gha-menu')
    </div>
</dialog>
