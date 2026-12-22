@forelse ($found as [$icon, $title, $what, $url])
    <a href="{{ $url }}"><x-icon :name="$icon"/><span>{{ $title }}</span><small>{{ $what }}</small></a>
@empty
    <p>{{ __('":words" was not found anywhere.', ['words' => $words]) }}</p>
@endforelse
