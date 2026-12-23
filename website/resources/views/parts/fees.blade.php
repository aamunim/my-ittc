@php use App\Support\Local; @endphp
<h2 class="quiet">{{ $title }}</h2>
<x-under name="fees_text"/>
<div class="feebeam"></div>
<div class="feebars" style="--n:{{ min(4, max(1, $site->fees()->count())) }}">
    @foreach ($site->fees() as $fee)<div><b>{{ Local::money($fee['amount']) }}</b>{{ $fee['text'] }}</div>@endforeach
</div>
<div class="feesum">
    <strong>{{ __('Whole course') }} {{ Local::money($site->fees()->sum('amount')) }}</strong>
    <p>{{ $site->get('fee_note') }}</p>
</div>
