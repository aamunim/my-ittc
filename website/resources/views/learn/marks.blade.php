@extends('learn.layout')
@section('title', __('Marks'))
@php use App\Support\{Gradebook, Local, Results}; @endphp
@section('content')
    <div class="row"><h1 class="grow">{{ __('Marks') }}</h1>@if ($sheet)<a class="btn line" href="{{ route('learn.sheet') }}">{{ __('Result sheet') }}</a>@endif</div>
    <p class="sub">{{ __('Only what has been published.') }}</p>
    @include('learn.fee')
    @if ($grades->isNotEmpty())<div class="sums">@foreach ($grades as $g)
        <section class="sum {{ $g->subject->colour() }}"><header><h2>{{ $g->subject->t('name') }}</h2>@include('learn.parts.ring', ['part' => $g->published['total'], 'n' => Gradebook::show($g->published['total']), 'of' => ' / '.Local::digits(100)])</header>
            <ul class="rb">@foreach ($g->published['split'] as $part => $most)<li><span>{{ Gradebook::names()[$part] ?? $part }}</span><b>{{ Gradebook::show($g->published['parts'][$part]) }} / {{ Local::digits($most) }}</b><span class="bar"><i style="width:{{ min(100, 100 * ($g->published['parts'][$part] ?? 0) / max(1, $most)) }}%"></i></span></li>@endforeach</ul><small>{{ Results::said($g) }}</small></section>
    @endforeach</div>@endif
    @if ($papers->isEmpty() && $attempts->isEmpty() && $grades->isEmpty())<p class="none"><x-icon name="mark"/>{{ __('No marks yet.') }}</p>@endif
    <div class="half wide">
    @if ($papers->isNotEmpty())<section class="gap"><h2>{{ __('Assignments') }}</h2><ul class="ls">@foreach ($papers as $p)<li><a href="{{ route('learn.task', $p->task_id) }}"><span class="ico"><x-icon name="pen"/></span><span class="grow"><b>{{ $p->task->t('title') }}</b><small>{{ $p->task->subject->t('name') }}, {{ $p->task->counts ? __('counts towards the total') : __('practice only') }}</small></span><b class="pad">{{ $p->outOf() }}</b></a></li>@endforeach</ul></section>@endif
    @if ($attempts->isNotEmpty())<section class="gap"><h2>{{ __('Quizzes') }}</h2><ul class="ls">@foreach ($attempts as $a)<li><a href="{{ route('learn.quiz', $a->quiz_id) }}"><span class="ico"><x-icon name="quiz"/></span><span class="grow"><b>{{ $a->quiz->t('title') }}</b><small>{{ $a->quiz->subject->t('name') }}, {{ $a->quiz->counts ? __('counts towards the total') : __('practice only') }}</small></span><b class="pad">{{ $a->outOf() }}</b></a></li>@endforeach</ul></section>@endif
    </div>
@endsection
