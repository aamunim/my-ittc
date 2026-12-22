<h2>{{ __('MY ITTC app') }}</h2>
<p>{{ $site->get('app_text') }}</p>
@if ($url = $site->get('app_url'))
    <a class="end" href="{{ $url }}">{{ __('Get the app') }} <x-arrow/></a>
@else
    <span class="end">{{ __('Coming soon to the Play Store') }}</span>
@endif
