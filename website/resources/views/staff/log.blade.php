<ul class="log">
    @forelse ($activities as $a)
        <li><b>{{ $a->staff_name }}</b> {{ $a->action }}: {{ $a->subject }} <time>{{ App\Support\Bn::date($a->created_at) }}, {{ App\Support\Bn::digits($a->created_at->format('g:i')) }} {{ $a->created_at->format('A') }}</time></li>
    @empty
        <li>এখনো কিছু বদলানো হয়নি।</li>
    @endforelse
</ul>
