@extends('learn.layout')
@section('title', __('Today'))
@php use App\Support\Local; @endphp
@section('content')
    @include('learn.hello')
    @if ($me->feeAct() === 'lock')
        @include('learn.locked')
    @else
        @include('learn.fee')
        <div class="two">
            <div class="stk">
                <section>
                    <h2>{{ __('Continue learning') }}</h2>
                    @if ($next)
                        @php $s = $next->chapter->subject; @endphp
                        <a class="go" href="{{ route('learn.lesson', $next->id) }}">
                            <span><small>{{ $s->t('name') }}</small><b>{{ $next->t('title') }}</b><span class="bar"><i style="width:{{ $done[$s->id] }}%"></i></span><small>{{ __(':n% of the subject finished', ['n' => Local::digits($done[$s->id])]) }}</small></span>
                            <span class="play"><x-icon :name="$next->icon()"/></span>
                        </a>
                    @else
                        <p>{{ $me->shut('lesson') ? __('Lessons are closed until the fee is paid.') : __('You have finished every lesson there is. Well done.') }}</p>
                    @endif
                </section>
                <section><h2>{{ __('Due soon') }}</h2>
                    @if ($tasks->isEmpty() && $quizzes->isEmpty())<p>{{ __('Nothing is waiting. Well done.') }}</p>@else<ul class="ls">@foreach ($quizzes as $z)@include('learn.parts.quiz')@endforeach @foreach ($tasks as $t)@include('learn.parts.task')@endforeach</ul>@endif
                </section>
            </div>
            <div class="stk">
                <section><h2>{{ __("Today's classes") }}</h2>
                    @if ($classes->isEmpty())<p>{{ __('No classes today.') }}</p>@else @include('learn.parts.classes', ['date' => today()->toDateString()])@endif
                    <p class="row"><a class="lk" href="{{ route('learn.routine') }}">{{ __('Whole week') }}</a><a class="lk" href="{{ route('learn.attendance') }}">{{ __('My attendance') }}</a></p>
                </section>
                @if ($materials->isNotEmpty() && ! $me->shut('lesson'))
                    <section><h2>{{ __('New materials') }}</h2><ul class="ls">@foreach ($materials as $m)@include('learn.parts.material', ['of' => true])@endforeach</ul></section>
                @endif
            </div>
        </div>
    @endif
@endsection
