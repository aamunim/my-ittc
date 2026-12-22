@php
    use App\Support\Bn;
    $admission = (int) $site->get('fee_admission');
    $semester = (int) $site->get('fee_semester');
@endphp
<h2 class="quiet">{{ $title }}</h2>
<div class="feebeam"></div>
<div class="feebars">
    <div><b>{{ Bn::money($admission) }}</b>ভর্তি</div>
    <div><b>{{ Bn::money($semester) }}</b>১ম সেমিস্টার</div>
    <div><b>{{ Bn::money($semester) }}</b>২য় সেমিস্টার</div>
</div>
<div class="feesum">
    <strong>পুরো কোর্স {{ Bn::money($admission + 2 * $semester) }}</strong>
    <p>{{ $site->get('fee_note') }}</p>
</div>
