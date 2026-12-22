@extends('staff.layout')
@section('title', 'LMS')
@php use App\Support\{Learn, Local}; $state = Learn::state(); @endphp
@section('content')
    <div class="title"><h1>LMS</h1><a class="btn line" href="{{ route('staff.lms.settings') }}">{{ __('Settings') }}</a></div>
    @if ($state !== 'on')
        <p class="note">{{ __(':the When all is ready, open it from:', ['the' => $state === 'off' ? __('The LMS is off: neither trainees nor teachers can enter.') : __('The LMS is on trial: only teachers and the rolls written in the settings can enter.')]) }} <a href="{{ route('staff.lms.settings') }}">{{ __('Settings') }}</a></p>
    @endif
    <ul class="figs box">
        @foreach ($figures as [$label, $n, $to])<li><a href="{{ $to }}"><b>{{ Local::digits($n) }}</b>{{ $label }}</a></li>@endforeach
    </ul>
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
