@extends('learn.layout')
@section('title', __('My attendance'))
@php use App\Models\Learn\{ClassTime, MeetDay, RollCall}; use App\Support\Local; $all = $sums->sum('all'); $here = $all ? (int) round(100 * ($all - $sums->sum('absent')) / $all) : 0; @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.today'), 'label' => __('Today')])
    <h1>{{ __('My attendance') }}</h1>
    @if (! $all)<p class="none"><x-icon name="calendar"/>{{ __('No roll call yet.') }}</p>@else
        <div class="two flip">
            <div class="stk">
                <section><h2>{{ __('Subjects') }}</h2><ul class="ls">@foreach ($subjects as $s) @php $x = $sums[$s->id]; @endphp<li class="{{ $s->colour() }}"><div><span class="grow"><b>{{ $s->t('name') }}</b><small>{{ __('Here in :n of :all classes', ['n' => Local::digits($x->all - $x->absent), 'all' => Local::digits($x->all)]) }}{{ $x->late ? ', '.trans_choice('late once|late :n times', $x->late, ['n' => Local::digits($x->late)]) : '' }}{{ $x->leave ? ', '.trans_choice('on leave once|on leave :n times', $x->leave, ['n' => Local::digits($x->leave)]) : '' }}</small><span class="bar"><i style="width:{{ $x->percent }}%"></i></span></span><span class="tag {{ $x->percent < RollCall::LOW ? 'r' : 'g' }}">{{ Local::digits($x->percent) }}%</span></div></li>@endforeach</ul></section>
                @if ($online->isNotEmpty())<section><h2>{{ __('Online classes') }}</h2><ul class="ls">@foreach ($online as $o) @php $state = $o->call->students->first()->pivot->state; @endphp<li><a href="{{ route('learn.came', $o->id) }}"><span class="grow"><b>{{ $o->subject->t('name') }}</b><small>{{ Local::shortDate($o->day) }}, {{ MeetDay::about($o->partsOf($me->id)) }}</small></span><span class="tag {{ ['p' => 'g', 'l' => 'y', 'a' => 'r'][$state] }}">{{ RollCall::states()[$state] }}</span></a></li>@endforeach</ul></section>@endif
                @if ($missed->isNotEmpty())<section><h2>{{ __('Classes missed') }}</h2><ul class="ls">@foreach ($missed as $c)<li><div><span class="grow"><b>{{ $c->subject->t('name') }}</b><small>{{ Local::date($c->day) }}, {{ ClassTime::time($c->starts_at) }}</small></span></div></li>@endforeach</ul></section>@endif
            </div>
            <section class="big-ring {{ $here < RollCall::LOW ? 'low' : '' }}">@include('learn.parts.ring', ['part' => $here, 'n' => Local::digits($here), 'of' => '%'])<p>{{ $here < RollCall::LOW ? __('Less than :n%. Please try not to miss any more.', ['n' => Local::digits(RollCall::LOW)]) : __('Well done, keep it above :n%.', ['n' => Local::digits(RollCall::LOW)]) }}</p></section>
        </div>
    @endif
@endsection
