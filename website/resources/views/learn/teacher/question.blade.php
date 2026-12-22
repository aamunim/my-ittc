@extends('learn.layout')
@section('title', $question->exists ? __('Change the question') : __('Add questions'))
@section('content')
    @include('learn.parts.back', ['to' => route('learn.bank', ['subject' => $subject->id]), 'label' => __('Question bank')])
    <h1>{{ $question->exists ? __('Change the question') : __('Add questions') }}</h1>
    <p class="sub">{{ $subject->t('name') }}</p>
    @unless ($question->exists)<details class="more" @if (old('many')) open @endif><summary>{{ __('Paste many at once') }}</summary><form class="form" method="post" action="{{ route('learn.bank.edit', $subject->id) }}">@csrf @include('learn.parts.bank-many')<button class="btn blue">{{ __('Add them all') }}</button></form></details>@endunless
    <form class="form" method="post" action="{{ route('learn.bank.edit', array_filter([$subject->id, $question->id])) }}">@csrf @include('learn.parts.bank-form')<button class="btn blue">{{ $question->exists ? __('Save') : __('Add') }}</button></form>
    @if ($question->exists)<form class="form" method="post" action="{{ route('learn.bank.delete', [$subject->id, $question->id]) }}">@csrf @method('DELETE')<button class="lk">{{ __('Delete the question') }}</button></form>@endif
@endsection
