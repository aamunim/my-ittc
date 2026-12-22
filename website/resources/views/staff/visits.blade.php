@extends('staff.layout')
@section('title', __('Visitors'))
@php use App\Support\Local; $all = $visitors->sum(); $most = $pages->max(2) ?: 1; @endphp
@section('content')
    <h1>{{ __('Visitors') }}</h1>
    <p class="lead">{{ __('No cookies are set and nobody is identified. A person counts once a day, however often they come. Search engine robots are left out.') }}</p>
    <nav class="tabs" aria-label="{{ __('Number of days') }}">@foreach ([7, 30, 90] as $d)<a href="{{ route('staff.visits', ['days' => $d]) }}" @if ($days === $d) aria-current="true" @endif>{{ trans_choice(':d day|:d days', $d, ['d' => Local::digits($d)]) }}</a>@endforeach</nav>
    <section class="box visits">
        <p class="figure"><b>{{ Local::digits(number_format($all)) }}</b> {{ __('people, the daily figures of the last :days days added up', ['days' => Local::digits($days)]) }} @include('staff.change')</p>
        @include('staff.bars')
        <details><summary>{{ __('Every day') }}</summary><table><thead><tr><th>{{ __('Day') }}</th><th>{{ __('people') }}</th></tr></thead><tbody>@foreach ($visitors->reverse() as $day => $n)<tr><td>{{ Local::date(Carbon\Carbon::parse($day)) }}</td><td>{{ Local::digits($n) }}</td></tr>@endforeach</tbody></table></details>
    </section>
    <h2 class="gap">{{ __('Most seen pages') }}</h2>
    @if ($pages->isEmpty())
        <p>{{ __('No figures yet. Counting began when this was switched on.') }}</p>
    @else
        <ol class="most box">@foreach ($pages as [$name, $url, $n])<li><a href="{{ $url }}" target="_blank" rel="noopener">{{ $name }}</a><b>{{ trans_choice(':n time|:n times', $n, ['n' => Local::digits(number_format($n))]) }}</b><i style="width:{{ round($n / $most * 100, 1) }}%"></i></li>@endforeach</ol>
    @endif
@endsection
