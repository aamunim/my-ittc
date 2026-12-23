@extends('staff.layout')
@section('title', 'LMS: '.$subject->t('name'))
@php use App\Support\{Learn, Local, Video}; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a></p>
    <div class="title"><h1>{{ $subject->t('name') }}</h1><span class="saved" data-said role="status"></span>@if ($lesson)<a class="btn line" href="{{ route('staff.lms.subject.progress', $subject) }}"><x-icon name="pulse"/>{{ __('Where they stop') }}</a>@endif<a class="btn line" href="{{ route('staff.lms.subject.about', $subject) }}" data-pane><x-icon name="tune"/>{{ __('About the subject') }}</a>
        <form method="post" action="{{ route('staff.lms.subject.add', $subject) }}">@csrf<input type="hidden" name="chapter" value="{{ $lesson?->chapter_id }}"><button class="btn"><x-icon name="plus"/>{{ __('Add a lesson') }}</button></form></div>
    <div @class(['build', 'open' => $chosen, $subject->colour()])>
        <section class="outline" data-order="{{ route('staff.lms.subject.order', $subject) }}" aria-label="{{ __('List of lessons') }}">
            <div data-list>
                @foreach ($chapters as $c)
                    <div class="box chapter" data-id="{{ $c->id }}" data-sort="chapter">
                        <div class="head"><button type="button" class="grip" data-grip aria-label="{{ __('Move :name: drag, or press the arrow keys', ['name' => $c->t('title')]) }}"><x-icon name="grip"/></button>
                            <details @if (session('chapter') === $c->id) open @endif>
                                <summary id="ch{{ $c->id }}" data-fresh><b>{{ $c->t('title') }}</b><small>{{ Local::digits($c->lessons->count()) }}</small><x-icon name="pen"/></summary>
                                <form method="post" action="{{ route('staff.lms.chapter', $c) }}" data-auto>@csrf @method('PUT')<label class="fld"><span>{{ __('Name (Bangla)') }}</span><input name="title" value="{{ $c->title }}" maxlength="200"></label><label class="fld"><span>{{ __('Name (English)') }}</span><input name="title_en" value="{{ $c->title_en }}" maxlength="200"></label></form>
                                @if ($c->lessons->isEmpty())<form method="post" action="{{ route('staff.lms.chapter', $c) }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the chapter') }}</button></form>@endif
                            </details></div>
                        <ul data-list="{{ $c->id }}">
                            @foreach ($c->lessons as $l)
                                <li data-id="{{ $l->id }}" data-sort="lesson"><button type="button" class="grip" data-grip aria-label="{{ __('Move :name: drag, or press the arrow keys', ['name' => $l->t('title')]) }}"><x-icon name="grip"/></button><a id="les{{ $l->id }}" data-fresh href="{{ route('staff.lms.subject', [$subject, 'lesson' => $l->id]) }}" @if ($l->is($lesson)) aria-current="true" @endif><x-icon :name="$l->icon()"/><span>{{ $l->t('title') }}@if ($l->opens_on?->isFuture())<small>{{ __('Opens on :day', ['day' => Local::date($l->opens_on)]) }}</small>@endif</span>@unless ($l->is_published)<em class="tag">{{ __('Hidden') }}</em>@endunless</a></li>
                            @endforeach
                        </ul>
                    </div>
                @endforeach
            </div>
            <form method="post" action="{{ route('staff.lms.subject.add', $subject) }}">@csrf<input type="hidden" name="what" value="chapter"><button class="btn line small"><x-icon name="plus"/>{{ __('Add a chapter') }}</button></form>
            @if ($lesson)<a class="btn line small" href="{{ route('staff.lms.subject.shown', $subject) }}" data-pane><x-icon name="eye"/>{{ __('Show or hide many') }}</a>@endif
            @if ($chapters->isNotEmpty())<p class="muted">{{ __('Drag a lesson to move it, also to another chapter. The trainees see the new order at once.') }}</p>@endif
        </section>
        @if ($lesson)
            <section class="box lms work">
                <a class="out" href="{{ route('staff.lms.subject', $subject) }}"><x-icon name="back"/>{{ __('All lessons') }}</a>
                <form method="post" action="{{ route('staff.lms.lesson', [$subject, $lesson]) }}" enctype="multipart/form-data" data-auto>
                    @csrf
                    @include('learn.parts.lesson-form', ['auto' => true])
                    <label class="onoff"><span class="switch"><input type="checkbox" name="is_published" value="1" @checked($lesson->is_published)></span><span><b>{{ __('Trainees can see it') }}</b><small>{{ __('While it is off you can work on it in peace.') }}</small></span></label>
                </form>
                <div class="mats"><h2>{{ __('Materials for this lesson') }}</h2>
                    @if ($materials->isNotEmpty())<ul>@foreach ($materials as $m)<li><a href="{{ route('staff.lms.material.show', $m) }}" data-pane>@include('staff.lms.kind', ['kind' => $m->kind])<span>{{ $m->t('title') }}</span></a></li>@endforeach</ul>@endif
                    <a class="btn line small" href="{{ route('staff.lms.material', ['subject' => $subject->id, 'lesson' => $lesson->id]) }}" data-pane><x-icon name="plus"/>{{ __('Add material') }}</a></div>
                <form method="post" action="{{ route('staff.lms.lesson.delete', $lesson) }}" data-ask="{{ __('Delete the lesson? Who has finished it and the trainees\' notes go too. To only take it away, turn off "Trainees can see it".') }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the lesson') }}</button></form>
            </section>
            <aside class="phone" id="look" data-fresh aria-label="{{ __('As trainees see it') }}">
                @php $video = $lesson->kind === 'video' ? Video::id($lesson->link) : null; @endphp
                <div class="see"><div class="vid">@if ($video)<img src="https://i.ytimg.com/vi/{{ $video }}/mqdefault.jpg" alt="">@endif<x-icon :name="$lesson->icon()"/></div>
                    <div class="in"><small>{{ $lesson->chapter->t('title') }}, {{ $lesson->about() }}</small><h2>{{ $lesson->t('title') }}</h2>@unless ($lesson->is_published)<p class="note">{{ __('Hidden: trainees do not see it.') }}</p>@endunless<div class="text">{{ Learn::text($lesson->body) }}</div>@if ($lesson->file)<a class="btn line small" href="{{ route('staff.lms.file', $lesson->file) }}" target="_blank" rel="noopener"><x-icon name="file"/>{{ __('See the PDF now in use') }}</a>@endif</div></div>
            </aside>
        @else
            <section class="box lms"><h2>{{ __('No lessons yet.') }}</h2><p>{{ __('Add a chapter or a lesson. A new lesson stays hidden until you show it.') }}</p></section>
        @endif
    </div>
@endsection
