@php
    use App\Support\Bn;
    $code = Bn::digits((string) $site->get('nu_code'));
    $eiin = Bn::digits((string) $site->get('eiin'));
@endphp
<header class="top">
    <div class="wrap">
        <a class="crest" href="{{ route('home') }}" tabindex="-1" aria-hidden="true"><img src="{{ asset('img/logo.png') }}" alt="" width="62" height="57"></a>
        <div>
            <a class="brand" href="{{ route('home') }}"><span>{{ $site->get('name') }}<small lang="en">{{ $site->get('name_en') }}</small></span></a>
            <ul class="ids">
                <li class="nu" lang="en"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5"/></svg>National University Affiliated</li>
                @if ($code)<li>কলেজ কোড <b>{{ $code }}</b></li>@endif
                @if ($eiin)<li>EIIN <b>{{ $eiin }}</b></li>@endif
            </ul>
        </div>
        <div class="ask">
            @if ($phone = $site->get('phone'))<a href="tel:+{{ $site::dial($phone) }}"><small>ভর্তির খোঁজ</small>{{ $phone }}</a>@endif
            <a class="btn gold" href="{{ route('page', 'admission') }}">ভর্তির তথ্য <x-arrow/></a>
        </div>
    </div>
</header>
{{-- Stays at the top of the window; the college's name comes into it when the header above has gone. --}}
<div class="strip">
    <div class="wrap">
        <a class="mini" href="{{ route('home') }}">
            <span class="crest"><img src="{{ asset('img/logo.png') }}" alt="" width="31" height="28"></span>
            <span>{{ $site->get('name') }}<small>{{ collect(['NU Affiliated', $code ? "কোড $code" : null, $eiin ? "EIIN $eiin" : null])->filter()->join(' | ') }}</small></span>
        </a>
        @include('parts.nav')
        <a class="btn gold" href="{{ route('page', 'admission') }}">ভর্তির তথ্য</a>
        <button class="burger" type="button" aria-expanded="false" aria-controls="nav"><b>মেনু</b><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h18M3 13h18M3 19h12"/></svg></button>
    </div>
</div>
