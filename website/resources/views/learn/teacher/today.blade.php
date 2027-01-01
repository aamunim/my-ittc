@extends('learn.layout')
@section('title', __('Today'))
@section('look', 'home')
@php use App\Models\Learn\ClassTime; use App\Support\Local; $roll = $rolls->first(); $first = $papers->first(); @endphp
@section('hero')
    <section class="hero"><div>
        <div>
            @include('learn.hello')
            <div class="todo">
                <a href="{{ route('learn.work') }}"><b>{{ Local::digits($count) }}</b>{{ trans_choice('paper to mark|papers to mark', $count) }}</a>
                <a href="{{ route('learn.questions') }}"><b>{{ Local::digits($asked) }}</b>{{ trans_choice('question waiting|questions waiting', $asked) }}</a>
                <a href="{{ $roll ? route('learn.call', [$roll->id, today()->toDateString()]) : route('learn.routine') }}"><b>{{ Local::digits($rolls->count()) }}</b>{{ trans_choice('roll to call|rolls to call', $rolls->count()) }}</a>
            </div>
        </div>
        @if ($roll)
            <a class="turn" href="{{ route('learn.call', [$roll->id, today()->toDateString()]) }}"><small>{{ collect([$roll->isNow() ? __('Now') : ClassTime::time($roll->starts_at), $roll->place()])->filter()->join(', ') }}</small><b>{{ $roll->subject->t('name') }}</b><span>{{ $roll->batch?->label() ?? __('All who learn the subject') }}</span><em class="btn sun">{{ __('Call the roll') }}</em></a>
        @elseif ($first)
            <a class="turn" href="{{ route('learn.paper', $first->id) }}"><small>{{ __('Assignments') }}</small><b>{{ trans_choice(':n paper to mark|:n papers to mark', $count, ['n' => Local::digits($count)]) }}</b><span>{{ __('The oldest: :name', ['name' => $first->student->name]) }}</span><em class="btn sun">{{ __('Begin marking') }}</em></a>
        @else
            <div class="turn"><small>{{ __('Assignments') }}</small><b>{{ __('All papers are marked') }}</b><span>{{ __('Nothing is waiting. Well done.') }}</span></div>
        @endif
    </div></section>
@endsection
@section('content')
    @if ($ask)@include('learn.parts.block', ['b' => $ask])@endif
    @foreach ($finds as $f)@include('learn.parts.found', ['choices' => App\Support\MeetFinds::choices($f)])@endforeach
    @foreach ($later as $c)@include('learn.parts.block', ['b' => App\Support\ClassMoves::reminder($c)])@endforeach
    @include('learn.parts.on-top')
    @include('learn.parts.tiles', ['badges' => ['learn.work' => $count, 'learn.questions' => $asked]])
    <div class="two">
        <div class="stk">
            @if ($first)
                <section><h2>{{ __('Papers to mark') }}</h2>
                    <ul class="ls">@foreach ($papers as $p) @php $days = (int) $p->sent_at->startOfDay()->diffInDays(today()); @endphp<li><a href="{{ route('learn.paper', $p->id) }}"><span class="av a{{ $p->student_id % 5 }}" aria-hidden="true">{{ mb_strtoupper(mb_substr($p->student->name, 0, 1)) }}</span><span class="grow"><b>{{ $p->student->name }}</b><small>{{ Local::digits($p->student->code) }}, {{ $p->task->t('title') }}</small></span><span class="tag {{ $days > 3 ? 'r' : '' }}">{{ $days ? trans_choice(':n day|:n days', $days, ['n' => Local::digits($days)]) : __('Today') }}</span></a></li>@endforeach</ul>
                    <p class="row"><a class="btn blue" href="{{ route('learn.paper', $first->id) }}">{{ __('Mark them one after another') }}</a></p></section>
            @endif
            @if ($missing->isNotEmpty())<section><h2>{{ __('Recordings to add') }}</h2>@include('learn.parts.missing', ['missing' => $missing->take(4), 'adds' => true, 'of' => true])</section>@endif
            @if ($asked)<section><h2>{{ __('Questions without an answer') }}</h2><ul>@foreach ($questions as $q)@include('learn.parts.question')@endforeach</ul></section>@endif
            <section><h2>{{ __('My subjects') }}</h2>
                @if ($subjects->isEmpty())<p>{{ __('The office has not given you a subject yet.') }}</p>@else<div class="scs">@foreach ($subjects as $s)@include('learn.parts.subject')@endforeach</div>@endif
            </section>
        </div>
        <section><h2>{{ __("Today's classes") }}</h2>
            @if ($classes->isEmpty())<p class="none"><x-icon name="calendar"/><span>{{ __('No classes today.') }}@if ($ahead->contains('movable', true)) {{ __('You can take one of the next ones today.') }}@endif</span></p>@else @include('learn.parts.classes', ['date' => today()->toDateString()])@endif
            @if ($ahead->isNotEmpty())<h2>{{ __('Next classes') }}</h2>@include('learn.parts.classes', ['classes' => $ahead, 'date' => null])@endif
            <p class="row"><a class="btn line sm" href="{{ route('learn.routine') }}">{{ __('Whole week') }}</a></p>
        </section>
    </div>
@endsection
