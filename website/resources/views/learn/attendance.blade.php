@extends('learn.layout')
@section('title', __('My attendance'))
@php use App\Models\Learn\{ClassTime, RollCall}; use App\Support\Local; $all = $sums->sum('all'); @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.today'), 'label' => __('Today')])
    <h1>{{ __('My attendance') }}</h1>
    @if (! $all)<p>{{ __('No roll call yet.') }}</p>@else
        <p class="mk res">{{ Local::digits((int) round(100 * ($all - $sums->sum('absent')) / $all)) }}<em>%</em></p>
        <ul class="ls">@foreach ($subjects as $s) @php $x = $sums[$s->id]; @endphp<li><div><span class="grow"><b>{{ $s->t('name') }}</b><small>{{ __('Here in :n of :all classes', ['n' => Local::digits($x->all - $x->absent), 'all' => Local::digits($x->all)]) }}{{ $x->late ? ', '.trans_choice('late once|late :n times', $x->late, ['n' => Local::digits($x->late)]) : '' }}</small></span><span class="tag {{ $x->percent < RollCall::LOW ? 'r' : 'g' }}">{{ Local::digits($x->percent) }}%</span></div></li>@endforeach</ul>
        @if ($missed->isNotEmpty())<section class="gap"><h2>{{ __('Classes missed') }}</h2><ul class="ls">@foreach ($missed as $c)<li><div><span class="grow"><b>{{ $c->subject->t('name') }}</b><small>{{ Local::date($c->day) }}, {{ ClassTime::time($c->starts_at) }}</small></span></div></li>@endforeach</ul></section>@endif
    @endif
@endsection
