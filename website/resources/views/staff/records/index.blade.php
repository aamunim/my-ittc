@extends('staff.layout')
@section('title', $spec['label'])
@section('content')
    <div class="title">
        <h1>{{ $spec['label'] }}</h1>
        <a class="btn" href="{{ route('staff.records.create', $kind) }}">নতুন {{ $spec['one'] }} যোগ করুন</a>
    </div>
    @if ($kind === 'slide')<p class="hint">গ ডিজাইনের বড় ছবিতে ভর্তির খবরের পরে একটার পর একটা দেখায়, একসাথে ছয়টা পর্যন্ত। ছবি না দিলে সেটিং পাতার বড় ছবিটাই থাকে। কোনো স্লাইড না থাকলে গ্যালারির নতুন তিনটা ছবি ঘোরে।</p>@endif
    @if ($kind === 'news')<p class="hint">গ ডিজাইনের হোম পেজে মেনুর নিচের সরু লাইনে একটার পর একটা দেখায়। এখানে কোনো খবর না থাকলে নতুন দুটো নোটিশ দেখায়।</p>@endif
    @if ($kind === 'review')<p class="hint">YouTube প্লেলিস্ট বা ভিডিওর লিংক দিয়ে <a href="{{ route('staff.reviews.import') }}">একসাথে অনেক রিভিউ আনা</a> যায়।</p>@endif
    @if ($records->total() > 12 || $search !== '')
        <form class="find" role="search">
            <input type="search" name="q" value="{{ $search }}" placeholder="খুঁজুন" aria-label="খুঁজুন">
            <button class="btn line">খুঁজুন</button>
        </form>
    @endif
    @if ($records->isEmpty())
        <p>{{ $search !== '' ? 'এই নামে কিছু পাওয়া যায়নি।' : 'এখনো কিছু যোগ করা হয়নি।' }}</p>
    @else
        <ul class="records">
            @foreach ($records as $r)
                <li>
                    <a href="{{ route('staff.records.edit', [$kind, $r->id]) }}">{{ $r->t($spec['title']) }}</a>
                    <span>{{ collect([
                        $r->published_on || $r->held_on ? App\Support\Local::date($r->published_on ?? $r->held_on) : null,
                        $r->position ? 'ক্রম '.App\Support\Local::digits($r->position) : null, $r->t('category'), $r->session, $r->is_urgent ? 'জরুরি' : null, $r->is_pinned ? 'সবার ওপরে' : null,
                        $r->ends_on ? App\Support\Local::date($r->ends_on).' পর্যন্ত' : null,
                    ])->filter()->join(', ') }}</span>
                    @unless ($r->is_published)<em>সাইটে নেই</em>@endunless
                </li>
            @endforeach
        </ul>
        {{ $records->links('parts.pages') }}
    @endif
@endsection
