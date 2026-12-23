{{-- The trainee's own result sheet on paper: the same as the office prints. --}}
@php use App\Support\Learn; $css = fn ($name) => asset("css/$name.css").'?v='.filemtime(public_path("css/$name.css")); @endphp
<!doctype html>
<html lang="{{ app()->getLocale() }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ __('Result sheet') }}, {{ $result->rows[0]->student->code }}</title>
    <link rel="icon" href="{{ asset('img/icon.png') }}">
    <link rel="stylesheet" href="{{ $css('learn') }}">
    <link rel="stylesheet" href="{{ $css('lms') }}">
</head>
<body @class(['lmsframe own', 'dock' => Learn::inApp()])>
<main class="pg">
    <p class="row noprint"><a class="btn line" href="{{ route('learn.marks') }}">{{ __('Back') }}</a>@if (Learn::inApp())<a class="btn blue" href="myittc://print">{{ __('Keep as PDF') }}</a>@else<button class="btn blue" data-print>{{ __('Print or keep as PDF') }}</button>@endif</p>
    <div class="table"><div id="papers">@include('staff.lms.paper-result')</div></div>
</main>
<script src="{{ asset('js/learn.js') }}?v={{ filemtime(public_path('js/learn.js')) }}" defer></script>
</body>
</html>
