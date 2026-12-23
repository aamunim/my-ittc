{{-- A roll call beside the page. --}}
@php use App\Models\Learn\ClassTime; use App\Support\{Learn, Local}; @endphp
<header>@include('staff.lms.face', ['colourOf' => $call->subject])<div><h2>{{ $call->subject->t('name') }}</h2><small>{{ Learn::day($call->day) }}, {{ Local::date($call->day) }}, {{ ClassTime::time($call->starts_at) }}</small></div></header>
<div class="in">@include('staff.lms.roll')</div>
