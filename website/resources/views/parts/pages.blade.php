@if ($paginator->hasPages())
    <nav class="pages" aria-label="{{ __('Pages') }}">
        @if ($paginator->previousPageUrl())<a href="{{ $paginator->previousPageUrl() }}" rel="prev">{{ __('Previous page') }}</a>@endif
        <span>{{ App\Support\Local::digits($paginator->currentPage()) }} / {{ App\Support\Local::digits($paginator->lastPage()) }}</span>
        @if ($paginator->nextPageUrl())<a href="{{ $paginator->nextPageUrl() }}" rel="next">{{ __('Next page') }}</a>@endif
    </nav>
@endif
