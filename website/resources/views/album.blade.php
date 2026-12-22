@extends('layout')
@section('title', $album->t('title'))
@section('image', App\Support\Media::url($album->photos->first()->path))
@section('head')
    <p class="crumb"><a href="{{ route('gallery') }}">{{ __('Photo gallery') }}</a></p>
    <h1>{{ $album->t('title') }}</h1>
    <p>{{ App\Support\Local::date($album->held_on) }}</p>
@endsection
@section('content')
    <div class="grid shots" data-reel>
        @foreach ($album->photos as $photo)<x-photo :photo="$photo" :album="$album" :named="false"/>@endforeach
    </div>
    @include('parts.viewer')
@endsection
