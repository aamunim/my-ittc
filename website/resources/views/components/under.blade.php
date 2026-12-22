@props(['name'])
@if ($text = $site->get($name))<p class="under">{{ $text }}</p>@endif
