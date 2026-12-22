{{-- What is overdue, above a page, when the rule says to tell. --}}
@if (($act = $me->feeAct()) !== 'none')
    <div class="fee" role="status">
        <x-icon name="bell"/>
        <div class="grow">
            <b>{{ __(':amount is :days days overdue', ['amount' => App\Support\Local::money($me->overdue), 'days' => App\Support\Local::digits($me->lateDays())]) }}</b><br>
            {{ match ($act) { 'remind' => __('Your classes stay open. Please pay when you can.'), 'lock' => __('The LMS is closed until it is paid.'), default => __('Some parts are closed until it is paid.') } }}
        </div>
        @if (App\Support\Learn::inApp())<a class="btn sm" href="myittc://fees">{{ __('Pay now') }}</a>@else<form method="post" action="{{ route('learn.pay') }}">@csrf<button class="btn sm">{{ __('Pay now') }}</button></form>@endif
    </div>
@endif
