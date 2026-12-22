<div class="pdf" data-pdf="{{ $src }}" data-place="{{ $place }}" data-lib="{{ asset('vendor/pdfjs/pdf.js') }}" data-worker="{{ asset('vendor/pdfjs/worker.js') }}"
    data-bad="{{ __('The file did not open. Please check the internet and try again.') }}" data-page="{{ __('Page :n of :all', ['n' => '%n', 'all' => '%a']) }}">
    <p class="wait" role="status">{{ __('Opening the file…') }}</p>
</div>
@pushOnce('scripts', 'pdf')<script src="{{ asset('js/learn-pdf.js') }}?v={{ filemtime(public_path('js/learn-pdf.js')) }}" type="module"></script>@endPushOnce
