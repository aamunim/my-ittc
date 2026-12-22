@php
    use App\Support\Local;
    $admission = (int) $site->get('fee_admission');
    $semester = (int) $site->get('fee_semester');
@endphp
<h2 class="quiet">{{ $title }}</h2>
<x-under name="fees_text"/>
<div class="feebeam"></div>
<div class="feebars">
    <div><b>{{ Local::money($admission) }}</b>{{ __('Admission') }}</div>
    <div><b>{{ Local::money($semester) }}</b>{{ __('1st semester') }}</div>
    <div><b>{{ Local::money($semester) }}</b>{{ __('2nd semester') }}</div>
</div>
<div class="feesum">
    <strong>{{ __('Whole course') }} {{ Local::money($admission + 2 * $semester) }}</strong>
    <p>{{ $site->get('fee_note') }}</p>
</div>
