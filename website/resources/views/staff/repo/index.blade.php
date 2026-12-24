@extends('staff.layout')
@section('title', __("Teachers' repository"))
@push('after')<link rel="stylesheet" href="{{ asset('css/repo.css') }}?v={{ filemtime(public_path('css/repo.css')) }}">@endpush
@php use App\Support\Local; $n = fn ($x) => Local::digits($x); $said = ['slides' => __('slides are there'), 'some' => __('other files only'), 'bare' => __('nothing yet')]; @endphp
@section('content')
    <div class="title"><div class="rhead"><h1>{{ __("Teachers' repository") }}</h1><p>{{ __('Slides and other files for every class of every subject. Only staff and teachers see them, trainees never.') }}</p></div><a class="btn line" href="{{ route('staff.lms.bin') }}"><x-icon name="bin"/>{{ __('Trash') }}</a></div>
    <div class="sums box">
        <span><b>{{ $n($states['slides'] ?? 0) }}</b>{{ __('classes with slides') }}</span><span><b>{{ $n($states['some'] ?? 0) }}</b>{{ __('with other files only') }}</span><span><b>{{ $n($states['bare'] ?? 0) }}</b>{{ __('with nothing') }}</span><span><b>{{ $size ? Local::size($size) : $n(0) }}</b>{{ __('used by all files') }}</span>
    </div>
    <div class="box map">
        @forelse ($subjects as $s)
            @php $of = $lectures[$s->id] ?? collect(); @endphp
            <section>
                <h2><a href="{{ route('staff.repo.subject', $s) }}">{{ $s->t('name') }}</a><small>{{ $s->batches->pluck('course')->unique()->join(', ') }}</small></h2>
                @php $less = $of->reject(fn ($l) => $l->state() === 'slides')->count(); @endphp
                <div class="cells">
                    @foreach ($of as $l)<a class="cell {{ $l->state() }}" href="{{ route('staff.repo.subject', [$s, 'class' => $l->id]) }}" title="{{ $l->name() }}" aria-label="{{ $l->number() }}: {{ $l->title ? $l->title.', ' : '' }}{{ $said[$l->state()] }}">{{ $n($l->position) }}</a>@endforeach
                    @if ($of->isEmpty())<a class="btn line small" href="{{ route('staff.repo.subject', $s) }}"><x-icon name="plus"/>{{ __('Add its classes') }}</a>@endif
                </div>
                @if ($less && $s->teachers->isNotEmpty() && isset($asked[$s->id]))<small class="sofar">{{ __('Reminded today') }}</small>
                @elseif ($less && $s->teachers->isNotEmpty())<form method="post" action="{{ route('staff.repo.remind', $s) }}">@csrf<button class="btn line small" title="{{ $s->teachers->map->t('name')->join(', ') }}" aria-label="{{ __('Remind') }}: {{ $s->t('name') }}"><x-icon name="bell"/>{{ __('Remind') }}</button></form>@endif
            </section>
        @empty<p class="bare">{{ __('There is no subject yet. Subjects are made in the LMS, and both use the same.') }} <a href="{{ route('staff.lms.subjects') }}">{{ __('Subjects and lessons') }}</a></p>@endforelse
    </div>
    @if ($lectures->isNotEmpty())<p class="key"><span><i class="cell slides"></i>{{ __('Slides are there') }}</span><span><i class="cell some"></i>{{ __('Other files only') }}</span><span><i class="cell bare"></i>{{ __('Nothing yet') }}</span></p>@endif
    @if ($late->isNotEmpty())
        <h2 class="gap">{{ __('Added lately') }}</h2>
        <ul class="box records">@foreach ($late as $v)<li>@include('staff.repo.type', ['ext' => $v->file->ext])<div class="grow"><a href="{{ route('staff.repo.subject', [$v->item->lecture->subject_id, 'class' => $v->item->lecture_id]) }}">{{ $v->item->title }}</a><small>{{ $v->item->lecture->subject->t('name') }}, {{ $v->item->lecture->name() }}</small></div><small class="by">{{ $v->who }}, {{ Local::shortDate($v->created_at) }}</small></li>@endforeach</ul>
    @endif
@endsection
