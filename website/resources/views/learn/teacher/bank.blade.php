@extends('learn.layout')
@section('title', __('Question bank'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.quizzes'), 'label' => __('Quizzes')])
    <div class="row"><h1 class="grow">{{ __('Question bank') }}</h1>@if ($of)<a class="btn blue" href="{{ route('learn.bank.edit', $of->id) }}">{{ __('Add questions') }}</a>@endif</div>
    <form class="find" role="search"><select name="subject" aria-label="{{ __('Subject') }}"><option value="">{{ __('All subjects') }}</option>@foreach ($subjects as $s)<option value="{{ $s->id }}" @selected($of?->id === $s->id)>{{ $s->t('name') }}</option>@endforeach</select><input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search the questions') }}" aria-label="{{ __('Search the questions') }}"><button class="btn line">{{ __('Show') }}</button></form>
    @if (! $of && $subjects->isNotEmpty())<p>{{ __('Choose a subject to add questions to it.') }}</p>@endif
    @if ($questions->isEmpty())<p>{{ __('No questions here yet.') }}</p>@else<ul class="ls">@foreach ($questions as $q)<li><a href="{{ route('learn.bank.edit', [$q->subject_id, $q->id]) }}"><span class="grow"><b>{{ Str::limit($q->body, 200) }}</b><small>{{ collect([$q->options[0], $of ? null : $q->subject->t('name'), $q->chapter?->t('title')])->filter()->join(', ') }}</small></span>@if ($q->in_practice)<span class="tag b">{{ __('Practice') }}</span>@endif @if ($q->quizzes_count)<span class="tag">{{ trans_choice(':n quiz|:n quizzes', $q->quizzes_count, ['n' => App\Support\Local::digits($q->quizzes_count)]) }}</span>@endif</a></li>@endforeach</ul>{{ $questions->links('parts.pages') }}@endif
@endsection
