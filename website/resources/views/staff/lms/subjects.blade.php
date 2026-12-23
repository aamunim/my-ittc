@extends('staff.layout')
@section('title', __('LMS: subjects and lessons'))
@php
    use App\Support\Local;
    $shown = $show === 'all' ? $subjects : $subjects->where('is_published', $show === 'open');
    $chips = ['all' => [__('All'), $subjects->count()], 'open' => [__('Open to trainees'), $subjects->where('is_published', true)->count()], 'hidden' => [__('Hidden'), $subjects->where('is_published', false)->count()]];
@endphp
@section('content')
    <div class="title"><div><h1>{{ __('Subjects and lessons') }}</h1><p>{{ trans_choice(':n subject|:n subjects', $subjects->count(), ['n' => Local::digits($subjects->count())]) }}, {{ trans_choice(':n lesson|:n lessons', $subjects->sum('lessons_count'), ['n' => Local::digits($subjects->sum('lessons_count'))]) }}</p></div><a class="btn" href="{{ route('staff.lms.subject.new') }}" data-pane><x-icon name="plus"/>{{ __('New subject') }}</a></div>
    @if ($subjects->isEmpty())<p>{{ __('No subjects yet. Begin with the first one.') }}</p>@else
        <nav class="chips" aria-label="{{ __('Which subjects') }}">@foreach ($chips as $key => [$label, $n])<a href="{{ route('staff.lms.subjects', $key === 'all' ? [] : ['show' => $key]) }}" @if ($show === $key) aria-current="true" @endif>{{ $label }} <small>{{ Local::digits($n) }}</small></a>@endforeach</nav>
        <div @if ($show === 'all') data-order="{{ route('staff.lms.subjects.order') }}" @endif>
            <ul class="cards" data-list>
                @foreach ($shown as $s)
                    <li class="box card {{ $s->colour() }}" data-id="{{ $s->id }}" data-sort="subject">
                        <a href="{{ route('staff.lms.subject', $s) }}">@include('staff.lms.cover', ['subject' => $s])
                            <span class="in"><b>{{ $s->t('name') }}</b><span>{{ $s->taughtBy() ?: __('No teacher yet') }}</span>
                                <small>{{ collect([$s->countLessons(), trans_choice(':n material|:n materials', $s->materials_count, ['n' => Local::digits($s->materials_count)]), $s->batches->isEmpty() ? __('All batches') : $s->batches->map->label()->join('; ')])->join(', ') }}</small>
                                @if (($part = $finished[$s->id] ?? null) !== null && $s->is_published)<span class="meter"><i style="width:{{ $part }}%"></i></span><small>{{ __(':n% finished on average', ['n' => Local::digits($part)]) }}</small>@endif</span></a>
                        @if ($show === 'all' && $shown->count() > 1)<button type="button" class="grip" data-grip aria-label="{{ __('Move :name: drag, or press the arrow keys', ['name' => $s->t('name')]) }}"><x-icon name="grip"/></button>@endif
                    </li>
                @endforeach
            </ul>
        </div>
    @endif
@endsection
