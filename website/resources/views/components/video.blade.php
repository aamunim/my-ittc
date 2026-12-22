@props(['id', 'href', 'title'])
@if ($id)
    <a class="video" href="{{ $href }}" data-video="{{ $id }}" data-title="{{ $title }}" aria-label="{{ __('Play video') }}: {{ $title }}">
        <img src="https://i.ytimg.com/vi/{{ $id }}/hqdefault.jpg" alt="" loading="lazy" width="480" height="360">
        <svg viewBox="0 0 68 68" aria-hidden="true"><circle cx="34" cy="34" r="34"/><path d="M27 21v26l22-13z"/></svg>
    </a>
@endif
