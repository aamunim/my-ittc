@php
    use App\Support\Bn;
    use App\Support\Media;
    $admission = (int) $site->get('fee_admission');
    $semester = (int) $site->get('fee_semester');
    $sections = array_filter($site->sections(), fn ($s) => $s['show']);
    // What staff wrote, or what the site already knows.
    $stats = collect([
        [null, null],
        [$site->get('admission_batch'), $site->get('admission_title')],
        [Bn::money($admission + 2 * $semester), 'পুরো কোর্সের ফি'],
        $reviewCount ? [$rating.' রেটিং', Bn::digits($reviewCount).' জন প্রশিক্ষণার্থীর রিভিউ'] : [null, null],
    ])->map(fn ($own, $i) => filled($n = $site->get('stat_'.($i + 1))) ? [$n, $site->get('stat_'.($i + 1).'_text')] : $own)->filter(fn ($s) => filled($s[0]));
    $hero = $site->image('hero_image');
    $news = $news->isEmpty() ? $notices->take(2) : $news;
    // Until staff make slides, the newest pictures of the gallery turn.
    $slides = $slides->isNotEmpty()
        ? $slides->map(fn ($s) => ['image' => $s->image ? Media::url($s->image) : null, 'url' => $s->href(), 'small' => $s->category ?: 'কলেজ', 'title' => $s->title])
        : $photos->take(3)->map(fn ($p) => ['image' => Media::url($p->path), 'url' => route('album', $p->album_id), 'small' => 'ক্যাম্পাস', 'title' => $p->caption ?: $p->album->title]);
    $empty = array_filter(['gallery' => $photos->isEmpty(), 'reviews' => ! $reviewCount, 'faq' => $faqs->isEmpty()]);
    $sections = array_diff_key($sections, $empty);
    // Fees and classroom help share a row when they are next to each other.
    $keys = array_keys($sections);
    $pair = in_array('fees', $keys) && in_array('resources', $keys) && abs(array_search('fees', $keys) - array_search('resources', $keys)) === 1;
    $second = $pair ? $keys[max(array_search('fees', $keys), array_search('resources', $keys))] : null;
@endphp
@if ($news->isNotEmpty())
    <div class="news" role="region" aria-label="নতুন খবর"><div class="wrap">
        <b><i></i>নতুন খবর</b>
        <ul>
            @foreach ($news as $item)
                <li @class(['on' => $loop->first])><{!! $item->href() ? 'a href="'.e($item->href()).'"' : 'span' !!}><time datetime="{{ $item->published_on->toDateString() }}">{{ Bn::shortDate($item->published_on) }}</time>{{ $item->title }}</{{ $item->href() ? 'a' : 'span' }}></li>
            @endforeach
        </ul>
        @if ($news->count() > 1)
            <div class="flip" hidden>
                <button type="button" data-flip="-1" aria-label="আগের খবর"><svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
                <span aria-hidden="true"><i>{{ Bn::digits(1) }}</i> / {{ Bn::digits($news->count()) }}</span>
                <button type="button" data-flip="1" aria-label="পরের খবর"><svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
            </div>
        @endif
    </div></div>
@endif
<div class="stage" data-slides>
    <div class="shots-behind" aria-hidden="true">
        @if ($hero)<img class="on" src="{{ $hero }}" alt="" fetchpriority="high">@endif
        @foreach ($slides as $slide)
            @if ($slide['image'])<img data-for="{{ $loop->iteration }}" src="{{ $slide['image'] }}" alt="" loading="lazy">@endif
        @endforeach
        <svg viewBox="0 0 520 700"><path d="M20 700V260a240 240 0 0 1 480 0v440"/><path d="M80 700V270a180 180 0 0 1 360 0v430"/><path d="M140 700V280a120 120 0 0 1 240 0v420"/></svg>
    </div>
    <div class="wrap intro">
        <h1>{{ $site->get('hero_title') }}</h1>
        <p>{{ $site->get('hero_text') }}</p>
        <p class="acts">
            <a class="btn gold" href="{{ route('page', 'admission') }}">ভর্তির নিয়ম <x-arrow/></a>
            <a class="btn clear" href="{{ route('page', 'e-prospectus') }}">ই-প্রসপেক্টাস</a>
        </p>
    </div>
    <div class="deck"><div class="wrap" role="group" aria-label="কলেজের খবর">
        <a class="card" href="{{ route('page', 'admission') }}">
            <small>ভর্তি</small>
            <strong>{{ collect([$site->get('admission_title'), $site->get('admission_batch')])->filter()->join(', ') }}</strong>
        </a>
        @foreach ($slides as $slide)
            <{!! $slide['url'] ? 'a href="'.e($slide['url']).'"' : 'div' !!} class="card" hidden>
                <small>{{ $slide['small'] }}</small>
                <strong>{{ $slide['title'] }}</strong>
            </{{ $slide['url'] ? 'a' : 'div' }}>
        @endforeach
        @if ($slides->isNotEmpty())
            <span class="ticks" aria-hidden="true" hidden>@foreach (range(0, $slides->count()) as $i)<i @class(['on' => $i === 0])></i>@endforeach</span>
            <button class="turn" type="button" data-turn="-1" aria-label="আগের ছবি" hidden><svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
            <button class="turn" type="button" data-turn="1" aria-label="পরের ছবি" hidden><svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
        @endif
        <button type="button" data-pause data-play="চালান" aria-label="থামান" hidden><svg class="i" viewBox="0 0 24 24"><path d="M9 5v14M15 5v14"/></svg><svg class="i" viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg></button>
    </div></div>
</div>
@if (isset($sections['stats']) && $stats->isNotEmpty())
    <dl class="wrap stats" aria-label="{{ $sections['stats']['title'] }}">
        @foreach ($stats as [$number, $text])<div><dt>{{ $text }}</dt><dd>{{ $number }}</dd></div>@endforeach
    </dl>
@endif
@foreach ($sections as $key => ['title' => $title])
    @continue($key === $second)
    @switch($key)
        @case('notices')
            <section class="sec"><div class="wrap">
                <h2>একনজরে কলেজ</h2>
                <div @class(['glance', 'two' => ! $questionCount])>
                    <div class="box navy">
                        <p class="kick">{{ $site->get('admission_batch') ?: 'ভর্তি' }}</p>
                        <h3>{{ $site->get('admission_title') }}</h3>
                        <p>{{ $site->get('fee_note') }}</p>
                        <a class="btn gold" href="{{ route('contact') }}">যোগাযোগ করুন</a>
                    </div>
                    <div class="box">
                        <h3><i class="arch blue"><svg class="i" viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg></i>{{ $title }}</h3>
                        @include('parts.notices')
                        <a class="end" href="{{ route('list', 'notices') }}">সব নোটিশ <x-arrow/></a>
                    </div>
                    @if ($questionCount)
                        <div class="box">
                            <h3><i class="arch"><svg class="i" viewBox="0 0 24 24"><path d="M4 5h7v15H4zM13 5h7v15h-7z"/></svg></i>প্রশ্ন ব্যাংক</h3>
                            <ul class="rows">
                                @foreach ($questions as $category => $n)<li><a href="{{ route('list', ['question-bank', 'category' => $category]) }}">{{ $category }}</a><em>{{ Bn::digits($n) }}টা</em></li>@endforeach
                            </ul>
                            <a class="end" href="{{ route('list', 'question-bank') }}">সব {{ Bn::digits($questionCount) }}টা প্রশ্ন <x-arrow/></a>
                        </div>
                    @endif
                </div>
            </div></section>
            @break
        @case('fees')
        @case('resources')
            <section class="sec"><div @class(['wrap', 'duo' => $pair, 'turned' => $pair && $key === 'resources'])>
                @if ($pair || $key === 'fees')
                    <div>
                        <h2>{{ $sections['fees']['title'] }}</h2>
                        <div class="box navy cost">
                            <p>পুরো কোর্স</p>
                            <b>{{ Bn::money($admission + 2 * $semester) }}</b>
                            <div class="split-bar" aria-hidden="true"><i style="flex:{{ $admission }}"></i><i style="flex:{{ $semester }}"></i><i style="flex:{{ $semester }}"></i></div>
                            <ul>
                                <li>ভর্তি<b>{{ Bn::money($admission) }}</b></li>
                                <li>১ম সেমিস্টার<b>{{ Bn::money($semester) }}</b></li>
                                <li>২য় সেমিস্টার<b>{{ Bn::money($semester) }}</b></li>
                            </ul>
                            <p>{{ $site->get('fee_note') }}</p>
                        </div>
                    </div>
                @endif
                @if ($pair || $key === 'resources')
                    <div>
                        <h2>{{ $sections['resources']['title'] }}</h2>
                        <div class="box help">
                            <a href="{{ route('list', 'lesson-plans') }}"><i class="arch"><svg class="i" viewBox="0 0 24 24"><path d="M5 4h14v16H5zM9 9h6M9 13h6"/></svg></i>আদর্শ পাঠ পরিকল্পনা</a>
                            <a href="{{ route('list', 'teaching-aids') }}"><i class="arch"><svg class="i" viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5zM3 14l9 5 9-5"/></svg></i>শিক্ষা উপকরণ</a>
                            <a href="{{ route('list', 'practice-demos') }}"><i class="arch"><svg class="i" viewBox="0 0 24 24"><path d="M3 6h13v12H3zM16 10l5-3v10l-5-3"/></svg></i>পাঠদানের ভিডিও</a>
                            <a href="{{ route('list', 'question-bank') }}"><i class="arch"><svg class="i" viewBox="0 0 24 24"><path d="M4 5h7v15H4zM13 5h7v15h-7z"/></svg></i>প্রশ্ন ব্যাংক</a>
                        </div>
                    </div>
                @endif
            </div></section>
            @break
        @case('principal')
            <section class="sec"><div class="wrap lead-row">
                <div>
                    <h2>{{ $site->get('name') }}</h2>
                    <p>{{ $site->get('about_text') }}</p>
                    <a class="btn" href="{{ route('about') }}">কলেজ সম্পর্কে <x-arrow/></a>
                </div>
                <div class="box navy head-of">
                    @if ($image = $site->image('principal_image'))<img src="{{ $image }}" alt="{{ $site->get('principal_name') }}" loading="lazy">@endif
                    <div>
                        <p class="kick">{{ $title }}</p>
                        <blockquote>“{{ $site->get('principal_quote') }}”</blockquote>
                        <p><b>{{ $site->get('principal_name') }}</b>অধ্যক্ষ</p>
                        <a class="end" href="{{ route('page', 'principal') }}">পুরো বাণী <x-arrow/></a>
                    </div>
                </div>
            </div></section>
            @break
        @case('gallery')
            <section class="sec"><div class="wrap">
                <div class="over"><h2>{{ $title }}</h2><a class="end" href="{{ route('gallery') }}">সব ছবি <x-arrow/></a></div>
                <div class="trio n{{ min(3, $photos->count()) }}">
                    @foreach ($photos->take(3) as $photo)<img src="{{ Media::url($photo->path) }}" alt="{{ $photo->caption ?? 'কলেজের ছবি' }}" loading="lazy">@endforeach
                </div>
            </div></section>
            @break
        @case('app')
            <section class="sec"><div class="wrap"><div class="box navy app">@include('parts.app')</div></div></section>
            @break
        @case('reviews')
            <section class="sec"><div class="wrap">
                <div class="over"><h2>{{ $title }}</h2><a class="end" href="{{ route('people', 'reviews') }}">সব রিভিউ <x-arrow/></a></div>
                <div class="grid">
                    @foreach ($reviews as $review)
                        <article class="box say">
                            <x-video :id="$review->video()" :href="$review->link" :title="$review->name"/>
                            <div>
                                <p class="stars" role="img" aria-label="৫-এ {{ Bn::digits($review->rating) }}">{{ str_repeat('★', $review->rating) }}<s>{{ str_repeat('★', 5 - $review->rating) }}</s></p>
                                @if ($review->note)<p>{{ str($review->note)->limit(180) }}</p>@endif
                                <h3>{{ $review->name }}</h3>
                            </div>
                        </article>
                    @endforeach
                </div>
            </div></section>
            @break
        @case('faq')
            <section class="sec"><div class="wrap thin">
                <h2>{{ $title }}</h2>
                @include('parts.answers')
                @if ($wa = $site->get('whatsapp'))
                    <div class="box more"><p><b>আরও কিছু জানতে চান?</b>কলেজের সাথে সরাসরি কথা বলুন</p><a class="btn" href="https://wa.me/{{ $site::dial($wa) }}">WhatsApp করুন</a></div>
                @endif
            </div></section>
            @break
    @endswitch
@endforeach
