@extends('learn.layout')
@section('title', $me->isTeacher() ? __('Questions') : __('Questions and answers'))
@section('content')
    <div class="row"><h1 class="grow">{{ $me->isTeacher() ? __('Questions') : __('Questions and answers') }}</h1>@unless ($me->isTeacher())<a class="btn blue" href="{{ route('learn.ask') }}">{{ __('Ask a question') }}</a>@endunless</div>
    @if ($me->isTeacher())<p class="sub">{{ __('Unanswered first.') }}</p>@endif
    <form class="find" role="search">
        <input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search the questions') }}" aria-label="{{ __('Search the questions') }}">
        <select name="subject" aria-label="{{ __('Subject') }}"><option value="">{{ __('All subjects') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected((int) request('subject') === $s->id)>{{ $s->t('name') }}</option>@endforeach</select>
        <button class="btn line">{{ __('Search') }}</button>
    </form>
    @if ($faqs)<p class="gap"><a class="lk" href="{{ route('learn.faqs') }}">{{ __('Common questions') }} ({{ App\Support\Local::digits($faqs) }})</a></p>@endif
    @if ($questions->isEmpty())<p class="none"><x-icon name="chat"/>{{ $words !== '' ? __('Nothing found.') : __('No questions yet.') }}</p>@else<ul>@foreach ($questions as $q)@include('learn.parts.question')@endforeach</ul>{{ $questions->links('parts.pages') }}@endif
@endsection
