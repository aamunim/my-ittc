@extends('learn.layout')
@section('title', 'Practice Teaching')
@php use App\Models\Learn\Taught; use App\Support\Local; $goal = Taught::goal(); @endphp
@section('content')
    <div class="row"><h1 class="grow">Practice Teaching</h1><a class="btn blue" href="{{ route('learn.taught.edit') }}">{{ __('Add a class') }}</a></div>
    <p class="sub">{{ collect([$me->school?->t('name') ?? __('The office has not chosen your school yet.'), $me->school?->teacher ? __('Observed by :name', ['name' => $me->school->teacher->t('name')]) : null])->filter()->join(', ') }}</p>
    <header class="res blue">@include('learn.parts.ring', ['part' => (int) round(100 * $taught->total() / $goal), 'n' => Local::digits($taught->total()), 'of' => ' / '.Local::digits($goal)])<div><h2>{{ __(':n of :all classes', ['n' => Local::digits($taught->total()), 'all' => Local::digits($goal)]) }}</h2><p>{{ __('Add each class on the day you teach it, while you remember it.') }}</p></div></header>
    <div class="gap">
        @if ($taught->isEmpty())<p class="none"><x-icon name="school"/>{{ __('No classes yet. Add one after each class you teach.') }}</p>@else
            <ul class="ls">@foreach ($taught as $one)<li><a href="{{ route('learn.taught', $one->id) }}"><span class="ico {{ $one->observed_at ? 'g' : '' }}"><x-icon :name="$one->observed_at ? 'done' : 'school'"/></span><span class="grow"><b>{{ $one->topic }}</b><small>{{ Local::shortDate($one->day) }}, {{ $one->class }}</small></span>@if ($one->observed_at)<span class="tag g">{{ $one->outOf() }}</span>@else<span class="tag">{{ __('Not observed') }}</span>@endif</a></li>@endforeach</ul>{{ $taught->links('parts.pages') }}
            <p class="gap"><a class="btn line" href="{{ route('learn.portfolio') }}"><x-icon name="down"/>{{ __('Portfolio PDF') }}</a></p>
        @endif
    </div>
@endsection
