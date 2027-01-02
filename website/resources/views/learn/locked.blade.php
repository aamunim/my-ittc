<div class="lock">
    <x-icon name="lock"/>
    <h2>{{ __('Closed until the fee is paid') }}</h2>
    <p>{{ App\Support\Learn::lockText($me) }}</p>
    @if (App\Support\Learn::inApp())<a class="btn blue" href="myittc://fees">{{ App\Support\Learn::payText($me) }}</a>@else<form method="post" action="{{ route('learn.pay') }}">@csrf<button class="btn blue">{{ App\Support\Learn::payText($me) }}</button></form>@endif
    <small>{{ __('Already paid, or in difficulty? Call the office.') }} @if ($phone = $site->get('phone'))<a href="tel:+{{ $site::dial($phone) }}">{{ $phone }}</a>@endif</small>
</div>
