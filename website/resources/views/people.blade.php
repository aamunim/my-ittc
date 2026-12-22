@extends('layout')
@section('title', $list['label'])
@section('head')
    <h1>{{ $list['label'] }}</h1>
@endsection
@section('content')
    @if ($sessions->count() > 1)
        <p class="chips">
            <a href="{{ route('people', $list['path']) }}" @if ($session === '') aria-current="true" @endif>সব সেশন</a>
            @foreach ($sessions as $s)
                <a href="{{ route('people', [$list['path'], 'session' => $s]) }}" @if ($session === $s) aria-current="true" @endif>{{ $s }}</a>
            @endforeach
        </p>
    @endif
    @if ($people->isEmpty())
        <p class="none">এখানে এখনো কাউকে যোগ করা হয়নি।</p>
    @else
        <div @class(['grid', 'faces' => $kind !== 'review'])>
            @foreach ($people as $person)
                <article class="tilecard">
                    @if ($person->video())
                        <x-video :id="$person->video()" :href="$person->link" :title="$person->name"/>
                    @elseif ($person->photo)
                        <img @class(['face' => $kind !== 'review']) src="{{ App\Support\Media::url($person->photo) }}" alt="{{ $person->name }}" loading="lazy">
                    @elseif ($kind !== 'review')
                        <span class="face blank" aria-hidden="true"><svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg></span>
                    @endif
                    <h2>{{ $person->name }}</h2>
                    @if ($person->session)<p>সেশন {{ $person->session }}</p>@endif
                    @if ($person->rating)<p class="stars" role="img" aria-label="৫-এ {{ App\Support\Bn::digits($person->rating) }}">{{ str_repeat('★', $person->rating) }}<s>{{ str_repeat('★', 5 - $person->rating) }}</s></p>@endif
                    @if ($person->note)<p class="note">{{ $person->note }}</p>@endif
                </article>
            @endforeach
        </div>
        {{ $people->links('parts.pages') }}
    @endif
@endsection
