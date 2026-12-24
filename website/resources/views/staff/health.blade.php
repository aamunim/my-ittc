@extends('staff.layout')
@section('title', __('Site health'))
@php use App\Support\Local; use Carbon\Carbon; $time = fn ($t) => Local::date($t).', '.Local::digits($t->format('g:i')).' '.$t->format('A'); $broken = $links['broken'] ?? []; @endphp
@section('content')
    <h1>{{ __('Site health') }}</h1>
    <ul class="health">
        @if ($room)@php $full = $room->percent >= App\Support\Hosting::FULL; @endphp
        <li class="box"><span @class(['mark', 'green' => ! $full, 'late' => $full])><x-icon name="folder"/></span><div><b>{{ __('Hosting :n% full', ['n' => Local::digits($room->percent)]) }}</b><small>{{ App\Support\Hosting::words($room) }}. {{ __('Measured :at.', ['at' => $time($room->at)]) }} @if ($full)<a href="{{ route('staff.lms.space') }}">{{ __('See what is large') }}</a>@endif</small></div></li>@endif
        <li class="box"><span @class(['mark', 'green' => ! $broken, 'late' => $broken])><x-icon :name="$broken ? 'link' : 'done'"/></span><div><b>{{ ! $links ? __('The links have not been checked yet') : ($broken ? trans_choice(':broken link or file does not open|:broken links or files do not open', count($broken), ['broken' => Local::digits(count($broken))]) : __('All links work')) }}</b><small>{{ $links ? __('Out of :count. Last checked :app', ['count' => Local::digits($links['count']), 'app' => $time(Carbon::parse($links['at'])->timezone(config('app.timezone')))]) : __('Checked by itself once a day') }}</small></div></li>
        <li class="box"><span class="mark"><x-icon name="folder"/></span><div><b>{{ __('Pictures and PDFs :size', ['size' => Local::size($files->sum('size'))]) }}</b><small>{{ trans_choice(':files file.|:files files.', $files->count(), ['files' => Local::digits($files->count())]) }} @if ($unused)<a href="{{ route('staff.files', ['show' => 'unused']) }}">{{ __(':unused not used, look and delete', ['unused' => Local::size($unused)]) }}</a>@else {{ __('All are in use.') }}@endif</small></div></li>
        <li class="box"><span class="mark"><x-icon name="text"/></span><div><b>{{ __('Database :could', ['could' => $database ? Local::size($database) : __('Could not be measured')]) }}</b><small>{{ __('Server log :logs. The whole space of the hosting is under Statistics in cPanel.', ['logs' => Local::size($logs)]) }}</small></div></li>
        <li class="box"><span @class(['mark', 'green' => $updated])><x-icon name="clock"/></span><div><b>{{ $updated ? __('Last update :updated', ['updated' => $time($updated)]) : __('Time of the update not known') }}</b><small>{{ config('site.release') ? __('Version :site', ['site' => substr(config('site.release'), 0, 7)]) : __('Version not known') }}</small></div></li>
        @php $late = $daily?->lt(now()->subHours(36)); @endphp
        <li class="box"><span @class(['mark', 'green' => $daily && ! $late, 'late' => $late])><x-icon name="calendar"/></span><div><b>{{ $daily ? __('Daily jobs :on', ['on' => $late ? __('Off') : __('On')]) : __('Time of the daily jobs not known') }}</b><small>{{ $daily ? __('Last run :daily.', ['daily' => $time($daily)]) : '' }} {{ $late ? __('See whether update.sh is in cPanel → Cron Jobs.') : __('Checks reviews, empties old trash, checks links.') }}</small></div></li>
    </ul>
    @if ($broken)
        <h2 class="gap">{{ __('These do not open') }}</h2>
        <ul class="records box broken">
            @foreach ($broken as [$link, $why, $where, $url])
                <li><div class="grow"><b>{{ __($why) }}</b><small>{{ $where }}</small><a href="{{ $link }}" target="_blank" rel="noopener noreferrer">{{ Str::limit($link, 110) }}</a></div><a class="btn line small" href="{{ $url }}">{{ __('Fix') }}</a></li>
            @endforeach
        </ul>
    @endif
    <form method="post" action="{{ route('staff.health') }}" class="again">@csrf<button class="btn line">{{ __('Check the links again now') }}</button><p class="hint">{{ __('This can take up to half a minute.') }}</p></form>
    @if ($crashes->isNotEmpty())
        <h2 class="gap" id="app">{{ __('Where the MY ITTC app crashed') }}</h2>
        <p class="hint">{{ __('The phones tell only the place in the app, never who it was. Send what is under Details to whoever makes the app.') }}</p>
        <ul class="records box broken">
            @foreach ($crashes as $c)
                <li><div class="grow"><b>{{ collect([$c->name(), $c->place()])->filter()->join(', ') }}</b><small>{{ trans_choice(':n time|:n times', $c->times, ['n' => Local::digits($c->times)]) }}, {{ __('version :v', ['v' => $c->version]) }}, {{ __('last on :phone, Android :android, :at', ['phone' => $c->phone, 'android' => $c->android, 'at' => $time($c->updated_at)]) }}</small>
                    <details><summary>{{ __('Details') }}</summary><pre class="crash">{{ $c->trace }}</pre></details></div>
                    <form method="post" action="{{ route('staff.health.forget', $c) }}">@csrf @method('DELETE')<button class="btn line small">{{ __('Mended') }}</button></form></li>
            @endforeach
        </ul>
    @endif
@endsection
