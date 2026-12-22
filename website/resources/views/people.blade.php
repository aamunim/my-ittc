@extends('layout')
@section('title', $site::label($list))
@section('head')
    <h1>{{ $site::label($list) }}</h1>
@endsection
@php use App\Support\Local; @endphp
@section('content')
    @if ($sessions->count() > 1)
        <p class="chips">
            <a href="{{ route('people', $list['path']) }}" @if ($session === '') aria-current="true" @endif>{{ __('All sessions') }}</a>
            @foreach ($sessions as $s)
                <a href="{{ route('people', [$list['path'], 'session' => $s]) }}" @if ($session === $s) aria-current="true" @endif>{{ Local::digits($s) }}</a>
            @endforeach
        </p>
    @endif
    @if ($people->isEmpty())
        <p class="none">{{ __('No one has been added yet.') }}</p>
    @else
        <div @class(['grid', 'faces' => $kind !== 'review'])>
            @foreach ($people as $person)
                <article class="tilecard">
                    @if ($person->video())
                        <x-video :id="$person->video()" :href="$person->link" :title="$person->t('name')"/>
                    @elseif ($person->photo)
                        <img @class(['face' => $kind !== 'review']) src="{{ App\Support\Media::url($person->photo) }}" alt="{{ $person->t('name') }}" loading="lazy">
                    @elseif ($kind !== 'review')
                        <span class="face blank" aria-hidden="true"><svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg></span>
                    @endif
                    <h2>{{ $person->t('name') }}</h2>
                    @if ($person->session)<p>{{ __('Session') }} {{ Local::digits($person->session) }}</p>@endif
                    @if ($person->rating)<p class="stars" role="img" aria-label="{{ __(':n out of 5', ['n' => Local::digits($person->rating)]) }}">{{ str_repeat('★', $person->rating) }}<s>{{ str_repeat('★', 5 - $person->rating) }}</s></p>@endif
                    @if ($person->t('note'))<p class="note">{{ $person->t('note') }}</p>@endif
                </article>
            @endforeach
        </div>
        {{ $people->links('parts.pages') }}
    @endif
@endsection
