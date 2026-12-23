@extends('learn.layout')
@section('title', __('Common questions'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.questions'), 'label' => $me->isTeacher() ? __('Questions') : __('Questions and answers')])
    <div class="row"><h1 class="grow">{{ __('Common questions') }}</h1>@unless ($me->isTeacher())<a class="btn blue" href="{{ route('learn.ask') }}">{{ __('Ask a question') }}</a>@endunless</div>
    <form class="find" role="search"><input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search the questions') }}" aria-label="{{ __('Search the questions') }}"><button class="btn line">{{ __('Search') }}</button></form>
    @if ($faqs->isEmpty())<p class="none"><x-icon name="chat"/>{{ $words !== '' ? __('Nothing found.') : __('No common questions yet.') }}</p>@endif
    @foreach ($faqs->groupBy('subject_id') as $some)<h2>{{ $some[0]->subject?->t('name') ?? __('About everything') }}</h2>
        <div class="faqs">@foreach ($some as $f)<details @if ($words !== '') open @endif><summary>{{ $f->t('title') }}</summary><div class="prose">{{ App\Support\Learn::text($f->t('body')) }}</div></details>@endforeach</div>@endforeach
@endsection
