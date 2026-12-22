@extends('layout')
@section('title', 'ছবির গ্যালারি')
@section('head')
    <h1>ছবির গ্যালারি</h1>
@endsection
@section('content')
    @if ($albums->isEmpty())
        <p class="none">এখানে এখনো কোনো ছবি যোগ করা হয়নি।</p>
    @else
        <div class="grid">
            @foreach ($albums as $album)
                <article class="tilecard">
                    <img src="{{ App\Support\Media::url($album->photos->first()->path) }}" alt="" loading="lazy">
                    <h2><a href="{{ route('album', $album) }}">{{ $album->title }}</a></h2>
                    <p>{{ collect([App\Support\Bn::digits($album->photos->count()).'টা ছবি', App\Support\Bn::date($album->held_on)])->filter()->join(', ') }}</p>
                </article>
            @endforeach
        </div>
        {{ $albums->links('parts.pages') }}
    @endif
@endsection
