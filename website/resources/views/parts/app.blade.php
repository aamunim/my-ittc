<h2>{{ $title }}</h2>
<p>{{ $site->get('app_text') }}</p>
@if ($url = $site->get('app_url'))
    <x-to name="app_button" class="end" :href="$url"/>
@else
    <span class="end">{{ __('Coming soon to the Play Store') }}</span>
@endif
