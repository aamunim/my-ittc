@props(['title', 'text' => null])
{{-- The Black design's heading of a section: its name, a few words beside it, and a thick line below. --}}
<div class="hd"><h2>{{ $title }}</h2>@if (filled($text))<p>{{ $text }}</p>@endif</div>
