@extends('layout')
@section('title', $item->t('title'))
@section('description', App\Support\Html::excerpt($item->t('body')))
@if ($item->image)@section('image', App\Support\Media::url($item->image))@endif
@section('head')
    <p class="crumb"><a href="{{ route('list', $list['path']) }}">{{ $site::label($list) }}</a></p>
    <h1>{{ $item->t('title') }}</h1>
    <p>{{ collect([App\Support\Local::date($item->published_on), $item->t('author'), $item->t('category')])->filter()->join(', ') }}@if ($item->is_urgent) <em class="hot">{{ __('Urgent') }}</em>@endif</p>
@endsection
@section('content')
    @if ($item->video())<div class="player"><x-video :id="$item->video()" :href="$item->link" :title="$item->t('title')"/></div>@endif
    @if ($item->image)<img class="cover" src="{{ App\Support\Media::url($item->image) }}" alt="">@endif
    <div class="prose">{!! App\Support\Html::show($item->t('body')) !!}</div>
    <p class="calls">
        @if ($item->file)<a class="btn" href="{{ App\Support\Media::url($item->file) }}">{{ __('Open the PDF') }}</a>@endif
        @if ($item->link && ! $item->video())<a class="btn line" href="{{ $item->link }}">{{ __('Open the link') }}</a>@endif
    </p>
@endsection
