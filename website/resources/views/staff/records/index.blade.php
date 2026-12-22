@extends('staff.layout')
@section('title', $spec['label'])
@section('content')
    <div class="title">
        <h1>{{ $spec['label'] }}</h1>
        @if ($kind === 'review')<a class="btn line" href="{{ route('staff.reviews.import') }}">YouTube থেকে আনুন</a>@endif
        <a class="btn blue" href="{{ route('staff.records.create', $kind) }}"><x-icon name="plus"/>নতুন {{ $spec['one'] }}</a>
    </div>
    @if ($kind === 'slide')<p class="hint">গ ডিজাইনের বড় ছবিতে ভর্তির খবরের পরে একটার পর একটা দেখায়, একসাথে ছয়টা পর্যন্ত। ছবি না দিলে সেটিং পাতার বড় ছবিটাই থাকে। কোনো স্লাইড না থাকলে গ্যালারির নতুন তিনটা ছবি ঘোরে।</p>@endif
    @if ($kind === 'news')<p class="hint">গ ডিজাইনের হোম পেজে মেনুর নিচের সরু লাইনে একটার পর একটা দেখায়। এখানে কোনো খবর না থাকলে নতুন দুটো নোটিশ দেখায়।</p>@endif
    <div class="bar">
        <nav class="tabs" aria-label="কোনগুলো দেখাবে">
            @foreach ($shows as $key => [$label, $count])
                <a href="{{ route('staff.records.index', array_filter([$kind, 'show' => $key])) }}" @if ($show === $key) aria-current="true" @endif>{{ $label }} {{ App\Support\Local::digits($count) }}</a>
            @endforeach
        </nav>
        <form class="find" role="search">
            @if ($show)<input type="hidden" name="show" value="{{ $show }}">@endif
            <input type="search" name="q" value="{{ $search }}" placeholder="{{ $spec['title'] === 'name' ? 'নাম' : 'শিরোনাম' }} দিয়ে খুঁজুন" aria-label="খুঁজুন">
        </form>
    </div>
    @if ($records->isEmpty())
        <p>{{ match (true) { $search !== '' => 'এই নামে কিছু পাওয়া যায়নি।', $show !== '' => 'এমন কিছু নেই।', default => 'এখনো কিছু যোগ করা হয়নি।' } }}</p>
    @else
        <form id="bulk" method="post" action="{{ route('staff.records.bulk', $kind) }}">@csrf</form>
        <label class="check all"><input type="checkbox" data-all autocomplete="off"> এই পাতার সব বাছুন</label>
        <ul class="records box">
            @foreach ($records as $r)
                @php
                    $title = $r->t($spec['title']);
                    $picture = $r->image ?? $r->photo ?? $r->cover?->path;
                    $picture = $picture ? App\Support\Media::url($picture) : (($video = App\Support\Video::id($r->link)) ? "https://i.ytimg.com/vi/$video/mqdefault.jpg" : null);
                @endphp
                <li>
                    <input type="checkbox" form="bulk" name="ids[]" value="{{ $r->id }}" aria-label="{{ $title }}: বাছুন" autocomplete="off">
                    @if (array_intersect(['image', 'photo', 'link'], $spec['fields']) && $kind !== 'news' || $kind === 'album')
                        <span class="pic">@if ($picture)<img src="{{ $picture }}" alt="" loading="lazy">@else<x-icon :name="App\Support\Panel::icon($kind)"/>@endif</span>
                    @endif
                    <div class="grow">
                        <a href="{{ route('staff.records.edit', [$kind, $r->id]) }}">{{ $title }}</a>
                        <small>{{ collect([
                            $r->published_on || $r->held_on ? App\Support\Local::date($r->published_on ?? $r->held_on) : null,
                            $kind === 'album' ? App\Support\Local::digits($r->photos_count).'টা ছবি' : null,
                            $r->position && $kind === 'news' ? 'ক্রম '.App\Support\Local::digits($r->position) : null, $r->t('category'), $r->session, $r->rating ? 'রেটিং '.App\Support\Local::digits($r->rating) : null,
                            $r->is_urgent ? 'জরুরি' : null, $r->is_pinned ? 'সবার ওপরে' : null, $r->ends_on ? App\Support\Local::date($r->ends_on).' পর্যন্ত' : null,
                        ])->filter()->join(', ') }}</small>
                        <em class="off">সাইটে নেই</em>
                        @if ($r->published_on?->isFuture())<em>এখনো দিন আসেনি</em>@elseif ($r->ends_on?->lt(today()))<em>দিন শেষ</em>@endif
                        @if (App\Support\Panel::lacksEnglish($r, $spec))<em class="en">ইংরেজি নেই</em>@endif
                    </div>
                    <label class="switch"><input type="checkbox" role="switch" data-show="{{ $r->id }}" autocomplete="off" @checked($r->is_published)><span class="sr">{{ $title }}: সাইটে দেখান</span></label>
                    <a class="btn line small" href="{{ route('staff.records.edit', [$kind, $r->id]) }}" aria-label="{{ $title }}: বদলান">বদলান</a>
                </li>
            @endforeach
        </ul>
        <div class="bulk" hidden>
            <b></b>
            <button class="btn small" form="bulk" name="do" value="on">চালু</button>
            <button class="btn small" form="bulk" name="do" value="off">বন্ধ</button>
            <button class="btn small" form="bulk" name="do" value="delete" data-confirm="{{ $kind === 'album' ? 'বাছাই করা অ্যালবাম আর এদের সব ছবি মুছে যাবে, আর ফেরানো যাবে না। মুছবেন?' : 'বাছাই করাগুলো মুছে ফেলবেন? আর ফেরানো যাবে না।' }}">মুছুন</button>
        </div>
        {{ $records->links('parts.pages') }}
    @endif
@endsection
