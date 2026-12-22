@props(['title', 'name', 'href', 'top' => null])
{{-- A home page section of cards: they swipe on a phone and move with arrows on a computer. A click opens the full screen. --}}
<div class="slider">
    <div class="slider-top">
        <h2>{{ $title }}</h2>
        <x-to :name="$name.'_button'" class="end" :href="$href"/>
        <span class="turns" hidden>
            <button type="button" data-by="-1" aria-label="{{ __('Previous') }}"><svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
            <button type="button" data-by="1" aria-label="{{ __('Next') }}"><svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
        </span>
        {{ $top }}
        <x-under :name="$name.'_text'"/>
    </div>
    <div class="rail" role="group" aria-label="{{ $title }}" tabindex="0" data-reel>{{ $slot }}</div>
    <div class="along" aria-hidden="true" hidden><i></i></div>
</div>
@include('parts.viewer')
