{{-- The page beside the form, drawn anew as the form changes. home.js opens it. $to: where the preview is asked for; $part: the section it stops at. --}}
@push('after')<script src="{{ asset('js/home.js') }}?v={{ filemtime(public_path('js/home.js')) }}" defer></script>@endpush
<aside class="beside" data-live="{{ $to }}" data-part="{{ $part ?? '' }}" aria-label="{{ __('Live preview') }}" hidden>
    <header>
        <div class="tabs"><button type="button" data-wide="1366" aria-pressed="true">{{ __('Computer') }}</button><button type="button" data-wide="390" aria-pressed="false">{{ __('Phone') }}</button></div>
        <div class="tabs"><button type="button" data-lang="en" aria-pressed="true">English</button><button type="button" data-lang="bn" aria-pressed="false">{{ __('Bangla') }}</button></div>
        <button type="button" class="link" data-shut>{{ __('Close') }}</button>
    </header>
    <p role="status"></p>
    <div class="glass"></div>
</aside>
