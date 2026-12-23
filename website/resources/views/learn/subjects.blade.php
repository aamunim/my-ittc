@extends('learn.layout')
@section('title', $done ? __('Subjects') : __('My subjects'))
@section('content')
    <h1>{{ $done ? __('Subjects') : __('My subjects') }}</h1>
    @if ($done)<p class="sub">{{ $me->batch?->label() }}</p>@include('learn.fee')@endif
    @if ($subjects->isEmpty())
        <p class="none"><x-icon name="book"/>{{ $done ? __('No subject has been added for your batch yet.') : __('The office has not given you a subject yet.') }}</p>
    @else
        <div class="scs">@foreach ($subjects as $s)@include('learn.parts.subject')@endforeach</div>
    @endif
@endsection
