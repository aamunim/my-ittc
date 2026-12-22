@extends('layout')
@section('title', $item->title)
@section('description', App\Support\Html::excerpt($item->body))
@if ($item->image)@section('image', App\Support\Media::url($item->image))@endif
@section('head')
    <p class="crumb"><a href="{{ route('list', $list['path']) }}">{{ $list['label'] }}</a></p>
    <h1>{{ $item->title }}</h1>
    <p>{{ collect([App\Support\Bn::date($item->published_on), $item->author, $item->category])->filter()->join(', ') }}@if ($item->is_urgent) <em class="hot">জরুরি</em>@endif</p>
@endsection
@section('content')
    @if ($item->video())<div class="player"><x-video :id="$item->video()" :href="$item->link" :title="$item->title"/></div>@endif
    @if ($item->image)<img class="cover" src="{{ App\Support\Media::url($item->image) }}" alt="">@endif
    <div class="prose">{!! App\Support\Html::show($item->body) !!}</div>
    <p class="calls">
        @if ($item->file)<a class="btn" href="{{ App\Support\Media::url($item->file) }}">PDF খুলুন</a>@endif
        @if ($item->link && ! $item->video())<a class="btn line" href="{{ $item->link }}">লিংক খুলুন</a>@endif
    </p>
@endsection
