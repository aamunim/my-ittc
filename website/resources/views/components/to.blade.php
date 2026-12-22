@props(['name', 'href', 'arrow' => true])
{{-- A link staff can rename; emptied, it is gone. --}}
@if ($text = $site->get($name))<a {{ $attributes }} href="{{ $href }}">{{ $text }}@if ($arrow) <x-arrow/>@endif</a>@endif
