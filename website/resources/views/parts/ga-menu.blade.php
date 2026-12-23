{{-- The Gold design's menu: a row whose groups open as wide panels, and on a phone a drawer from the side. --}}
@php
    $here = url()->current();
    $phone = $site->get('phone');
    $wa = $site->get('whatsapp');
    $cover = $site->image('hero_image');
    $down = '<svg class="i down" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg>';
@endphp
<div class="shade" data-shut></div>
<nav id="menu" aria-label="{{ __('Main menu') }}">
    <div class="drawer-top">
        <x-mark id="mk-drawer"/><span>{{ $site->get('name') }}</span>
        <button type="button" data-shut aria-label="{{ __('Close') }}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="ways">
        <a href="{{ route('home') }}" @if ($here === route('home')) aria-current="page" @endif><i><x-icon name="home"/></i>{{ __('Home') }}</a>
        @foreach ($site->menu() as $group)
            <details name="menu" @class(['here' => collect($group['items'])->contains(fn ($item) => $item[1] === $here)])>
                <summary><i><x-icon :name="$group['icon']"/></i>{{ $group['label'] }}{!! $down !!}</summary>
                <div class="panel">
                    <ul>
                        @foreach ($group['items'] as [$label, $url, $look])
                            <li style="--n:{{ $loop->index }}"><a href="{{ $url }}" @if ($here === $url) aria-current="page" @endif><i><x-icon :name="$look['icon']"/></i><span>{{ $label }}@if ($look['text'])<small>{{ $look['text'] }}</small>@endif</span></a></li>
                        @endforeach
                    </ul>
                    <a class="promo" href="{{ route('page', 'admission') }}">
                        @if ($cover)<img src="{{ $cover }}" alt="" loading="lazy">@endif
                        <small>{{ $site->get('admission_batch') ?: __('Admission') }}</small>
                        <b>{{ $site->get('admission_title') }}</b>
                        <span class="btn gold">{{ $site->get('hero_button') ?: __('Admission details') }}</span>
                    </a>
                </div>
            </details>
        @endforeach
        <a href="{{ route('contact') }}" @if ($here === route('contact')) aria-current="page" @endif><i><x-icon name="phone"/></i>{{ __('Contact') }}</a>
        @foreach ($site->links(urgent: false) as $link)
            <a href="{{ $link->href() }}"><i><x-icon name="link"/></i>{{ $link->t('label') }}</a>
        @endforeach
        @if (App\Support\Learn::state() === 'on')<a href="{{ route('learn.today') }}"><i><x-icon name="school"/></i>{{ __('LMS') }}</a>@endif
        <a class="staff" href="{{ route('staff.login') }}" rel="nofollow"><i><x-icon name="person"/></i>Staff only</a>
        <span class="glide" aria-hidden="true"></span>
    </div>
    <div class="drawer-end">
        @if ($phone)<a class="btn thin-btn" href="tel:+{{ $site::dial($phone) }}">{{ __('Call') }}</a>@endif
        @if ($wa)<a class="btn thin-btn" href="https://wa.me/{{ $site::dial($wa) }}">WhatsApp</a>@endif
        <a class="btn gold" href="{{ route('page', 'admission') }}">{{ __('Admission details') }}</a>
    </div>
</nav>
