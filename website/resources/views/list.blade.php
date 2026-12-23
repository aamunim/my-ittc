@extends('layout')
@section('title', $site::label($list))
@if ($type === 'notice')
    @push('head')
        <link rel="stylesheet" href="{{ asset('css/notice.css') }}?v={{ filemtime(public_path('css/notice.css')) }}">
    @endpush
@endif
@section('head')
    <h1>{{ $site::label($list) }}</h1>
    @if ($items->total() > 8 || $search !== '' || $category !== '' || $year || $type === 'notice' && $items->total())
        <form class="find" role="search">
            <input type="search" name="q" value="{{ $search }}" placeholder="{{ __('Search by title') }}" aria-label="{{ __('Search by title') }}">
            @if ($category !== '')<input type="hidden" name="category" value="{{ $category }}">@endif
            @if ($year)<input type="hidden" name="year" value="{{ $year }}">@endif
            <button class="btn">{{ __('Search') }}</button>
        </form>
    @endif
@endsection
@section('content')
    @if ($categories->count() > 1)
        <p class="chips">
            <a href="{{ request()->fullUrlWithQuery(['category' => null, 'page' => null]) }}" @if ($category === '') aria-current="true" @endif>{{ __('All') }}</a>
            @foreach ($categories as $c => $of)
                <a href="{{ request()->fullUrlWithQuery(['category' => $c, 'page' => null]) }}" @if ($category === $c) aria-current="true" @endif>{{ $of['label'] }}</a>
            @endforeach
        </p>
    @endif
    @if ($years->count() > 1)
        <p class="chips years"><b>{{ __('Year') }}</b>
            <a href="{{ request()->fullUrlWithQuery(['year' => null, 'page' => null]) }}" @if (! $year) aria-current="true" @endif>{{ __('All') }}</a>
            @foreach ($years as $y)
                <a href="{{ request()->fullUrlWithQuery(['year' => $y, 'page' => null]) }}" @if ($year === $y) aria-current="true" @endif>{{ App\Support\Local::digits($y) }}</a>
            @endforeach
        </p>
    @endif
    @if ($items->isEmpty())
        <p class="none">{{ $search !== '' || $category !== '' || $year ? __('Nothing was found by that name.') : __('Nothing has been added here yet.') }}</p>
    @elseif ($type === 'notice')
        @include('parts.notice-list', ['notices' => $items])
    @elseif ($list['look'] === 'rows')
        <ul class="rows big">
            @foreach ($items as $item)
                <li>
                    @if ($type === 'publication')
                        <time datetime="{{ $item->published_on->toDateString() }}">{{ App\Support\Local::date($item->published_on) }}</time>
                    @else
                        <time>{{ $categories[$item->categoryKey()]['label'] ?? '' }}</time>
                    @endif
                    <a href="{{ $item->href() }}">{{ $item->t('title') }}@if ($item->t('author'))<small>{{ $item->t('author') }}</small>@endif</a>
                    @if ($item->is_urgent)<em class="hot">{{ __('Urgent') }}</em>@elseif ($item->file)<em>PDF</em>@endif
                </li>
            @endforeach
        </ul>
    @elseif ($list['look'] === 'videos')
        <div class="grid">
            @foreach ($items as $item)
                <article class="tilecard">
                    <x-video :id="$item->video()" :href="$item->href()" :title="$item->t('title')"/>
                    <h2><a href="{{ filled($item->t('body')) || ! $item->video() ? $item->href() : $item->link }}">{{ $item->t('title') }}</a></h2>
                    <p>{{ collect([$item->t('author'), $item->t('category')])->filter()->join(', ') }}</p>
                </article>
            @endforeach
        </div>
    @else
        <div class="grid">
            @foreach ($items as $item)
                <article class="tilecard">
                    @if ($item->image)<img src="{{ App\Support\Media::url($item->image) }}" alt="" loading="lazy">@endif
                    <h2><a href="{{ $item->href() }}">{{ $item->t('title') }}</a></h2>
                    <p>{{ App\Support\Html::excerpt($item->t('body'), 110) }}</p>
                    <p class="by">{{ collect([$item->t('author'), App\Support\Local::date($item->published_on)])->filter()->join(', ') }}</p>
                </article>
            @endforeach
        </div>
    @endif
    {{ $items->links('parts.pages') }}
@endsection
