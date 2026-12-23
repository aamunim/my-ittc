<nav id="nav" aria-label="{{ __('Main menu') }}">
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
    <a href="{{ route('contact') }}">{{ __('Contact') }}</a>
    @foreach ($site->links(urgent: false) as $link)
        <a href="{{ $link->href() }}">{{ $link->t('label') }}</a>
    @endforeach
    @if (App\Support\Learn::state() === 'on')<a href="{{ route('learn.today') }}">{{ __('LMS') }}</a>@endif
    <a class="cta" href="{{ route('page', 'admission') }}">{{ __('Admission details') }}</a>
</nav>
