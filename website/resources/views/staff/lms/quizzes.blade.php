@extends('staff.layout')
@section('title', __('LMS: quizzes'))
@php use App\Support\Local; @endphp
@section('content')
    <div class="title"><h1>{{ __('Quizzes') }}</h1><a class="btn line" href="{{ route('staff.lms.bank') }}">{{ __('Question bank (:bankcount)', ['bankcount' => Local::digits($subjects->sum('bank_count'))]) }}</a></div>
    @if ($subjects->isEmpty())<p>{{ __('First add a subject:') }} <a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a></p>@else
        <form class="find lmsfind" action="{{ route('staff.lms.quiz') }}"><select name="subject" required aria-label="{{ __('Subject') }}"><option value="">{{ __('Choose a subject') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}">{{ __(':name, :bankcount questions', ['name' => $s->t('name'), 'bankcount' => Local::digits($s->bank_count)]) }}</option>@endforeach</select><button class="btn blue"><x-icon name="plus"/>{{ __('New quiz') }}</button></form>
        <ul class="records box">@forelse ($quizzes as $z)<li>@include('staff.lms.face', ['colourOf' => $z->subject, 'icon' => 'quiz'])<a class="grow" href="{{ route('staff.lms.quiz', $z) }}"><b>{{ $z->t('title') }}</b><small>{{ collect([$z->subject->t('name'), $z->batch?->label(), $z->about()])->filter()->join(', ') }}</small></a>@unless ($z->is_published)<span class="tag">{{ __('Hidden') }}</span>@endunless<span class="tag b">{{ __('Taken by :a', ['a' => Local::digits($z->attempts_count)]) }}</span></li>@empty<li><div class="grow">{{ __('No quizzes yet. First put questions in the question bank.') }}</div></li>@endforelse</ul>{{ $quizzes->links('parts.pages') }}
    @endif
@endsection
