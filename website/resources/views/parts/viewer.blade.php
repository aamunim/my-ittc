{{-- Shows the videos or pictures of a [data-reel] one after another. site.js opens it. --}}
@once
<dialog class="viewer" aria-label="{{ __('Full screen') }}">
    <div class="over-it"><span data-at></span><button type="button" data-close aria-label="{{ __('Close') }}"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div class="screen"></div>
    <div class="under-it">
        <button type="button" data-step="-1" aria-label="{{ __('Previous') }}"><svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
        <div class="whose" aria-live="polite"></div>
        <button type="button" data-step="1" aria-label="{{ __('Next') }}"><svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
    </div>
    <p class="how">{{ __('Swipe here for the next video') }}</p>
</dialog>
@endonce
