@extends('learn.layout')
@section('title', __('Marks'))
@php use App\Support\{Gradebook, Local}; @endphp
@section('content')
    <h1>{{ __('Marks') }}</h1>
    <p class="sub">{{ __('Only what has been published.') }}</p>
    @include('learn.fee')
    @foreach ($grades as $g)
        <section class="sum"><h2>{{ $g->subject->t('name') }}</h2><p class="mk">{{ Gradebook::show($g->published['total']) }}<em> / {{ Local::digits(100) }}</em></p>
            <dl>@foreach ($g->published['split'] as $part => $most)<div><dt>{{ Gradebook::names()[$part] ?? $part }}</dt><dd>{{ Gradebook::show($g->published['parts'][$part]) }} / {{ Local::digits($most) }}</dd></div>@endforeach</dl><small>{{ __('Published :day', ['day' => Local::date($g->published_at)]) }}</small></section>
    @endforeach
    @if ($papers->isEmpty() && $attempts->isEmpty() && $grades->isEmpty())<p>{{ __('No marks yet.') }}</p>@endif
    @if ($papers->isNotEmpty())<section class="gap"><h2>{{ __('Assignments') }}</h2><ul class="ls">@foreach ($papers as $p)<li><a href="{{ route('learn.task', $p->task_id) }}"><span class="grow"><b>{{ $p->task->t('title') }}</b><small>{{ $p->task->subject->t('name') }}, {{ $p->task->counts ? __('counts towards the total') : __('practice only') }}</small></span><b class="pad">{{ $p->outOf() }}</b></a></li>@endforeach</ul></section>@endif
    @if ($attempts->isNotEmpty())<section class="gap"><h2>{{ __('Quizzes') }}</h2><ul class="ls">@foreach ($attempts as $a)<li><a href="{{ route('learn.quiz', $a->quiz_id) }}"><span class="grow"><b>{{ $a->quiz->t('title') }}</b><small>{{ $a->quiz->subject->t('name') }}, {{ $a->quiz->counts ? __('counts towards the total') : __('practice only') }}</small></span><b class="pad">{{ $a->outOf() }}</b></a></li>@endforeach</ul></section>@endif
@endsection
