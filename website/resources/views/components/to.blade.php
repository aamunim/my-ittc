@props(['name', 'href', 'arrow' => true])
{{-- A link staff can rename; emptied, it is gone. --}}
@if ($text = $site->get($name))<a {{ $attributes }} href="{{ $href }}">@if ($arrow){{ $text }} <x-arrow/>@else<span>{{ $text }}</span>@endif</a>@endif
