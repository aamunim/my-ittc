@extends('layout')
@php
    use App\Support\{Html, Local, Media};
    $papers = $item->papers();
    $body = $item->t('body');
    $says = trim(strip_tags((string) $body)) !== '';
    $own = $item->exists ? route('item', [$list['path'], $item]) : url()->current();
@endphp
@section('title', $item->t('title'))
@section('description', $says ? Html::excerpt($body) : $item->t('title').', '.Local::date($item->published_on))
@if ($item->image)@section('image', Media::url($item->image))@endif
@push('head')<link rel="stylesheet" href="{{ asset('css/notice.css') }}?v={{ filemtime(public_path('css/notice.css')) }}">@endpush
@section('head')
    <p class="crumb"><a href="{{ route('list', $list['path']) }}">{{ __('All notices') }}</a></p>
    <h1>{{ $item->t('title') }}</h1>
    <p class="about">
        @if ($item->is_urgent)<em class="hot">{{ __('Urgent') }}</em>@endif
        @if ($item->t('category'))<a class="kind" href="{{ route('list', [$list['path'], 'category' => $item->categoryKey()]) }}">{{ $item->t('category') }}</a>@endif
        <span>{{ Local::date($item->published_on) }}</span>
        @if ($item->memo)<span>{{ __('Memo no. :no', ['no' => $item->memo]) }}</span>@endif
    </p>
@endsection
@section('content')
    <div class="notice">
        <p class="calls">
            @if ($papers && ! $says)
                <a class="btn line" href="{{ Media::url($papers[0]['path']) }}" target="_blank" rel="noopener"><x-icon name="print"/>{{ __('Print') }}</a>
            @else
                <button type="button" class="btn line" data-print><x-icon name="print"/>{{ __('Print') }}</button>
            @endif
            <button type="button" class="btn line" data-share="{{ $own }}" data-title="{{ $item->t('title') }}" data-copied="{{ __('Link copied') }}"><x-icon name="link"/><span>{{ __('Share') }}</span></button>
            <a class="btn line" href="https://wa.me/?text={{ rawurlencode($item->t('title')."\n".$own) }}" target="_blank" rel="noopener"><x-icon name="whatsapp"/>WhatsApp</a>
        </p>
        @if ($says)<div class="prose">{!! Html::show($body) !!}</div>@endif
        @if ($item->image)<a class="photo" href="{{ Media::url($item->image) }}" target="_blank" rel="noopener"><img src="{{ Media::url($item->image) }}" {!! Media::size($item->image) !!} alt="{{ __('A photo of the notice') }}"></a>@endif
        @if ($papers)
            <h2>{{ trans_choice(':n file|:n files', count($papers), ['n' => Local::digits(count($papers))]) }}</h2>
            <ul class="papers">
                @foreach ($papers as $paper)
                    <li><a href="{{ Media::url($paper['path']) }}" download="{{ Str::finish(Str::chopEnd($paper['name'], '.pdf'), '.pdf') }}"><x-icon name="file"/><b>{{ $paper['name'] }}</b><span>{{ __('Download') }}</span></a></li>
                @endforeach
            </ul>
            @include('learn.parts.pdf', ['src' => Media::url($papers[0]['path']), 'place' => "notice-$item->id"])
        @endif
        <nav class="beside" aria-label="{{ __('Other notices') }}">
            @if ($older)<a href="{{ $older->href() }}"><small>{{ __('Previous') }}</small>{{ $older->t('title') }}</a>@endif
            @if ($newer)<a class="next" href="{{ $newer->href() }}"><small>{{ __('Next') }}</small>{{ $newer->t('title') }}</a>@endif
        </nav>
    </div>
@endsection
@push('scripts')<script src="{{ asset('js/notice.js') }}?v={{ filemtime(public_path('js/notice.js')) }}" defer></script>@endpush
