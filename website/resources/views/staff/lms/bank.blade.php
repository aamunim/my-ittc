@extends('staff.layout')
@section('title', __('LMS: question bank'))
@php use App\Support\Local; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.quizzes') }}">{{ __('Quizzes') }}</a></p>
    <div class="title"><h1>{{ __('Question bank') }}</h1>@if ($of)<a class="btn blue" href="{{ route('staff.lms.bank.question', $of) }}"><x-icon name="plus"/>{{ __('Add questions') }}</a>@endif</div>
    <form class="find lmsfind" role="search"><select name="subject" aria-label="{{ __('Subject') }}" data-go><option value="">{{ __('All subjects') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($of?->id === $s->id)>{{ $s->t('name') }}</option>@endforeach</select><input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search the questions') }}" aria-label="{{ __('Search') }}"><button class="btn line">{{ __('Search') }}</button></form>
    @unless ($of)<p>{{ __('Choose a subject first, then add questions.') }}</p>@endunless
    <ul class="records box">@forelse ($questions as $q)<li><a class="grow" href="{{ route('staff.lms.bank.question', [$q->subject_id, $q->id]) }}"><b>{{ Str::limit($q->body, 200) }}</b><small>{{ collect([$q->options[0], $of ? null : $q->subject->t('name'), $q->chapter?->t('title')])->filter()->join(', ') }}</small></a>@if ($q->in_practice)<span class="tag b">{{ __('Practice') }}</span>@endif @if ($q->quizzes_count)<span class="tag">{{ trans_choice('in :quizzescount quiz|in :quizzescount quizzes', $q->quizzes_count, ['quizzescount' => Local::digits($q->quizzes_count)]) }}</span>@endif</li>@empty<li><div class="grow">{{ __('No questions here yet.') }}</div></li>@endforelse</ul>{{ $questions->links('parts.pages') }}
@endsection
