{{-- Who took a quiz, and which questions were hard: for teachers, and for staff. --}}
@php use App\Support\Local; @endphp
@if ($attempts->isEmpty())<p>{{ __('Nobody has taken it yet.') }}</p>@else
    <p>{{ __('On average :n% right.', ['n' => Local::digits((int) round($average))]) }}</p>
    <ul class="ls records">@foreach ($attempts as $a)<li><div class="grow"><b class="grow">{{ $a->student->name }}</b><small>{{ Local::digits($a->student->code) }}</small></div>@if ($a->done_at)<b class="pad">{{ $a->outOf() }}</b>@else<span class="tag y">{{ __('Taking it now') }}</span>@endif</li>@endforeach</ul>
    <h2 class="gap">{{ __('Question by question') }}</h2>
    <ul class="ls records">@foreach ($hard as $h)<li><div class="grow"><span class="grow">{{ $h['body'] }}</span></div><b class="pad">{{ __(':n% right', ['n' => Local::digits($h['percent'])]) }}</b></li>@endforeach</ul>
@endif
@if ($missing->isNotEmpty())<details class="more"><summary>{{ __('Not taken yet') }} ({{ Local::digits($missing->count()) }})</summary><p>{{ $missing->map(fn ($s) => $s->name.' ('.Local::digits($s->code).')')->join(', ') }}</p></details>@endif
