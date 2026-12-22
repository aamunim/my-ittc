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
