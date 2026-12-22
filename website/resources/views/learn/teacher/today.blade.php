@extends('learn.layout')
@section('title', __('Today'))
@section('content')
    @include('learn.hello')
    <section>
        <h2>{{ __('My subjects') }}</h2>
        @if ($subjects->isEmpty())<p>{{ __('The office has not given you a subject yet.') }}</p>@endif
        <ul class="ls">@foreach ($subjects as $s)<li><a href="{{ route('learn.subject', $s->id) }}"><x-icon name="book"/><span class="grow"><b>{{ $s->t('name') }}</b><small>{{ $s->countLessons() }}</small></span></a></li>@endforeach</ul>
    </section>
@endsection
