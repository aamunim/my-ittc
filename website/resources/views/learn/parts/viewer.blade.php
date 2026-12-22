{{-- A PDF read on the page: every page drawn when it comes near the screen. --}}
<div class="pdf" data-pdf="{{ $src }}" data-place="{{ $place }}" data-lib="{{ asset('vendor/pdfjs/pdf.js') }}" data-worker="{{ asset('vendor/pdfjs/worker.js') }}"
    data-bad="{{ __('The file did not open. Please check the internet and try again.') }}" data-page="{{ __('Page :n of :all', ['n' => '%n', 'all' => '%a']) }}">
    <p class="wait" role="status">{{ __('Opening the file…') }}</p>
</div>
<div class="pdfbar" hidden><button type="button" class="btn line sm" data-zoom="-1" aria-label="{{ __('Smaller') }}">−</button><span data-at></span><button type="button" class="btn line sm" data-zoom="1" aria-label="{{ __('Larger') }}">+</button></div>
@push('scripts')<script src="{{ asset('js/learn-pdf.js') }}?v={{ filemtime(public_path('js/learn-pdf.js')) }}" type="module"></script>@endpush
