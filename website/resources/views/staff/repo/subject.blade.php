@extends('staff.layout')
@section('title', $subject->t('name'))
@push('after')<link rel="stylesheet" href="{{ asset('css/repo.css') }}?v={{ filemtime(public_path('css/repo.css')) }}"><script src="{{ asset('js/repo.js') }}?v={{ filemtime(public_path('js/repo.js')) }}" defer></script>@endpush
@php use App\Support\Local; $n = Local::digits(...); $ready = $lectures->filter(fn ($l) => $l->state() === 'slides')->count(); @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.repo.index') }}">{{ __("Teachers' repository") }}</a></p>
    <div class="title"><div class="rhead"><h1>{{ $subject->t('name') }}</h1><p>{{ collect([$subject->batches->pluck('course')->unique()->join(', '), $subject->taughtBy(), $lectures->isNotEmpty() ? __(':n of :all classes have slides', ['n' => $n($ready), 'all' => $n($lectures->count())]) : null])->filter()->join(' · ') }}</p></div>
        @if ($lectures->count() > 1)<a class="btn line" href="{{ route('staff.repo.subject', [$subject, 'arrange' => 1]) }}"><x-icon name="grip"/>{{ __('Change the order') }}</a>@endif</div>
    @if (! $lecture)
        <div class="box first"><h2>{{ __('Which classes does it have?') }}</h2>@include('staff.repo.add')</div>
    @else
        <div @class(['rtwo', 'box', 'open' => $chosen])>
            @include('staff.repo.classes', ['area' => 'staff.repo', 'can' => true])
        </div>
    @endif
@endsection
