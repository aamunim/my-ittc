@extends('learn.layout')
@section('title', __('Today'))
@section('look', 'home')
@php use App\Support\Local; $locked = $me->feeAct() === 'lock'; @endphp
@section('hero')
    <section class="hero"><div>
        <div>
            @include('learn.hello')
            @unless ($locked)<ol class="wk">@foreach ($week as [$day, $did])<li @class(['did' => $did, 'on' => $day->isToday()]) @if ($day->isToday()) aria-current="date" @endif><small>{{ __(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][$day->dayOfWeek]) }}</small>{{ Local::digits($day->day) }}@if ($did)<span class="sr">{{ __('You studied') }}</span>@endif</li>@endforeach</ol>@endunless
        </div>
        @unless ($locked)
            @if ($next)
                @php $s = $next->chapter->subject; @endphp
                <a class="cont {{ $s->colour() }}" href="{{ route('learn.lesson', $next->id) }}">
                    <span class="grow"><small>{{ __('Continue learning') }}, {{ $next->about() }}</small><b>{{ $next->t('title') }}</b><span>{{ $s->t('name') }}, {{ __(':n% done', ['n' => Local::digits($done[$s->id]->share)]) }}</span></span>
                    @include('learn.parts.pil', ['parts' => $done[$s->id]->parts])<em><x-icon name="go"/></em>
                </a>
            @else
                <div class="cont c0"><b class="grow">{{ $me->shut('lesson') ? __('Lessons are closed until the fee is paid.') : __('You have finished every lesson there is. Well done.') }}</b>@include('learn.parts.pil', ['parts' => $me->shut('lesson') ? [0, 0, 0, 0, 0] : [100, 100, 100, 100, 100]])</div>
            @endif
        @endunless
    </div></section>
@endsection
@section('content')
    @if ($locked)
        @include('learn.locked')
    @else
        @include('learn.fee')
        @if ($ask)@include('learn.parts.block', ['b' => $ask])@endif
        @include('learn.parts.on-top')
        @include('learn.parts.tiles', ['badges' => ['learn.work' => $tasks->count(), 'learn.quizzes' => $quizzes->count()]])
        <div class="two flip">
            <div class="stk">
                <section><h2>{{ __('Due soon') }}</h2>
                    @if ($tasks->isEmpty() && $quizzes->isEmpty())<p class="none"><x-icon name="done"/>{{ __('Nothing is waiting. Well done.') }}</p>@else<ul class="ls">@foreach ($quizzes->take(3) as $z)@include('learn.parts.quiz')@endforeach @foreach ($tasks->take(5) as $t)@include('learn.parts.task')@endforeach</ul>@endif
                </section>
                @if ($subjects->isNotEmpty())<section><h2>{{ __('My subjects') }}</h2><div class="scs">@foreach ($subjects as $s)@include('learn.parts.subject')@endforeach</div></section>@endif
                @if ($materials->isNotEmpty() && ! $me->shut('lesson'))
                    <section><h2>{{ __('New materials') }}</h2><ul class="ls">@foreach ($materials as $m)@include('learn.parts.material', ['of' => true])@endforeach</ul></section>
                @endif
            </div>
            <section><h2>{{ __("Today's classes") }}</h2>
                @if ($classes->isEmpty())<p class="none"><x-icon name="calendar"/>{{ __('No classes today.') }}</p>@else @include('learn.parts.classes', ['date' => today()->toDateString()])@endif
                <p class="row"><a class="btn line sm" href="{{ route('learn.routine') }}">{{ __('Whole week') }}</a><a class="btn line sm" href="{{ route('learn.attendance') }}">{{ __('My attendance') }}</a></p>
            </section>
        </div>
    @endif
@endsection
