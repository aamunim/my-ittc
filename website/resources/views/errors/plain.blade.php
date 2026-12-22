{{-- Nothing here reads the database: it may be what is down. --}}
<!doctype html>
<html lang="{{ app()->getLocale() }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $title }}</title>
    <link rel="stylesheet" href="{{ asset('css/site.css') }}">
</head>
<body class="ko"><main class="wrap plain"><h1>{{ $title }}</h1><p>{{ $text }}</p></main></body>
</html>
