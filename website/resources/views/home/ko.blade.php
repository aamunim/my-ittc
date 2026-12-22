<div class="wrap hero">
    <div class="intro">
        <h1>{{ $site->get('hero_title') }}</h1>
        <div>
            <p>{{ $site->get('hero_text') }}</p>
            <a class="go" href="{{ route('about') }}">কলেজ সম্পর্কে জানুন <x-arrow/></a>
        </div>
    </div>
    <div class="beam"></div>
    <div class="pillars">
        <div class="cut">
            @if ($image = $site->image('hero_image'))
                <img src="{{ $image }}" alt="কলেজের ক্যাম্পাস" fetchpriority="high">
            @endif
        </div>
        <a class="red" href="{{ route('page', 'admission') }}">
            <b @class(['long' => mb_strlen($site->get('admission_title')) > 26])>{{ $site->get('admission_title') }}</b>
            <span>{{ $site->get('admission_batch') }}</span>
            <strong>ভর্তির নিয়ম <x-arrow/></strong>
        </a>
    </div>
    <p class="facts">
        <span>জাতীয় বিশ্ববিদ্যালয় কোড <b>{{ $site->get('nu_code') }}</b></span>
        <span>EIIN <b>{{ $site->get('eiin') }}</b></span>
        @if ($phone = $site->get('phone'))<span>ভর্তির ফোন <a href="tel:+{{ $site::dial($phone) }}"><b>{{ $phone }}</b></a></span>@endif
    </p>
</div>
<div class="wrap flow">
    @foreach ($site->sections() as $key => $section)
        @continue(! $section['show'])
        @switch($key)
            @case('notices')
                <section class="half">
                    <h2>{{ $section['title'] }}</h2>
                    @include('parts.notices')
                    <a class="go" href="{{ route('list', 'notices') }}">সব নোটিশ <x-arrow/></a>
                </section>
                @break
            @case('fees')
                <section class="half">@include('parts.fees', ['title' => $section['title']])</section>
                @break
            @case('resources')
                <section>
                    <h2>{{ $section['title'] }}</h2>
                    <div class="shelf">
                        <a href="{{ route('list', 'lesson-plans') }}"><b>আদর্শ পাঠ পরিকল্পনা</b>বিষয় ধরে সাজানো <x-arrow/></a>
                        <a href="{{ route('list', 'teaching-aids') }}"><b>শিক্ষা উপকরণ</b>ছবি আর বানানোর নিয়ম <x-arrow/></a>
                        <a href="{{ route('list', 'practice-demos') }}"><b>পাঠদানের ভিডিও</b>প্রশিক্ষণার্থীদের ডেমো ক্লাস <x-arrow/></a>
                        <a href="{{ route('list', 'question-bank') }}"><b>প্রশ্ন ব্যাংক</b>বি.এড-এর আগের বছরের প্রশ্ন <x-arrow/></a>
                    </div>
                </section>
                @break
            @case('principal')
                <section class="band">
                    @if ($image = $site->image('principal_image'))<img src="{{ $image }}" alt="{{ $site->get('principal_name') }}" loading="lazy">@endif
                    <div>
                        <blockquote>“{{ $site->get('principal_quote') }}”</blockquote>
                        <p><b>{{ $site->get('principal_name') }}</b>অধ্যক্ষ</p>
                        <a class="go" href="{{ route('page', 'principal') }}">{{ $section['title'] }} <x-arrow/></a>
                    </div>
                </section>
                @break
            @case('gallery')
                @if ($photos->isNotEmpty())
                    <section>
                        <h2>{{ $section['title'] }}</h2>
                        <a class="mosaic n{{ $photos->count() }}" href="{{ route('gallery') }}">
                            @foreach ($photos as $photo)<img src="{{ App\Support\Media::url($photo->path) }}" alt="{{ $photo->caption ?? 'কলেজের ছবি' }}" loading="lazy">@endforeach
                        </a>
                        <a class="go" href="{{ route('gallery') }}">সব ছবি <x-arrow/></a>
                    </section>
                @endif
                @break
            @case('app')
                <section class="half card blue">@include('parts.app')</section>
                @break
            @case('reviews')
                @if ($reviewCount)
                    <section class="half card pale">
                        <h2>{{ $rating }} রেটিং</h2>
                        <p>{{ App\Support\Bn::digits($reviewCount) }} জন প্রশিক্ষণার্থীর রিভিউ থেকে। তাঁদের কথা তাঁদের মুখেই শুনুন।</p>
                        <a class="end" href="{{ route('people', 'reviews') }}">রিভিউ দেখুন <x-arrow/></a>
                    </section>
                @endif
                @break
        @endswitch
    @endforeach
</div>
