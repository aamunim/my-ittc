<ul class="log">
    @forelse ($activities as $a)
        <li><b>{{ $a->staff_name }}</b> {{ __($a->action) }}: {{ $a->subject }} <time>{{ App\Support\Local::date($a->created_at) }}, {{ App\Support\Local::digits($a->created_at->format('g:i')) }} {{ $a->created_at->format('A') }}</time></li>
    @empty
        <li>{{ __('Nothing has been changed yet.') }}</li>
    @endforelse
</ul>
