@if ($paginator->hasPages())
    <nav class="pages" aria-label="পাতা">
        @if ($paginator->previousPageUrl())<a href="{{ $paginator->previousPageUrl() }}" rel="prev">আগের পাতা</a>@endif
        <span>{{ App\Support\Bn::digits($paginator->currentPage()) }} / {{ App\Support\Bn::digits($paginator->lastPage()) }}</span>
        @if ($paginator->nextPageUrl())<a href="{{ $paginator->nextPageUrl() }}" rel="next">পরের পাতা</a>@endif
    </nav>
@endif
