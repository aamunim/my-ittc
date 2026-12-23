@extends('staff.layout')
@section('title', $subject->t('name'))
@push('after')<link rel="stylesheet" href="{{ asset('css/repo.css') }}?v={{ filemtime(public_path('css/repo.css')) }}"><script src="{{ asset('js/repo.js') }}?v={{ filemtime(public_path('js/repo.js')) }}" defer></script>@endpush
@php use App\Support\Local; $n = fn ($x) => Local::digits($x); $ready = $lectures->filter(fn ($l) => $l->state() === 'slides')->count(); @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.repo.index') }}">{{ __("Teachers' repository") }}</a></p>
    <div class="title"><div class="rhead"><h1>{{ $subject->t('name') }}</h1><p>{{ collect([$subject->batches->pluck('course')->unique()->join(', '), $subject->taughtBy(), $lectures->isNotEmpty() ? __(':n of :all classes have slides', ['n' => $n($ready), 'all' => $n($lectures->count())]) : null])->filter()->join(' · ') }}</p></div>
        @if ($lectures->count() > 1)<a class="btn line" href="{{ route('staff.repo.subject', [$subject, 'arrange' => 1]) }}"><x-icon name="grip"/>{{ __('Change the order') }}</a>@endif</div>
    @if (! $lecture)
        <div class="box first"><h2>{{ __('Which classes does it have?') }}</h2>@include('staff.repo.add')</div>
    @else
        <div @class(['rtwo', 'box', 'open' => $chosen])>
            <nav aria-label="{{ __('All classes') }}">
                <ol>@foreach ($lectures as $l)<li><a href="{{ route('staff.repo.subject', [$subject, 'class' => $l->id]) }}" @if ($l->is($lecture)) aria-current="true" @endif><i class="cell {{ $l->state() }}">{{ $n($l->position) }}</i><span><b>{{ $l->name() }}</b><small>{{ $l->items->isEmpty() ? __('Nothing yet') : trans_choice(':n file|:n files', $l->items->count(), ['n' => $n($l->items->count())]).($l->state() === 'some' ? ', '.__('no slides') : '') }}</small></span></a></li>@endforeach</ol>
                <details class="more" @if ($errors->hasAny('titles', 'count')) open @endif><summary><x-icon name="plus"/>{{ __('Add classes') }}</summary>@include('staff.repo.add')</details>
            </nav>
            <section>
                <a class="btn line small rback" href="{{ route('staff.repo.subject', $subject) }}"><x-icon name="back"/>{{ __('All classes') }}</a>
                <small>{{ $lecture->number() }}</small><h2>{{ $lecture->name() }}</h2>
                @if ($lecture->about)<p class="pre">{{ $lecture->about }}</p>@endif
                @if ($lecture->items->contains(fn ($i) => $i->version_id))<p><a class="btn line small" href="{{ route('staff.repo.zip', $lecture) }}"><x-icon name="down"/>{{ __('Whole class in a ZIP') }}</a></p>@endif
                <ul class="items">@forelse ($lecture->items as $i)@include('staff.repo.item')@empty<li class="bare">{{ __('No files for this class yet.') }}</li>@endforelse</ul>
                @if ($lecture->tip)<div class="tip"><b>{{ __('For the one who teaches it') }}</b><p class="pre">{{ $lecture->tip }}</p></div>@endif
                @include('staff.repo.give')
                <details class="more"><summary><x-icon name="pen"/>{{ __('Title, what is covered, and a tip') }}</summary>
                    <form method="post" action="{{ route('staff.repo.class', $lecture) }}">@csrf @method('PUT')
                        <div class="field"><label for="title">{{ __('Title of the class') }}</label><input id="title" name="title" value="{{ $lecture->title }}" maxlength="200"></div>
                        <div class="field"><label for="about">{{ __('What is covered') }}</label><textarea id="about" name="about" rows="3" maxlength="5000">{{ $lecture->about }}</textarea></div>
                        <div class="field"><label for="tip">{{ __('A tip for the one who teaches it') }}</label><textarea id="tip" name="tip" rows="3" maxlength="5000">{{ $lecture->tip }}</textarea></div>
                        <button class="btn">{{ __('Save') }}</button></form>
                    <form class="delete" method="post" action="{{ route('staff.repo.class', $lecture) }}" data-ask="{{ $lecture->items->isEmpty() ? __('Delete this class?') : trans_choice('Delete this class and its :n file? It cannot be brought back.|Delete this class and its :n files? They cannot be brought back.', $lecture->items->count(), ['n' => $n($lecture->items->count())]) }}">@csrf @method('DELETE')<button class="link danger">{{ __('Delete the class') }}</button></form>
                </details>
            </section>
        </div>
    @endif
@endsection
