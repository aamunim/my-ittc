@php use App\Support\{Local, Media}; @endphp
@forelse ($files as $f)
    @php $name = $f['name'] ?? $f['uses'][0][0] ?? __('Unnamed'); @endphp
    <button type="button" data-path="{{ $f['path'] }}" data-url="{{ Media::url($f['path']) }}" data-name="{{ $name }}" data-size="{{ $f['size'] }}">
        @if ($f['type'] === 'image')<img src="{{ Media::url($f['path']) }}" alt="" loading="lazy">@else<span>PDF</span>@endif
        <b>{{ $name }}</b><small>{{ $f['uses'] ? $f['uses'][0][0] : __('Not used anywhere') }}</small>
    </button>
@empty
    <p>{{ __('No such file.') }}</p>
@endforelse
@if ($files->hasMorePages())<button type="button" class="btn line small" data-more="{{ $files->currentPage() + 1 }}">{{ __('Show more') }}</button>@endif
