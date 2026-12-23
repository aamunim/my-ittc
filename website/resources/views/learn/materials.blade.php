@extends('learn.layout')
@section('title', __('Course materials'))
@php use App\Models\Learn\Material; @endphp
@section('content')
    <div class="row"><h1 class="grow">{{ __('Course materials') }}</h1>@if (App\Support\Learn::inApp())<a class="btn line sm" href="myittc://files"><x-icon name="down"/>{{ __('On this phone') }}</a>@endif</div>
    <p class="sub">{{ __('Slides, notes, PDFs and more from all your subjects.') }}</p>
    @unless ($me->isTeacher())@include('learn.fee')@endunless
    <form class="seek" role="search">
        @if ($kind)<input type="hidden" name="kind" value="{{ $kind }}">@endif
        <input type="search" name="q" value="{{ $words }}" placeholder="{{ __('Search by name or subject') }}" aria-label="{{ __('Search') }}">
        <button class="btn line">{{ __('Search') }}</button>
    </form>
    <nav class="tl" aria-label="{{ __('Kind') }}">
        @foreach (['' => __('All')] + array_map(fn ($k) => __($k[2]), Material::KINDS) + ($me->isTeacher() ? [] : ['saved' => __('Saved')]) as $key => $label)
            <a href="{{ route('learn.materials', array_filter(['kind' => $key, 'q' => $words])) }}" @if ((string) $kind === $key) aria-current="true" @endif>{{ $label }}</a>
        @endforeach
    </nav>
    @if ($found->isEmpty())<p class="none"><x-icon name="folder"/>{{ __('Nothing found.') }}</p>@else<ul class="ls">@foreach ($found as $m)@include('learn.parts.material', ['of' => true])@endforeach</ul>@endif
    {{ $found->links('parts.pages') }}
@endsection
