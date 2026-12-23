{{-- Who was in a class ($call, with its students). --}}
@php use App\Models\Learn\RollCall; use App\Support\Local; $names = RollCall::states(); @endphp
@php $sum = $call->students->countBy('pivot.state'); @endphp
<p class="split3">@foreach ($names as $state => $name)<span><b>{{ Local::digits($sum[$state] ?? 0) }}</b>{{ $name }}</span>@endforeach</p>
<p class="muted">{{ __('Called by :who', ['who' => $call->who]) }}</p>
<ul class="people">@foreach ($call->students as $s)<li>@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id])<span><b>{{ $s->name }}</b><small>{{ __('Roll :code', ['code' => Local::digits($s->code)]) }}</small></span><em class="tag {{ ['p' => 'g', 'l' => 'y', 'a' => 'r'][$s->pivot->state] }}">{{ $names[$s->pivot->state] }}</em></li>@endforeach</ul>
