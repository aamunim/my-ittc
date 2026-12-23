@extends('learn.layout')
@section('title', __('Observe'))
@php use App\Support\Local; @endphp
@section('content')
    <h1>{{ __('Observe') }}</h1>
    @if ($trainees->isEmpty())<p class="none"><x-icon name="school"/>{{ __('No trainees to observe. The office chooses who observes at which school.') }}</p>@else
        <div class="two">
            <section><h2>{{ __('Not observed yet') }}</h2>
                @if ($waiting->isEmpty())<p class="none"><x-icon name="school"/>{{ __('No class is waiting.') }}</p>@else<ul class="ls">@foreach ($waiting as $one)<li><a href="{{ route('learn.observe', [$one->student_id, $one->id]) }}"><span class="ico y"><x-icon name="school"/></span><span class="grow"><b>{{ $one->student->name }}</b><small>{{ $one->topic }}, {{ $one->class }}, {{ Local::shortDate($one->day) }}</small></span><span class="tag y">{{ __('Observe') }}</span></a></li>@endforeach</ul>@endif
            </section>
            <section><h2>{{ __('Trainees') }}</h2>
                <ul class="ls">@foreach ($trainees as $s)<li><div><span class="av a{{ $s->id % 5 }}" aria-hidden="true">{{ mb_strtoupper(mb_substr($s->name, 0, 1)) }}</span><span class="grow"><b>{{ $s->name }}</b><small>{{ $s->school->t('name') }}, {{ trans_choice(':n class|:n classes', $s->taught_count, ['n' => Local::digits($s->taught_count)]) }}, {{ __(':n observed', ['n' => Local::digits($s->observed_count)]) }}</small></span><a class="btn line sm" href="{{ route('learn.portfolio', $s->id) }}">{{ __('Diary') }}</a><a class="btn sm" href="{{ route('learn.observe', $s->id) }}">{{ __('Observe') }}</a></div></li>@endforeach</ul>
            </section>
        </div>
    @endif
@endsection
