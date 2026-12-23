@extends('staff.layout')
@section('title', __('Visitors'))
@php
    use App\Support\Local;
    $to = fn (array $with) => route('staff.visits', array_filter([...['days' => $days, 'place' => $place, 'who' => $teachers ? 'teachers' : null, 'batch' => $batch], ...$with]));
    $num = fn ($n) => Local::digits(number_format($n));
    // A year is drawn in months, three months in weeks.
    $by = $days > 90 ? 'month' : ($days > 31 ? 'week' : 'day');
    $shown = $by === 'day' ? $visitors : $visitors->groupBy(fn ($n, $day) => $by === 'month' ? substr($day, 0, 7).'-01' : Carbon\Carbon::parse($day)->startOfWeek(Carbon\Carbon::SUNDAY)->toDateString(), true)->map->sum();
    $most = $pages->max(2) ?: 1;
@endphp
@section('content')
    <div class="title">
        <h1>{{ __('Visitors') }}</h1>
        <a class="btn line" href="{{ $to(['excel' => 'days']) }}">Excel</a>
    </div>
    <p class="lead">{{ __('Time runs only while a page is in front of somebody. Search engine robots, and phones and computers where staff sign in, are left out.') }}</p>
    <div class="bar">
        <nav class="tabs" aria-label="{{ __('Which to show') }}">
            @foreach (['' => __('All'), 'web' => __('Website'), 'lms' => 'LMS', 'app' => __('App')] as $key => $name)
                <a href="{{ $to(['place' => $key, 'who' => null, 'batch' => null]) }}" @if ((string) $place === $key) aria-current="true" @endif>{{ $name }}</a>
            @endforeach
        </nav>
        <nav class="tabs" aria-label="{{ __('Number of days') }}">
            @foreach ([1 => __('Today'), 7 => null, 30 => null, 90 => null, 365 => __('A year')] as $d => $name)
                <a href="{{ $to(['days' => $d]) }}" @if ($days === $d) aria-current="true" @endif>{{ $name ?? trans_choice(':d day|:d days', $d, ['d' => Local::digits($d)]) }}</a>
            @endforeach
        </nav>
    </div>
    <ul class="kpis">
        <li class="box"><small>{{ __('Here now') }}</small><b>{{ $num($now) }}</b><span>{{ __('in the last two minutes') }}</span></li>
        <li class="box"><small>{{ $days === 1 ? __('Visitors today') : __('Visitors') }}</small><b>{{ $num($sum->people) }}</b><span>{{ __(':new new, :old had come before', ['new' => $num($sum->fresh), 'old' => $num(max(0, $sum->people - $sum->fresh))]) }}</span></li>
        <li class="box"><small>{{ __('Average time of a visit') }}</small><b>{{ Local::span($sum->each) }}</b><span>{{ trans_choice(':n visit|:n visits', $sum->visits, ['n' => $num($sum->visits)]) }}</span></li>
        <li class="box"><small>{{ __('Time in all') }}</small><b>{{ Local::span($sum->seconds) }}</b><span>{{ trans_choice(':n page opened|:n pages opened', $sum->views, ['n' => $num($sum->views)]) }}</span></li>
    </ul>
    <section class="box visits">
        <h2>{{ ['day' => __('Visitors of each day'), 'week' => __('Daily visitors, added up by the week'), 'month' => __('Daily visitors, added up by the month')][$by] }}</h2>
        @if ($change)<p class="figure">@include('staff.change')</p>@endif
        @include('staff.bars', ['visitors' => $shown])
        <details><summary>{{ __('Every day') }}</summary><div class="wide"><table><thead><tr><th>{{ __('Day') }}</th><th>{{ __('Visitors') }}</th><th>{{ __('Visits') }}</th><th>{{ __('Time') }}</th></tr></thead><tbody>
            @foreach ($visitors->reverse() as $day => $n)<tr><td>{{ Local::date(Carbon\Carbon::parse($day)) }}</td><td>{{ Local::digits($n) }}</td><td>{{ isset($daily[$day]) ? $num($daily[$day]->visits) : '–' }}</td><td>{{ isset($daily[$day]) ? Local::span((int) $daily[$day]->seconds) : '–' }}</td></tr>@endforeach
        </tbody></table></div></details>
        <p class="hint">{{ __('Time has been counted since :day. The visitors of earlier days were counted in a simpler way.', ['day' => Local::date(Carbon\Carbon::parse($since))]) }}</p>
    </section>

    @if ($people)
        <div class="title gap" id="people">
            <h2>{{ $teachers ? __('Teachers in the LMS and the app') : __('Trainees in the LMS and the app') }}</h2>
            <a class="btn line" href="{{ $to(['excel' => 'people']) }}">Excel</a>
        </div>
        <div class="bar">
            <nav class="tabs" aria-label="{{ __('Who') }}">
                <a href="{{ $to(['who' => null, 'batch' => null]) }}#people" @unless ($teachers) aria-current="true" @endunless>{{ __('Trainees') }}</a>
                <a href="{{ $to(['who' => 'teachers', 'batch' => null]) }}#people" @if ($teachers) aria-current="true" @endif>{{ __('Teachers') }}</a>
            </nav>
            @if ($batches->count() > 1)
                <nav class="tabs" aria-label="{{ __('Batch') }}">
                    <a href="{{ $to(['batch' => null]) }}#people" @unless ($batch) aria-current="true" @endunless>{{ __('All batches') }}</a>
                    @foreach ($batches as $b)<a href="{{ $to(['batch' => $b->id]) }}#people" @if ($batch === $b->id) aria-current="true" @endif>{{ $b->label() }}</a>@endforeach
                </nav>
            @endif
        </div>
        @php $away = $people->whereNull('last')->count(); @endphp
        @if ($away)<p>{{ trans_choice(':n has not come in this time.|:n have not come in this time.', $away, ['n' => Local::digits($away)]) }}</p>@endif
        <div class="wide cap"><table><thead><tr><th>{{ __('Name') }}</th>@unless ($teachers)<th>{{ __('Roll') }}</th>@endunless<th>{{ __('Time') }}</th><th>{{ __('Days') }}</th><th>{{ __('Last came') }}</th></tr></thead><tbody>
            @forelse ($people as $p)
                <tr><td>@if ($teachers){{ $p->who->called() }}@else<a href="{{ route('staff.lms.student', $p->who) }}">{{ $p->who->called() }}</a>@endif</td>@unless ($teachers)<td>{{ $p->who->code }}</td>@endunless<td>{{ $p->last ? Local::span($p->seconds) : '–' }}</td><td>{{ Local::digits($p->days) }}</td><td>@if ($p->last){{ $p->last->isToday() ? __('Today') : Local::shortDate($p->last) }}@else<em class="not">{{ __('Has not come') }}</em>@endif</td></tr>
            @empty
                <tr><td colspan="5">{{ __('Nobody is here yet.') }}</td></tr>
            @endforelse
        </tbody></table></div>
    @endif

    <h2 class="gap">{{ __('Most seen pages') }}</h2>
    @if ($pages->isEmpty())
        <p>{{ __('No figures yet. Counting began when this was switched on.') }}</p>
    @else
        <ol class="most box">@foreach ($pages as [$name, $url, $n, $each])<li>@if ($url)<a href="{{ $url }}" target="_blank" rel="noopener">{{ $name }}</a>@else<span>{{ $name }}</span>@endif<b>{{ trans_choice(':n time|:n times', $n, ['n' => $num($n)]) }}@if ($each)<small>{{ __(':time each', ['time' => Local::span($each)]) }}</small>@endif</b><i style="width:{{ round($n / $most * 100, 1) }}%"></i></li>@endforeach</ol>
    @endif
    <div class="halves">
        @foreach ([[__('Phone or computer'), $devices], [__('Where they came from'), $sources]] as [$title, $rows])
            @continue($rows->isEmpty() || ($place === 'app' && $loop->last))
            <section><h2 class="gap">{{ $title }}</h2>
            <ol class="most box">@foreach ($rows as [$name, $n])<li><span>{{ $name }}</span><b>{{ $num($n) }}</b><i style="width:{{ round($n / max(1, $rows->max(1)) * 100, 1) }}%"></i></li>@endforeach</ol></section>
        @endforeach
    </div>
@endsection
