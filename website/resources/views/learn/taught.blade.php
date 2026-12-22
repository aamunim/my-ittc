@extends('learn.layout')
@section('title', $one->topic)
@php use App\Support\Local; @endphp
@section('content')
    @include('learn.parts.back', ['to' => route('learn.teaching'), 'label' => 'Practice Teaching'])
    <div class="row"><h1 class="grow">{{ $one->topic }}</h1>@if ($me->isTeacher())<a class="btn {{ $one->observed_at ? 'line' : 'blue' }}" href="{{ route('learn.observe', [$one->student_id, $one->id]) }}">{{ $one->observed_at ? __('Change the points') : __('Observe') }}</a>@else<a class="btn line" href="{{ route('learn.taught.edit', $one->id) }}">{{ __('Change') }}</a>@endif</div>
    <p class="sub">{{ collect([$me->isTeacher() ? $one->student->name : null, $one->class, Local::date($one->day), $one->school?->t('name')])->filter()->join(', ') }}</p>
    @include('learn.parts.taught')
    @if (! $me->isTeacher() && ! $one->observed_at)<form class="gap" method="post" action="{{ route('learn.taught.delete', $one->id) }}">@csrf @method('DELETE')<button class="lk">{{ __('Delete the class') }}</button></form>@endif
@endsection
