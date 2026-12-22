@extends('staff.layout')
@section('title', $question->exists ? __('Change the question') : __('Add questions'))
@section('content')
    <p class="crumb"><a href="{{ route('staff.lms.bank', ['subject' => $subject->id]) }}">{{ __('Question bank: :name', ['name' => $subject->t('name')]) }}</a></p>
    <h1>{{ $question->exists ? __('Change the question') : __('Add questions') }}</h1>
    @unless ($question->exists)<details class="box lms" @if (old('many')) open @endif><summary>{{ __('Paste many questions at once') }}</summary><form method="post" action="{{ route('staff.lms.bank.question', $subject) }}">@csrf @include('learn.parts.bank-many')<button class="btn blue">{{ __('Add them all') }}</button></form></details>@endunless
    <form method="post" action="{{ route('staff.lms.bank.question', array_filter([$subject->id, $question->id])) }}" data-guard>@csrf<div class="box lms">@include('learn.parts.bank-form')</div><div class="save"><button class="btn">{{ $question->exists ? __('Save') : __('Add') }}</button></div></form>
    @if ($question->exists)<form method="post" action="{{ route('staff.lms.bank.delete', [$subject, $question]) }}" data-ask="{{ __('Delete the question?') }}">@csrf @method('DELETE')<button class="link">{{ __('Delete the question') }}</button></form>@endif
@endsection
