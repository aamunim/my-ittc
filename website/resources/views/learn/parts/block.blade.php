@switch ($b['kind'])
    @case('say')
        <div @class(['say', 'ok-say' => ($b['tone'] ?? '') === 'g', 'warn-say' => ($b['tone'] ?? '') === 'y'])><p><b>{{ $b['title'] }}</b>@if ($b['text']) {{ $b['text'] }}@endif</p>@isset($b['press'])<a class="btn blue sm" href="{{ $b['web'] ?? url($b['to']) }}">{{ $b['press'] }}</a>@endisset</div>
        @break
    @case('sum')
        <section class="sumup"><p><b>{{ $b['title'] }}</b>@if ($b['tag']) <span class="tag {{ $b['tone'] }}">{{ $b['tag'] }}</span>@endif</p>
            <div class="strip" aria-hidden="true">@foreach ($b['parts'] as [$at, $long])<i style="left:{{ $at }}%;width:{{ $long }}%"></i>@endforeach</div>
            <p class="ends"><span>{{ $b['from'] }}</span><span>{{ $b['till'] }}</span></p><p>{{ $b['text'] }}</p></section>
        @break
    @case('counts')
        <ul class="counts">@foreach ($b['items'] as $i)<li><b>{{ $i['n'] }}</b>{{ $i['name'] }}</li>@endforeach</ul>
        @break
    @case('rows')
        <section><h2>{{ $b['title'] }}</h2><ul class="ls">@foreach ($b['rows'] as $r)<li>@isset($r['to'])<a href="{{ url($r['to']) }}">@else<div>@endisset<span class="grow"><b>{{ $r['title'] }}</b><small>{{ $r['sub'] }}</small></span>@isset($r['tag'])<span class="tag {{ $r['tone'] ?? '' }}">{{ $r['tag'] }}</span>@endisset @isset($r['to'])</a>@else</div>@endisset</li>@endforeach</ul></section>
        @break
    @case('press')
        @isset($b['open'])<p class="row"><a class="btn line" href="{{ $b['open'] }}" target="_blank" rel="noopener noreferrer">{{ $b['text'] }}</a></p>@else
        <details class="sure"><summary class="btn {{ ($b['quiet'] ?? false) ? 'line' : 'blue' }}">{{ $b['text'] }}</summary><form method="post" action="{{ url($b['send']) }}">@csrf<p>{{ $b['sure'] }}</p><button class="btn blue">{{ $b['text'] }}</button></form></details>@endisset
        @break
@endswitch
