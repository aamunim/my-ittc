@extends('layout')
@section('title', $album->title)
@section('image', App\Support\Media::url($album->photos->first()->path))
@section('head')
    <p class="crumb"><a href="{{ route('gallery') }}">ছবির গ্যালারি</a></p>
    <h1>{{ $album->title }}</h1>
    <p>{{ App\Support\Bn::date($album->held_on) }}</p>
@endsection
@section('content')
    <div class="grid shots">
        @foreach ($album->photos as $photo)
            <figure>
                <a href="{{ App\Support\Media::url($photo->path) }}"><img src="{{ App\Support\Media::url($photo->path) }}" alt="{{ $photo->caption ?? $album->title }}" loading="lazy"></a>
                @if ($photo->caption)<figcaption>{{ $photo->caption }}</figcaption>@endif
            </figure>
        @endforeach
    </div>
@endsection
