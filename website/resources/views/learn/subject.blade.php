@extends('learn.layout')
@section('title', $subject->t('name'))
@php use App\Support\Local; @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.subjects'), 'label' => __('Subjects')])
    <header class="cover {{ $subject->colour() }}"><div><h1>{{ $subject->t('name') }}</h1>
        <p>{{ collect([$subject->taughtBy(), $done ? __(':n% done', ['n' => Local::digits($done->share)]) : null])->filter()->join(', ') }}</p></div>@include('learn.parts.pil', ['parts' => $done ? $done->parts : [100, 100, 100, 100, 100, 100]])</header>
    @unless ($me->isTeacher())@include('learn.fee')@endunless
    <nav class="tabs {{ $subject->colour() }}" aria-label="{{ $subject->t('name') }}">
        @foreach (['lessons' => __('Lessons'), 'recordings' => __('Class recordings'), 'materials' => __('Materials'), 'work' => __('Assignments'), 'questions' => __('Questions')] as $key => $label)
            <a href="{{ route('learn.subject', [$subject->id] + ($key === 'lessons' ? [] : ['show' => $key])) }}" @if ($tab === $key) aria-current="true" @endif>{{ $label }}</a>
        @endforeach
    </nav>
    @if ($tab === 'lessons')
        @if ($adds)<p><a class="btn blue" href="{{ route('learn.lesson.edit', $subject->id) }}">{{ __('Add a lesson') }}</a></p>@endif
        @php $current = $done ? $chapters->first(fn ($c) => $c->lessons->contains(fn ($l) => $l->isOpen() && ! in_array($l->id, $finished))) : null; $next = $current?->lessons->first(fn ($l) => $l->isOpen() && ! in_array($l->id, $finished)); @endphp
        <div class="path {{ $subject->colour() }}">
        @forelse ($chapters as $chapter)
            @php $n = $chapter->lessons->count(); $ends = $chapter->lessons->whereIn('id', $finished)->count(); $all = $done && $ends === $n; @endphp
            <details @class(['ch', 'ok' => $all, 'here' => $chapter->is($current)]) @if (! $done || $chapters->count() < 3 || $chapter->is($current ?? $chapters->first())) open @endif>
                <summary><i aria-hidden="true">@if ($all)<x-icon name="done"/>@else{{ Local::digits($loop->iteration) }}@endif</i><span class="grow"><b>{{ $chapter->t('title') }}</b><small>{{ trans_choice(':n lesson|:n lessons', $n, ['n' => Local::digits($n)]) }}@if ($all), {{ __('finished') }}@elseif ($ends), {{ __(':n finished', ['n' => Local::digits($ends)]) }}@endif</small></span><x-icon name="back"/></summary>
                <ul>
                    @foreach ($chapter->lessons as $l)
                        @php $isDone = in_array($l->id, $finished); $open = $l->isOpen(); @endphp
                        <li @class(['done' => $isDone, 'nx' => $l->is($next)])>
                            @if ($open || $me->isTeacher())<a href="{{ route('learn.lesson', $l->id) }}">@else<div class="soon">@endif
                                <x-icon :name="$isDone ? 'done' : ($open ? $l->icon() : 'lock')"/>
                                <span class="grow"><b>{{ $l->t('title') }}</b><small>{{ $l->about() }}</small></span>
                                @if ($isDone)<span class="sr">{{ __('Finished') }}</span>@endif
                                @if (! $l->is_published)<span class="tag">{{ __('Hidden') }}</span>
                                @elseif (! $open)<span class="tag y">{{ __('Opens on :day', ['day' => Local::shortDate($l->opens_on)]) }}</span>
                                @elseif ($l->is($next))<em>{{ __('Next') }}</em>@endif
                            @if ($open || $me->isTeacher())</a>@else</div>@endif
                        </li>
                    @endforeach
                </ul>
            </details>
        @empty
            <p class="none"><x-icon name="book"/>{{ __('No lessons yet.') }}</p>
        @endforelse
        </div>
    @elseif ($tab === 'recordings')
        @if ($adds)<p><a class="btn blue" href="{{ route('learn.recording.edit', $subject->id) }}">{{ __('Add a recording') }}</a></p>@endif
        @if ($missing->isNotEmpty())<section class="gap"><h2>{{ __('Recording not added yet') }}</h2>@unless ($adds)<p class="sub">{{ __('The office adds it.') }}</p>@endunless @include('learn.parts.missing')</section>@if ($recordings->isNotEmpty())<h2 class="gap">{{ __('Added') }}</h2>@endif @endif
        @if ($recordings->isEmpty())<p class="none"><x-icon name="play"/>{{ __('No recordings yet.') }}</p>@else<ul class="ls">@foreach ($recordings as $r)@include('learn.parts.recording')@endforeach</ul>@endif
    @elseif ($tab === 'questions')
        @unless ($me->isTeacher())<p><a class="btn blue" href="{{ route('learn.ask', ['subject' => $subject->id]) }}">{{ __('Ask a question') }}</a></p>@endunless
        @if ($questions->isEmpty())<p>{{ __('No questions yet.') }}</p>@else<ul>@foreach ($questions as $q)@include('learn.parts.question')@endforeach</ul>@endif
    @elseif ($tab === 'work')
        @if ($me->isTeacher())<p><a class="btn blue" href="{{ route('learn.task.edit', ['subject' => $subject->id]) }}">{{ __('New assignment') }}</a></p>@endif
        @if ($tasks->isEmpty())<p>{{ __('No assignments yet.') }}</p>@else<ul class="ls">@foreach ($tasks as $t)@include('learn.parts.task')@endforeach</ul>@endif
    @else
        @if ($adds)<p><a class="btn blue" href="{{ route('learn.material.edit', $subject->id) }}">{{ __('Add a material') }}</a></p>@endif
        @if ($materials->isEmpty())<p>{{ __('No materials yet.') }}</p>@else<ul class="ls">@foreach ($materials as $m)@include('learn.parts.material')@endforeach</ul>@endif
    @endif
@endsection
