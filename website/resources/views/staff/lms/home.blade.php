@extends('staff.layout')
@section('title', 'LMS')
@php use App\Support\{Learn, Local}; $state = Learn::state(); @endphp
@section('content')
    <div class="title"><h1>LMS</h1><a class="btn line" href="{{ route('staff.lms.settings') }}">{{ __('Settings') }}</a></div>
    @if ($steps)
        @php $next = collect($steps)->first(fn ($s) => ! $s[1]); $ready = collect($steps)->where(1, true)->count(); @endphp
        <section class="ready6">
            <div><h2>{{ __(':n of :all steps done before you open it', ['n' => Local::digits($ready), 'all' => Local::digits(count($steps))]) }}</h2><p>{{ $state === 'off' ? __('The LMS is off: neither trainees nor teachers can enter.') : __('The LMS is on trial: only teachers and the rolls written in the settings can enter.') }}</p><p>{{ __('Next: :what', ['what' => $next[2]]) }}</p></div>
            <a class="btn" href="{{ $next[3] }}">{{ $next[4] }}</a>
            <ol>@foreach ($steps as $i => $step)<li @class(['did' => $step[1], 'nx' => $step === $next])><a href="{{ $step[3] }}"><i aria-hidden="true">@if ($step[1])<x-icon name="done"/>@else{{ Local::digits($i + 1) }}@endif</i>{{ $step[0] }}@if ($step[1])<span class="sr">{{ __('Done') }}</span>@endif</a></li>@endforeach</ol>
        </section>
    @endif
    <div class="side2">
        <section class="box lms">
            <h2>{{ __('Trainees in the LMS, last 7 days') }}</h2>
            <div class="week7">@foreach ($days as $day => $n)<div><b>{{ Local::digits($n) }}</b><i style="height:{{ $n ? max(4, round(130 * $n / max(1, $days->max()))) : 2 }}px"></i><span title="{{ Local::date(\Carbon\CarbonImmutable::parse($day)) }}">{{ __(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][\Carbon\CarbonImmutable::parse($day)->dayOfWeek]) }}</span></div>@endforeach</div>
            <p>{{ __(':n of :all trainees came this week.', ['n' => Local::digits($week), 'all' => Local::digits($count)]) }}@if (! $days->sum()) {{ __('Counting has only just begun.') }}@endif</p>
        </section>
        <section class="box lms"><h2>{{ __('Needs you today') }}</h2>
            @if (! collect($needs)->sum(0))<p>{{ __('All done') }}. {{ __('Nothing is waiting. Well done.') }}</p>@endif
            <ul class="needs">@foreach ($needs as [$n, $what, $note, $to])<li @class(['nil' => ! $n])><a href="{{ $to }}"><b>{{ Local::digits($n) }}</b><span>{{ $what }}@if ($note && $n)<small>{{ $note }}</small>@endif</span></a></li>@endforeach</ul>
        </section>
    </div>
    @if ($owing->isNotEmpty())
        <section class="box lms"><h2>{{ __('Who has what to do') }}</h2><div class="over"><table class="tbl"><thead><tr><th>{{ __('Teachers') }}</th><th class="n">{{ __('Papers to mark') }}</th><th class="n">{{ __('Oldest') }}</th><th class="n">{{ __('Questions to answer') }}</th></tr></thead><tbody>
            @foreach ($owing as [$t, $papers, $questions, $old])<tr><td><b>{{ $t->name }}</b></td><td class="n" data-l="{{ __('Papers to mark') }}">{{ Local::digits($papers) }}</td><td class="n" data-l="{{ __('Oldest') }}">@if (! $papers) {{ __('None') }} @elseif ($old > 7)<span class="tag r">{{ trans_choice(':old day|:old days', $old, ['old' => Local::digits($old)]) }}</span>@else{{ trans_choice(':old day|:old days', $old, ['old' => Local::digits($old)]) }} @endif</td><td class="n" data-l="{{ __('Questions to answer') }}">{{ Local::digits($questions) }}</td></tr>@endforeach
        </tbody></table></div></section>
    @endif
    <section class="box lms">
        <h2>{{ __('Worth a call:away', ['away' => $away->isNotEmpty() ? ' ('.Local::digits($away->count()).')' : '']) }}</h2>
        <p>{{ __('They stay away from the LMS, do not hand in work, or often miss classes.') }}</p>
        <ul class="records">@forelse ($away->take(8) as $s)@include('staff.lms.risk-one')@empty<li><div class="grow">{{ __('Nobody now.') }}</div></li>@endforelse @if ($away->count() > 8)<li><a class="grow" href="{{ route('staff.lms.risk') }}"><b>{{ __('See all') }}</b></a></li>@endif</ul>
    </section>
@endsection
