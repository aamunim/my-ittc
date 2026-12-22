@forelse ($found as [$icon, $title, $what, $url])
    <a href="{{ $url }}"><x-icon :name="$icon"/><span>{{ $title }}</span><small>{{ $what }}</small></a>
@empty
    <p>"{{ $words }}" কোথাও পাওয়া যায়নি।</p>
@endforelse
