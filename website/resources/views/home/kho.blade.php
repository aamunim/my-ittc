@php
    use App\Support\Bn;
    // Tiles in rows of twelve: a wide one beside a narrow one, and one left alone takes its row.
    $shown = array_keys(array_filter($site->sections(), fn ($s) => $s['show']));
    $shown = array_diff($shown, ['fees', 'stats', 'faq'], $reviewCount ? [] : ['reviews'], $photos->isEmpty() ? ['gallery'] : []);
    $size = ['notices' => 7, 'resources' => 5, 'principal' => 8, 'gallery' => 8, 'app' => 4, 'reviews' => 4];
    $tiles = [];
    $left = array_values($shown);
    while ($left) {
        $one = array_shift($left);
        $at = array_find_key($left, fn ($k) => $size[$k] === 12 - $size[$one]);
        $at ??= $size[$one] < 6 ? array_find_key($left, fn ($k) => $size[$k] < 6) : null;
        if ($at === null) {
            $tiles[$one] = 12;
            continue;
        }
        [$two] = array_splice($left, $at, 1);
        $fits = $size[$one] + $size[$two] === 12;
        $tiles[$one] = $fits ? $size[$one] : 6;
        $tiles[$two] = $fits ? $size[$two] : 6;
    }
    $semesters = 2 * (int) $site->get('fee_semester');
@endphp
<div class="wrap hero">
    <div class="intro">
        <h1>{{ $site->get('hero_title') }}</h1>
        <p>{{ $site->get('hero_text') }}</p>
    </div>
    <div class="ticket">
        <div>
            <h2>{{ $site->get('admission_title') }}</h2>
            <p>{{ $site->get('admission_batch') }}</p>
            <dl>
                <dt>ভর্তি</dt><dd>{{ Bn::money((int) $site->get('fee_admission')) }}</dd>
                <dt>টিউশন, ২ সেমিস্টার</dt><dd>{{ Bn::money($semesters) }}</dd>
                <dt class="sum">পুরো কোর্স</dt><dd class="sum">{{ Bn::money($semesters + (int) $site->get('fee_admission')) }}</dd>
            </dl>
        </div>
        <i class="tear"></i>
        <div>
            <a class="yellow" href="{{ route('page', 'admission') }}">ভর্তির নিয়ম <x-arrow/></a>
            <p>{{ $site->get('fee_note') }}</p>
        </div>
    </div>
    @if ($image = $site->image('hero_image'))
        <img class="wide" src="{{ $image }}" alt="কলেজের ক্যাম্পাস" fetchpriority="high">
    @endif
</div>
<div class="sheet"><div class="wrap tiles">
    @foreach ($tiles as $key => $span)
        @php $title = $site->sections()[$key]['title']; @endphp
        @switch($key)
            @case('notices')
                <section class="tile s{{ $span }}">
                    <h2>{{ $title }}</h2>
                    @include('parts.notices')
                    <a class="end" href="{{ route('list', 'notices') }}">সব নোটিশ <x-arrow/></a>
                </section>
                @break
            @case('resources')
                <section class="tile blue s{{ $span }}">
                    <h2>{{ $title }}</h2>
                    <div class="lines">
                        <a href="{{ route('list', 'lesson-plans') }}">আদর্শ পাঠ পরিকল্পনা <x-arrow/></a>
                        <a href="{{ route('list', 'teaching-aids') }}">শিক্ষা উপকরণ <x-arrow/></a>
                        <a href="{{ route('list', 'practice-demos') }}">পাঠদানের ভিডিও <x-arrow/></a>
                        <a href="{{ route('list', 'question-bank') }}">প্রশ্ন ব্যাংক <x-arrow/></a>
                    </div>
                </section>
                @break
            @case('principal')
                <section class="tile person s{{ $span }}">
                    @if ($image = $site->image('principal_image'))<img src="{{ $image }}" alt="{{ $site->get('principal_name') }}" loading="lazy">@endif
                    <div>
                        <blockquote>“{{ $site->get('principal_quote') }}”</blockquote>
                        <p><b>{{ $site->get('principal_name') }}</b>অধ্যক্ষ</p>
                        <a class="end" href="{{ route('page', 'principal') }}">{{ $title }} <x-arrow/></a>
                    </div>
                </section>
                @break
            @case('gallery')
                <a class="tile photos s{{ $span }}" href="{{ route('gallery') }}" aria-label="{{ $title }}">
                    @foreach ($photos->take(2) as $photo)<img src="{{ App\Support\Media::url($photo->path) }}" alt="{{ $photo->caption ?? 'কলেজের ছবি' }}" loading="lazy">@endforeach
                </a>
                @break
            @case('app')
                <section class="tile ink s{{ $span }}">@include('parts.app')</section>
                @break
            @case('reviews')
                <section class="tile sun s{{ $span }}">
                    <b class="huge">{{ $rating }}</b>
                    <p>{{ Bn::digits($reviewCount) }} জন প্রশিক্ষণার্থীর রিভিউ</p>
                    <a class="end" href="{{ route('people', 'reviews') }}">রিভিউ দেখুন <x-arrow/></a>
                </section>
                @break
        @endswitch
    @endforeach
</div></div>
