@extends('layout')
@section('title', $site::label($list))
@section('head')
    <h1>{{ $site::label($list) }}</h1>
@endsection
@php
    use App\Support\Local;
    $to = fn (array $change) => route('people', [$list['path'], ...array_filter([...$filter, ...$change])]);
@endphp
@section('content')
    @if ($total)
        <div class="summary">
            @if ($stars->sum())
                <p><strong>{{ Local::digits(number_format($average, 1)) }}</strong><x-score :n="$average"/><br>{{ trans_choice('From :count trainee review|From :count trainee reviews', $stars->sum(), ['count' => Local::digits($stars->sum())]) }}</p>
                <ul>
                    @foreach (range(5, 1) as $n)
                        <li><span>{{ Local::digits($n) }}<span aria-hidden="true">★</span></span><progress max="{{ $stars->sum() }}" value="{{ $stars[$n] ?? 0 }}" aria-hidden="true"></progress><span>{{ Local::digits($stars[$n] ?? 0) }}</span></li>
                    @endforeach
                </ul>
            @endif
            @if ($reviews->contains(fn ($r) => $r->video()))<button class="btn gold" type="button" data-play-all hidden><svg class="i" viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>{{ __('Play all') }}</button>@endif
        </div>
        <div class="sift">
            <p class="chips">
                @foreach (['' => __('All'), 'video' => __('Video'), 'written' => __('Written')] as $key => $label)
                    <a href="{{ $to(['type' => $key]) }}" @if ($filter['type'] === $key) aria-current="true" @endif>{{ $label }}</a>
                @endforeach
            </p>
            @if ($sessions->count() > 1)
                <p class="chips">
                    <a href="{{ $to(['session' => '']) }}" @if ($filter['session'] === '') aria-current="true" @endif>{{ __('All sessions') }}</a>
                    @foreach ($sessions as $s)<a href="{{ $to(['session' => $s]) }}" @if ($filter['session'] === $s) aria-current="true" @endif>{{ Local::digits($s) }}</a>@endforeach
                </p>
            @endif
            <form class="find" role="search">
                @foreach (['type', 'session'] as $key)@if ($filter[$key] !== '')<input type="hidden" name="{{ $key }}" value="{{ $filter[$key] }}">@endif @endforeach
                <input type="search" name="q" value="{{ $filter['q'] }}" placeholder="{{ __('Search by name') }}" aria-label="{{ __('Search by name') }}">
                <button class="btn">{{ __('Search') }}</button>
            </form>
        </div>
    @endif
    @if ($reviews->isEmpty())
        <p class="none">{{ $total ? __('No review matches this.') : __('No one has been added yet.') }} @if ($total)<a href="{{ route('people', $list['path']) }}">{{ __('See all reviews') }}</a>@endif</p>
    @else
        <div class="grid reviews" data-reel>
            @foreach ($reviews as $review)<x-review :review="$review"/>@endforeach
        </div>
        {{ $reviews->links('parts.pages') }}
        @include('parts.viewer')
    @endif
@endsection
