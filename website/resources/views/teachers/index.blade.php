@extends('teachers.layout')
@section('title', __("Teachers' repository"))
@php $n = App\Support\Local::digits(...); $of = fn ($s) => $lectures[$s->id] ?? collect(); $keep = array_filter(['q' => $q]); @endphp
@section('hero')
    <section class="seekbar"><div>
        <h1>{{ __('Everything for your next class') }}</h1>
        <p>{{ __('Slides, notes and handouts of every subject, class by class. Only the teachers of the college see them.') }}</p>
        <form role="search" action="{{ route('teachers.index') }}">@if ($course)<input type="hidden" name="course" value="{{ $course }}">@endif
            <x-icon name="search"/><input type="search" name="q" value="{{ $q }}" maxlength="100" placeholder="{{ __('Subject, class or file') }}" aria-label="{{ __('Search') }}"><button class="btn blue">{{ __('Search') }}</button></form>
        @if ($courses->count() > 1)<nav aria-label="{{ __('Course') }}">@foreach ([null, ...$courses] as $c)<a href="{{ route('teachers.index', $keep + array_filter(['course' => $c])) }}" @if ($c === $course) aria-current="true" @endif>{{ $c ?? __('All') }}</a>@endforeach</nav>@endif
    </div></section>
@endsection
@section('content')
    @if ($found)
        <h2>{{ $found->isEmpty() ? __('Nothing found') : trans_choice(':n class found|:n classes found', $found->count(), ['n' => $n($found->count())]) }}</h2>
        @if ($found->isEmpty())<p>{{ __('Try a shorter word.') }}</p>@endif
        <ul class="got">@foreach ($found->take($most) as $f)<li><a class="{{ $f->subject->colour() }}" href="{{ route('teachers.subject', [$f->subject, 'class' => $f->lecture->id]) }}"><i class="num">{{ $n($f->lecture->position) }}</i><span><b>{{ $f->lecture->name() }}</b><small>{{ $f->subject->t('name') }}{{ $f->items->isNotEmpty() ? ': '.$f->items->take(4)->pluck('title')->join(', ') : '' }}</small></span></a></li>@endforeach</ul>
        @if ($found->count() > $most)<p class="gap">{{ __('Only the first :n are shown. Add a word to find fewer.', ['n' => $n($most)]) }}</p>@endif
        <p class="gap"><a href="{{ route('teachers.index', array_filter(['course' => $course])) }}">{{ __('All subjects') }}</a></p>
    @else
        @foreach ($asked as $a)<p class="fee"><x-icon name="bell"/><b class="grow">{{ $a->words() }}</b><a class="btn sm" href="{{ $a->url() }}">{{ __('Add them') }}</a></p>@endforeach
        <ul class="subs">
            @forelse ($subjects as $s)
                @php $ready = $of($s)->filter(fn ($l) => $l->state() === 'slides')->count(); @endphp
                <li><a class="{{ $s->colour() }}" href="{{ route('teachers.subject', $s) }}">
                    <span><b>{{ $s->t('name') }}</b><small>{{ collect([$s->batches->pluck('course')->unique()->join(', '), in_array($s->id, $mine) ? __('you teach it') : null])->filter()->join(', ') }}</small></span>
                    <span><span class="dots" aria-hidden="true">@foreach ($of($s) as $l)<i class="{{ $l->state() }}"></i>@endforeach</span><small>{{ $of($s)->isEmpty() ? __('No classes yet') : __(':n of :all classes have slides', ['n' => $n($ready), 'all' => $n($of($s)->count())]) }}</small></span>
                </a></li>
            @empty<li>{{ __('There is no subject yet.') }}</li>@endforelse
        </ul>
        @if ($late->isNotEmpty())
            <h2 class="gap">{{ __('Added lately') }}</h2>
            <ul class="got">@foreach ($late as $v)<li><a href="{{ route('teachers.subject', [$v->item->lecture->subject_id, 'class' => $v->item->lecture_id]) }}">@include('staff.repo.type', ['ext' => $v->file->ext])<span><b>{{ $v->item->title }}</b><small>{{ $v->item->lecture->subject->t('name') }}, {{ $v->item->lecture->name() }}</small></span></a></li>@endforeach</ul>
        @endif
    @endif
@endsection
