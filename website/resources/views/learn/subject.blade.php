@extends('learn.layout')
@section('title', $subject->t('name'))
@php use App\Support\Local; @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.subjects'), 'label' => __('Subjects')])
    <h1>{{ $subject->t('name') }}</h1>
    <p class="sub">{{ $subject->taughtBy() }}</p>
    @unless ($me->isTeacher())@include('learn.fee')@endunless
    <nav class="tabs" aria-label="{{ $subject->t('name') }}">
        @foreach (['lessons' => __('Lessons'), 'materials' => __('Materials'), 'work' => __('Assignments'), 'questions' => __('Questions')] as $key => $label)
            <a href="{{ route('learn.subject', [$subject->id] + ($key === 'lessons' ? [] : ['show' => $key])) }}" @if ($tab === $key) aria-current="true" @endif>{{ $label }}</a>
        @endforeach
    </nav>
    @if ($tab === 'lessons')
        @if ($adds)<p><a class="btn blue" href="{{ route('learn.lesson.edit', $subject->id) }}">{{ __('Add a lesson') }}</a></p>@endif
        @forelse ($chapters as $chapter)
            <h2 class="lh">{{ Local::digits($loop->iteration) }}. {{ $chapter->t('title') }}</h2>
            <ul class="ls">
                @foreach ($chapter->lessons as $l)
                    @php $isDone = in_array($l->id, $finished); $open = $l->isOpen(); @endphp
                    <li @class(['done' => $isDone])>
                        @if ($open || $me->isTeacher())<a href="{{ route('learn.lesson', $l->id) }}">@else<div class="soon">@endif
                            <x-icon :name="$isDone ? 'done' : ($open ? $l->icon() : 'lock')"/>
                            <span class="grow"><b>{{ $l->t('title') }}</b><small>{{ $l->about() }}</small></span>
                            @if ($isDone)<span class="sr">{{ __('Finished') }}</span>@endif
                            @if (! $l->is_published)<span class="tag">{{ __('Hidden') }}</span>
                            @elseif (! $open)<span class="tag y">{{ __('Opens on :day', ['day' => Local::shortDate($l->opens_on)]) }}</span>@endif
                        @if ($open || $me->isTeacher())</a>@else</div>@endif
                    </li>
                @endforeach
            </ul>
        @empty
            <p>{{ __('No lessons yet.') }}</p>
        @endforelse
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
