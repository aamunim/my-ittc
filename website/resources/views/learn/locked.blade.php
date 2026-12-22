<div class="lock">
    <x-icon name="lock"/>
    <h2>{{ __('Closed until the fee is paid') }}</h2>
    <p>{{ __(':amount is overdue. It opens by itself about a minute after you pay.', ['amount' => App\Support\Local::money($me->overdue)]) }}</p>
    @if (App\Support\Learn::inApp())<a class="btn blue" href="myittc://fees">{{ __('Pay :amount', ['amount' => App\Support\Local::money($me->overdue)]) }}</a>@else<form method="post" action="{{ route('learn.pay') }}">@csrf<button class="btn blue">{{ __('Pay :amount', ['amount' => App\Support\Local::money($me->overdue)]) }}</button></form>@endif
    <small>{{ __('Already paid, or in difficulty? Call the office.') }} @if ($phone = $site->get('phone'))<a href="tel:+{{ $site::dial($phone) }}">{{ $phone }}</a>@endif</small>
</div>
