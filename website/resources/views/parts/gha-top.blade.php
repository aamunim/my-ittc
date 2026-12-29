{{-- The Black design's top: the logo, one line of news, Search, and Menu, which comes down over everything: large names, and beside the chosen one its pages.
     It leaves while the page is read down and comes back, white, on the way up (public/js/site.js). Without scripts Search and Menu lead to /search, which has all pages too. --}}
@php
    use App\Models\{Album, Item};
    use App\Support\Media;
    $first = Item::shown('news')->inOrder()->first() ?? Item::shown('notice')->where('in_news', true)->newest()->first();
    [$line, $to] = $first ? [$first->t('title'), $first->href()] : [$site->get('admission_title'), route('page', 'admission')];
    $here = url()->current();
    $backs = Album::pictures(6)->pluck('path')->values();
    $quick = array_filter([
        ...$site->links(urgent: false)->map(fn ($link) => [$link->t('label'), $link->href()])->all(),
        App\Support\Learn::state() === 'on' ? [__('LMS'), route('learn.today')] : null,
        [__("Teachers' repository"), route('teachers.index')],
        [__('Notices'), route('list', 'notices')],
        ['Staff only', route('staff.login')],
    ]);
@endphp
<header class="lid">
    <a class="brand" href="{{ route('home') }}"><img src="{{ asset('img/logo.png') }}" alt="" width="50" height="50"><span>{{ $site->get('name') }}</span></a>
    @if (filled($line))<{!! $to ? 'a href="'.e($to).'"' : 'span' !!} class="new1"><span>{{ $line }}</span></{{ $to ? 'a' : 'span' }}>@endif
    <x-lang/>
    <div>
        <a href="{{ route('search') }}" data-all="find" rel="nofollow"><x-icon name="search"/><span>{{ __('Search') }}</span></a>
        <a href="{{ route('search') }}" data-all rel="nofollow"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 8h20M2 16h20"/></svg><span>{{ __('Menu') }}</span></a>
    </div>
    <div id="find" hidden>
        <button type="button" class="shut" aria-label="{{ __('Close') }}"><x-icon name="close"/></button>
        @include('parts.find')
        <ul>@foreach ($quick as [$label, $url])<li><a href="{{ $url }}">{{ $label }}</a></li>@endforeach</ul>
    </div>
</header>
<dialog id="all" aria-label="{{ __('Menu') }}">
    <div class="over">
        <a class="brand" href="{{ route('home') }}"><img src="{{ asset('img/logo.png') }}" alt="" width="50" height="50"><span>{{ $site->get('name') }}</span></a>
        <form method="dialog"><button>{{ __('Close') }}<span class="shut"><x-icon name="close"/></span></button></form>
    </div>
    <nav class="names" aria-label="{{ __('Main menu') }}">
        <ul>
            @foreach ($site->menu() as $key => $group)
                <li>
                    <button type="button" aria-expanded="false" aria-controls="of-{{ $key }}"><span>{{ $group['label'] }}</span></button>
                    <div class="of" id="of-{{ $key }}" hidden>
                        @if ($backs->isNotEmpty())<img src="{{ Media::url($backs[$loop->index % $backs->count()]) }}" alt="" loading="lazy">@endif
                        <ul>@foreach ($group['items'] as [$label, $url, $look])<li><a href="{{ $url }}" @if ($here === $url) aria-current="page" @endif><b><span>{{ $label }}</span></b>@if ($look['text'])<small>{{ $look['text'] }}</small>@endif</a></li>@endforeach</ul>
                    </div>
                </li>
            @endforeach
            <li><a href="{{ route('contact') }}"><span>{{ __('Contact') }}</span></a></li>
        </ul>
    </nav>
    <div class="quick"><strong>{{ __('Quick links') }}</strong><ul>@foreach ($quick as [$label, $url])<li><a href="{{ $url }}">{{ $label }}</a></li>@endforeach</ul></div>
</dialog>
