@extends('layout')
@section('title', $list['label'])
@section('head')
    <h1>{{ $list['label'] }}</h1>
    @if ($items->total() > 8 || $search !== '' || $category !== '')
        <form class="find" role="search">
            <input type="search" name="q" value="{{ $search }}" placeholder="শিরোনাম দিয়ে খুঁজুন" aria-label="শিরোনাম দিয়ে খুঁজুন">
            @if ($category !== '')<input type="hidden" name="category" value="{{ $category }}">@endif
            <button class="btn">খুঁজুন</button>
        </form>
    @endif
@endsection
@section('content')
    @if ($categories->count() > 1)
        <p class="chips">
            <a href="{{ request()->fullUrlWithQuery(['category' => null, 'page' => null]) }}" @if ($category === '') aria-current="true" @endif>সব</a>
            @foreach ($categories as $c)
                <a href="{{ request()->fullUrlWithQuery(['category' => $c, 'page' => null]) }}" @if ($category === $c) aria-current="true" @endif>{{ $c }}</a>
            @endforeach
        </p>
    @endif
    @if ($items->isEmpty())
        <p class="none">{{ $search !== '' || $category !== '' ? 'এই নামে কিছু পাওয়া যায়নি।' : 'এখানে এখনো কিছু যোগ করা হয়নি।' }}</p>
    @elseif ($list['look'] === 'rows')
        <ul class="rows big">
            @foreach ($items as $item)
                <li>
                    @if ($type === 'notice' || $type === 'publication')
                        <time datetime="{{ $item->published_on->toDateString() }}">{{ App\Support\Bn::date($item->published_on) }}</time>
                    @else
                        <time>{{ $item->category }}</time>
                    @endif
                    <a href="{{ $item->href() }}">{{ $item->title }}@if ($item->author)<small>{{ $item->author }}</small>@endif</a>
                    @if ($item->is_urgent)<em class="hot">জরুরি</em>@elseif ($item->file)<em>PDF</em>@endif
                </li>
            @endforeach
        </ul>
    @elseif ($list['look'] === 'answers')
        @include('parts.answers', ['faqs' => $items])
    @elseif ($list['look'] === 'videos')
        <div class="grid">
            @foreach ($items as $item)
                <article class="tilecard">
                    <x-video :id="$item->video()" :href="$item->href()" :title="$item->title"/>
                    <h2><a href="{{ filled($item->body) || ! $item->video() ? $item->href() : $item->link }}">{{ $item->title }}</a></h2>
                    <p>{{ collect([$item->author, $item->category])->filter()->join(', ') }}</p>
                </article>
            @endforeach
        </div>
    @else
        <div class="grid">
            @foreach ($items as $item)
                <article class="tilecard">
                    @if ($item->image)<img src="{{ App\Support\Media::url($item->image) }}" alt="" loading="lazy">@endif
                    <h2><a href="{{ $item->href() }}">{{ $item->title }}</a></h2>
                    <p>{{ App\Support\Html::excerpt($item->body, 110) }}</p>
                    <p class="by">{{ collect([$item->author, App\Support\Bn::date($item->published_on)])->filter()->join(', ') }}</p>
                </article>
            @endforeach
        </div>
    @endif
    {{ $items->links('parts.pages') }}
@endsection
