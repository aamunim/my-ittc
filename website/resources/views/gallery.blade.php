@extends('layout')
@section('title', __('Photo gallery'))
@section('head')
    <h1>{{ __('Photo gallery') }}</h1>
@endsection
@php use App\Support\Local; @endphp
@section('content')
    @if ($albums->isEmpty())
        <p class="none">{{ __('No photos have been added yet.') }}</p>
    @else
        <div class="grid">
            @foreach ($albums as $album)
                <article class="tilecard">
                    <a class="cover" href="{{ route('album', $album) }}" tabindex="-1" aria-hidden="true"><img src="{{ App\Support\Media::url($album->photos->first()->path) }}" alt="" loading="lazy"></a>
                    <h2><a href="{{ route('album', $album) }}">{{ $album->t('title') }}</a></h2>
                    <p>{{ collect([trans_choice(':count photo|:count photos', $n = $album->photos->count(), ['count' => Local::digits($n)]), Local::date($album->held_on)])->filter()->join(', ') }}</p>
                </article>
            @endforeach
        </div>
        {{ $albums->links('parts.pages') }}
    @endif
@endsection
