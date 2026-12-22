@php use App\Support\{Local, Media}; @endphp
@forelse ($files as $f)
    @php $name = $f['name'] ?? $f['uses'][0][0] ?? 'নামহীন'; @endphp
    <button type="button" data-path="{{ $f['path'] }}" data-url="{{ Media::url($f['path']) }}" data-name="{{ $name }}" data-size="{{ $f['size'] }}">
        @if ($f['type'] === 'image')<img src="{{ Media::url($f['path']) }}" alt="" loading="lazy">@else<span>PDF</span>@endif
        <b>{{ $name }}</b><small>{{ $f['uses'] ? $f['uses'][0][0] : 'কোথাও ব্যবহার হয়নি' }}</small>
    </button>
@empty
    <p>এমন কোনো ফাইল নেই।</p>
@endforelse
@if ($files->hasMorePages())<button type="button" class="btn line small" data-more="{{ $files->currentPage() + 1 }}">আরও দেখান</button>@endif
