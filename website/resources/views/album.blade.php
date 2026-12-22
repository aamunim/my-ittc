@extends('layout')
@section('title', $album->t('title'))
@section('image', App\Support\Media::url($album->photos->first()->path))
@section('head')
    <p class="crumb"><a href="{{ route('gallery') }}">{{ __('Photo gallery') }}</a></p>
    <h1>{{ $album->t('title') }}</h1>
    <p>{{ App\Support\Local::date($album->held_on) }}</p>
@endsection
@section('content')
    <div class="grid shots">
        @foreach ($album->photos as $photo)
            <figure>
                <a href="{{ App\Support\Media::url($photo->path) }}"><img src="{{ App\Support\Media::url($photo->path) }}" alt="{{ $photo->t('caption') ?? $album->t('title') }}" loading="lazy"></a>
                @if ($photo->t('caption'))<figcaption>{{ $photo->t('caption') }}</figcaption>@endif
            </figure>
        @endforeach
    </div>
@endsection
