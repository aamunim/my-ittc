@php use App\Models\Learn\Taught; use App\Support\{Learn, Local}; $bangla = Local::bangla(); $seen = $taught->whereNotNull('observed_at'); @endphp
<!doctype html>
<html lang="{{ app()->getLocale() }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Practice Teaching, {{ $student->name }}, {{ $student->code }}</title>
    <link rel="icon" href="{{ asset('img/icon.png') }}">
    <link rel="stylesheet" href="{{ asset('css/learn.css') }}?v={{ filemtime(public_path('css/learn.css')) }}">
</head>
<body @class(['folio', 'dock' => Learn::inApp() && isset($me) && ! $me->isTeacher()])>
<main class="pg">
    <p class="row noprint"><a class="btn line" href="{{ $back }}">{{ __('Back') }}</a>@if (Learn::inApp())<a class="btn blue" href="myittc://print">{{ __('Keep as PDF') }}</a>@else<button class="btn blue" data-print>{{ __('Print or keep as PDF') }}</button>@endif</p>
    <header><img src="{{ asset('img/logo.png') }}" alt="" width="70" height="65"><div><b>{{ $site->get('name') }}</b><h1>{{ __('Practice Teaching portfolio') }}</h1></div></header>
    <dl class="facts">@foreach (array_filter([__('Name') => $student->name, __('Roll') => $student->code, __('Batch') => $student->batch?->label(), __('School') => $student->school?->t('name'), __('Classes taught') => Local::digits($taught->count()).' / '.Local::digits(Taught::goal()), __('Average of :n observations', ['n' => Local::digits($seen->count())]) => $seen->isNotEmpty() ? Local::digits(round($seen->avg('score'), 1)).' / '.Local::digits(Taught::most()) : null]) as $k => $v)<div><dt>{{ $k }}</dt><dd>{{ $v }}</dd></div>@endforeach</dl>
    @forelse ($taught as $one)<article><h2>{{ Local::digits($loop->iteration) }}. {{ $one->topic }}</h2><p class="sub">{{ collect([$one->class, Local::date($one->day), $one->school?->t('name')])->filter()->join(', ') }}</p>@include('learn.parts.taught')</article>@empty<p>{{ __('No classes yet.') }}</p>@endforelse
</main>
<script src="{{ asset('js/learn.js') }}?v={{ filemtime(public_path('js/learn.js')) }}" defer></script>
</body>
</html>
