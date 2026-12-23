@extends('teachers.layout')
@section('title', $subject->t('name'))
@php $n = App\Support\Local::digits(...); $ready = $lectures->filter(fn ($l) => $l->state() === 'slides')->count(); @endphp
@section('hero')
    <section class="subbar {{ $subject->colour() }}"><div>
        <a href="{{ route('teachers.index') }}"><x-icon name="back"/>{{ __('All subjects') }}</a>
        <h1>{{ $subject->t('name') }}</h1>
        <p>{{ collect([$subject->batches->pluck('course')->unique()->join(', '), $subject->taughtBy(), $lectures->isNotEmpty() ? __(':n of :all classes have slides', ['n' => $n($ready), 'all' => $n($lectures->count())]) : null])->filter()->join(' · ') }}</p>
        <p>{{ $mine ? __('You teach it, so you can add and change files here.') : __('You can see and download these. Its own teachers and the office change them.') }}</p>
    </div></section>
@endsection
@section('content')
    @if ($lecture)
        <div @class(['rtwo', 'box', 'open' => $chosen, $subject->colour()])>@include('staff.repo.classes', ['area' => 'teachers', 'can' => $mine])</div>
    @else
        <p class="none"><x-icon name="book"/>{{ __('The office has not put the classes of this subject here yet.') }}</p>
    @endif
@endsection
