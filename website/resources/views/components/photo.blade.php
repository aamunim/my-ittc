@props(['photo', 'album', 'named' => true])
{{-- named: with its album's name and date, where pictures of several albums are together. --}}
@php
    $caption = $photo->t('caption');
    $title = $named ? $album->t('title') : null;
    $small = collect([$caption ? $title : null, $named ? App\Support\Local::date($album->held_on) : null])->filter()->join(', ');
@endphp
<a class="shot" href="{{ App\Support\Media::url($photo->path) }}" data-photo>
    <img src="{{ App\Support\Media::url($photo->path) }}" alt="{{ $caption ?? $album->t('title') }}" loading="lazy">
    <span class="who">@if ($caption ?? $title)<b>{{ $caption ?? $title }}</b>@endif @if ($small)<small>{{ $small }}</small>@endif</span>
</a>
