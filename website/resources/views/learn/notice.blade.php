@extends('learn.layout')
@section('title', $post->title)
@section('content')
    @include('learn.parts.back', ['to' => route('learn.notices'), 'label' => __('What is new')])
    <h1>{{ $post->title }}</h1>
    <p class="sub">{{ $site->get('name') }}. {{ App\Models\Learn\Post::at($post->told_at) }}</p>
    @if ($post->body || $post->file)
        <section class="gap">
            @if ($post->body)<div class="prose">{{ App\Support\Learn::text($post->body) }}</div>@endif
            @if ($post->file)<p class="row acts @unless ($post->body) top0 @endunless"><a class="btn line sm" href="{{ route('learn.notice.file', $post->id) }}"><x-icon name="down"/>{{ $post->file->name }}.{{ $post->file->ext }}</a></p>@endif
        </section>
    @endif
@endsection
