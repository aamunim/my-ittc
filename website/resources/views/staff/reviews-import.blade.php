@extends('staff.layout')
@section('title', 'YouTube থেকে রিভিউ আনা')
@php use App\Support\Local; @endphp
@section('content')
    <p class="crumb"><a href="{{ route('staff.records.index', 'review') }}">{{ config('site.people.review.label') }}</a></p>
    <h1>YouTube থেকে রিভিউ আনা</h1>
    @if ($daily)
        <form class="note daily" method="post" action="{{ route('staff.reviews.daily') }}">
            @csrf @method('DELETE')
            <span>রোজ একবার <a href="{{ $daily['url'] }}" target="_blank" rel="noopener">এই প্লেলিস্ট</a> দেখা হয়। নতুন ভিডিও রিভিউয়ের তালিকায় "সাইটে নেই" লেখা নিয়ে আসে, নাম আর রেটিং দেখে আপনি চালু করেন।</span>
            <button class="link">বন্ধ করুন</button>
        </form>
    @endif
    <form class="from">
        <label for="from">প্লেলিস্টের লিংক, অথবা ভিডিওর লিংক (একাধিক হলে প্রতি লাইনে একটা)</label>
        <textarea id="from" name="from" rows="3" required maxlength="5000" placeholder="https://www.youtube.com/playlist?list=…">{{ $from }}</textarea>
        <p class="hint">প্লেলিস্ট থেকে একবারে ১৫টা ভিডিও আসে। এর বেশি থাকলে বাকিগুলোর লিংক এখানে দিন। প্লেলিস্টটা YouTube-এ Public থাকতে হবে।</p>
        <button class="btn">ভিডিও দেখান</button>
    </form>
    @if ($problem)
        <p class="bad" role="alert">{{ $problem }}</p>
    @elseif ($from !== '')
        <form method="post" action="{{ route('staff.reviews.import') }}" data-guard class="fetched">
            @csrf
            <h2>{{ $new ? Local::digits(count($new)).'টা নতুন ভিডিও' : 'নতুন কোনো ভিডিও নেই' }}</h2>
            <p class="hint">
                @if ($already = count($found) - count($new)){{ Local::digits($already) }}টা আগে থেকেই রিভিউয়ে আছে, তাই দেখানো হয়নি। @endif
                @if ($new)যেগুলো আনবেন সেগুলোতে টিক রাখুন। YouTube-এর শিরোনাম থেকে প্রশিক্ষণার্থীর নামটুকু রেখে বাকিটা মুছে দিন।@elseif (! $found)ভিডিওগুলো Private বা মুছে ফেলা হতে পারে।@endif
            </p>
            <ul class="videos">
                @foreach ($new as $id => $title)
                    <li>
                        <label class="pick">
                            <input type="checkbox" name="videos[{{ $id }}][add]" value="1" @checked(! old('videos') || old("videos.$id.add")) aria-label="আনুন: {{ $title }}">
                            <img src="https://i.ytimg.com/vi/{{ $id }}/mqdefault.jpg" alt="" width="320" height="180" loading="lazy">
                        </label>
                        <div>
                            <input name="videos[{{ $id }}][name]" value="{{ old("videos.$id.name", $title) }}" maxlength="200" aria-label="নাম">
                            <select name="videos[{{ $id }}][rating]" aria-label="রেটিং">
                                <option value="">রেটিং নেই</option>
                                @foreach (range(5, 1) as $n)<option value="{{ $n }}" @selected(old("videos.$id.rating") == $n)>{{ Local::digits($n) }} তারা</option>@endforeach
                            </select>
                            <a href="https://www.youtube.com/watch?v={{ $id }}" target="_blank" rel="noopener">দেখুন</a>
                        </div>
                    </li>
                @endforeach
            </ul>
            @if ($list)
                <input type="hidden" name="list" value="{{ $from }}">
                <label class="check"><input type="checkbox" name="daily" value="1" @checked(($daily['id'] ?? null) === $list)> রোজ এই প্লেলিস্ট দেখে নতুন ভিডিও আনুক</label>
                <p class="hint">আসা ভিডিও আপনি চালু না করা পর্যন্ত সাইটে দেখা যাবে না। YouTube-এ প্লেলিস্টের সেটিংয়ে "Add new videos to top of playlist" চালু রাখুন, যাতে নতুনগুলো প্রথম ১৫টার মধ্যে থাকে।</p>
            @endif
            @if ($new || $list)<div class="save"><button class="btn">{{ $new ? 'বাছাই করাগুলো যোগ করুন' : 'সেভ করুন' }}</button></div>@endif
        </form>
    @endif
@endsection
