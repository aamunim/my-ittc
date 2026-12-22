<h2>MY ITTC অ্যাপ</h2>
<p>{{ $site->get('app_text') }}</p>
@if ($url = $site->get('app_url'))
    <a class="end" href="{{ $url }}">অ্যাপ নিন <x-arrow/></a>
@else
    <span class="end">শিগগিরই Play Store-এ</span>
@endif
