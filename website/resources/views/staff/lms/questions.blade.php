@extends('staff.layout')
@section('title', __('LMS: questions and answers'))
@php
    use App\Support\{Local, Roster};
    $here = fn (array $with = []) => route('staff.lms.questions', array_filter($with + ['show' => $show, 'subject' => $of, 'q' => $words]));
@endphp
@section('content')
    <div class="title"><div><h1>{{ __('Questions and answers') }}</h1><p>{{ __('Teachers answer from their own pages. The office can answer here.') }}</p></div></div>
    <div class="tools">
        <nav class="chips" aria-label="{{ __('Which questions') }}">@foreach (['wait' => __('Waiting'), 'done' => __('Answered'), 'all' => __('All')] as $key => $label)<a href="{{ $here(['show' => $key]) }}" @if ($show === $key) aria-current="true" @endif>{{ $label }} <small>{{ Local::digits($counts[$key]) }}</small></a>@endforeach</nav>
        <form class="find" role="search"><input type="hidden" name="show" value="{{ $show }}"><select name="subject" aria-label="{{ __('Subject') }}" data-go><option value="">{{ __('All subjects') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($of === $s->id)>{{ $s->t('name') }}</option>@endforeach</select><input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search the questions') }}" aria-label="{{ __('Search') }}"><button class="btn line">{{ __('Search') }}</button></form>
    </div>
    @if ($questions->isEmpty())<p>{{ $show === 'wait' ? __('No question is waiting for an answer.') : __('No questions.') }}</p>@else
        <div class="box qbox" data-inbox>
            <div><ul>@foreach ($questions as $q)<li><a href="{{ route('staff.lms.question', $q) }}" data-talk="{{ $q->id }}" @if ($q->is($question)) aria-current="true" @endif>@include('staff.lms.face', ['name' => $q->student->name, 'id' => $q->student_id])<span><span class="ends"><b>{{ $q->student->name }}</b><small>{{ Roster::ago($q->created_at) }}</small></span><span class="cut2">{{ $q->body }}</span><span class="ends"><small class="subj {{ $q->subject->colour() }}"><i></i>{{ $q->subject->t('name') }}</small>@if ($show === 'all' && ! $q->answers_count)<em class="tag y">{{ __('Waiting') }}</em>@endif</span></span></a></li>@endforeach</ul>{{ $questions->links('parts.pages') }}</div>
            <div class="talk" tabindex="-1" aria-live="polite"><button type="button" class="btn line small" data-all-talks>{{ __('All questions') }}</button><div data-box>@include('staff.lms.talk')</div></div>
        </div>
    @endif
@endsection
