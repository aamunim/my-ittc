{{-- Who was in a class ($call, with its students and changes). --}}
@php use App\Models\Learn\RollCall; use App\Support\Local; $names = RollCall::names(); $seen = $call->seen(); $sum = $seen->countBy(); @endphp
<p class="split3">@foreach (RollCall::states() as $state => $name)<span><b>{{ Local::digits($sum[$state] ?? 0) }}</b>{{ $name }}</span>@endforeach</p>
<p class="muted">{{ __('Called by :who', ['who' => $call->who]) }}@if ($sum['v'] ?? 0), {{ __('on leave: :n', ['n' => Local::digits($sum['v'])]) }}@endif. <a href="{{ route('staff.lms.call', [$call, 'fix' => 1]) }}" data-pane>{{ __('Correct it') }}</a></p>
<ul class="people">@foreach ($call->students as $s)<li>@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])<span><b>{{ $s->name }}</b><small>{{ __('Roll :code', ['code' => Local::digits($s->code)]) }}</small></span><em class="tag {{ ['p' => 'g', 'l' => 'y', 'a' => 'r', 'v' => 'b'][$seen[$s->id]] }}">{{ $names[$seen[$s->id]] }}</em></li>@endforeach</ul>
@if ($call->changes->isNotEmpty())<h3>{{ __('Corrected by the office') }}</h3>
    <ul class="rows">@foreach ($call->changes as $c)<li><span><b>{{ $c->student->name }}</b><small>{{ collect([$c->who, Local::date($c->created_at), __('Why: :why', ['why' => $c->why])])->join(', ') }}</small></span><span class="shift"><s>{{ $names[$c->was] }}</s> → <b>{{ $names[$c->now] }}</b></span></li>@endforeach</ul>@endif
