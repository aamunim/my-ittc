@extends('staff.layout')
@section('title', __('LMS: questions and answers'))
@php use App\Support\Local; @endphp
@section('content')
    <h1>{{ __('Questions and answers') }}</h1>
    <p>{{ __('Teachers answer from the pages of the LMS. Here you see them all, and can delete when needed.') }}</p>
    <form class="find lmsfind" role="search"><select name="subject" aria-label="{{ __('Subject') }}" data-go><option value="">{{ __('All subjects') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) request('subject') === $s->id)>{{ $s->t('name') }}</option>@endforeach</select>
        <select name="open" aria-label="{{ __('Answers') }}" data-go><option value="">{{ __('All questions') }}</option><option value="1" @selected(request('open'))>{{ __('Waiting') }}</option></select>
        <input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search the questions') }}" aria-label="{{ __('Search') }}"><button class="btn line">{{ __('Search') }}</button></form>
    @if ($questions->isEmpty())<p>{{ __('No questions.') }}</p>@else
        <ul class="records box">@foreach ($questions as $q)<li><div class="grow"><b>{{ $q->body }}</b><small>{{ collect([$q->by(), $q->subject->t('name'), $q->lesson?->t('title'), Local::date($q->created_at)])->filter()->join(', ') }}</small>
            @foreach ($q->answers as $a)<div class="said">{{ $a->body }}@if ($a->voice_id) <span class="tag b">{{ __('Voice') }}</span>@endif<small>{{ $a->by() }} <button form="a{{ $a->id }}" class="link">{{ __('Delete') }}</button></small><form id="a{{ $a->id }}" method="post" action="{{ route('staff.lms.answer.delete', $a) }}" data-ask="{{ __('Delete the answer?') }}">@csrf @method('DELETE')</form></div>@endforeach</div>
            @if ($q->answers->isEmpty())<span class="tag y">{{ __('Waiting') }}</span>@endif<form method="post" action="{{ route('staff.lms.question.delete', $q) }}" data-ask="{{ __('Delete the question and its answers?') }}">@csrf @method('DELETE')<button class="btn line small">{{ __('Delete') }}</button></form></li>@endforeach</ul>{{ $questions->links('parts.pages') }}
    @endif
@endsection
