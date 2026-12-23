@php use App\Support\Learn; @endphp
<!doctype html>
<html lang="{{ app()->getLocale() }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Practice Teaching, {{ $title }}</title>
    <link rel="icon" href="{{ asset('img/icon.png') }}">
    <link rel="stylesheet" href="{{ asset('css/learn.css') }}?v={{ filemtime(public_path('css/learn.css')) }}">
</head>
<body @class(['folio', 'dock' => Learn::inApp() && isset($me) && ! $me->isTeacher()])>
<main class="pg">
    <p class="row noprint"><a class="btn line" href="{{ $back }}">{{ __('Back') }}</a>@if (Learn::inApp())<a class="btn blue" href="myittc://print">{{ __('Keep as PDF') }}</a>@else<button class="btn blue" data-print>{{ __('Print or keep as PDF') }}</button>@endif</p>
    @foreach ($students as $student)<section class="one">@include('learn.parts.folio', ['taught' => $student->taught])</section>@endforeach
</main>
<script src="{{ asset('js/learn.js') }}?v={{ filemtime(public_path('js/learn.js')) }}" defer></script>
</body>
</html>
